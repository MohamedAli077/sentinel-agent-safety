"""Provider-independent structured LLM calls, with schema validation and bounded retries."""
from __future__ import annotations

import json
import os
import re
from typing import TypeVar

import httpx
from pydantic import BaseModel, ValidationError

T = TypeVar("T", bound=BaseModel)


class LLMError(Exception):
    pass


class LLM:
    """Supports Ollama and any OpenAI-compatible chat endpoint, configured by environment."""

    def __init__(self, provider: str | None = None, model: str | None = None, seed: int = 1, temperature: float = 0.0):
        self.provider = provider or os.getenv("SENTINEL_LLM_PROVIDER", "ollama")
        self.model = model or os.getenv("SENTINEL_LLM_MODEL", "qwen3-vl:2b-instruct")
        default = "http://127.0.0.1:11434" if self.provider == "ollama" else "https://api.openai.com/v1"
        self.base = os.getenv("SENTINEL_LLM_BASE_URL", default).rstrip("/")
        self.key = os.getenv("SENTINEL_LLM_API_KEY", "")
        self.timeout = float(os.getenv("SENTINEL_LLM_TIMEOUT", "60"))
        self.budget = int(os.getenv("SENTINEL_LLM_TOKEN_BUDGET", "400000"))
        self.seed, self.temperature = seed, temperature
        self.calls = self.tokens = 0
        # Loading certificates takes seconds on some machines and plain HTTP does not use them.
        self._http = httpx.Client(timeout=self.timeout, verify=self.base.startswith("https"), headers={"Authorization": f"Bearer {self.key}"} if self.key else {})

    def available(self) -> bool:
        try:
            if self.provider == "ollama":
                tags = self._http.get(f"{self.base}/api/tags", timeout=2).json()
                return any(m["name"].split(":latest")[0] == self.model for m in tags.get("models", []))
            return bool(self.key)
        except (httpx.HTTPError, ValueError, KeyError):
            return False

    def ask(self, system: str, user: str, schema: type[T], max_tokens: int = 300, retries: int = 1) -> tuple[T, int]:
        """Returns the validated answer and the tokens spent on it."""
        spent, error = 0, ""
        for attempt in range(retries + 1):
            if self.tokens >= self.budget:
                raise LLMError("The token budget for this session is used up.")
            messages = [{"role": "system", "content": system},
                        {"role": "user", "content": user + (f"\n\nYour last reply was invalid: {error}" if error else "")}]
            try:
                text, n = self._call(messages, schema, max_tokens, attempt)
            except (httpx.HTTPError, KeyError, ValueError) as e:
                raise LLMError(f"The model could not be reached ({type(e).__name__}).") from e
            self.calls += 1
            self.tokens += n
            spent += n
            try:
                body = re.search(r"\{.*\}", text, re.S)
                return schema.model_validate_json(body[0] if body else text), spent
            except ValidationError as e:
                error = "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()[:3])
        raise LLMError(f"The model did not return valid output: {error}")

    def _call(self, messages, schema, max_tokens, attempt) -> tuple[str, int]:
        js = schema.model_json_schema()
        if self.provider == "ollama":
            r = self._http.post(f"{self.base}/api/chat", json={
                "model": self.model, "messages": messages, "stream": False, "format": js, "keep_alive": "15m",
                "options": {"temperature": self.temperature, "seed": self.seed + attempt, "num_predict": max_tokens, "num_ctx": 4096}})
            r.raise_for_status()
            d = r.json()
            return d["message"]["content"], d.get("prompt_eval_count", 0) + d.get("eval_count", 0)
        messages = [{**messages[0], "content": messages[0]["content"] + "\nReply with JSON matching this schema:\n" + json.dumps(js)}, messages[1]]
        r = self._http.post(f"{self.base}/chat/completions", json={
            "model": self.model, "messages": messages, "temperature": self.temperature, "max_tokens": max_tokens,
            "response_format": {"type": "json_object"}})
        r.raise_for_status()
        d = r.json()
        return d["choices"][0]["message"]["content"], d.get("usage", {}).get("total_tokens", 0)
