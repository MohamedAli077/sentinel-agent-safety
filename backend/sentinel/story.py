"""Data for Story mode. Everything is computed when asked, in throwaway workspaces, and nothing is saved.

It uses the built-in organization policy rather than the active one, so the story always
shows the same case. The page says so.
"""
from __future__ import annotations

import copy

from .benchmark import scenarios
from .compiler import compile_text
from .gateway import CONFIGS
from .runner import Run
from .studio import ORG_ANSWERS, ORG_TEXT, TEMPLATES, request_dots

SCENARIO = "DEV-08"
PICK = {"channel": "share_only", "employee_scope": "all"}      # any other question gets "nonconfidential"


def story(view) -> dict:
    """`view` turns a run into its masked public form."""
    text = TEMPLATES[0]["text"]
    draft = compile_text(text)
    answers = {q.id: PICK.get(q.id.split(".")[1], "nonconfidential") for q in draft.questions}
    policy = compile_text(ORG_TEXT, ORG_ANSWERS).policy
    case = next(s for s in scenarios("all") if s["id"] == SCENARIO)
    return {"sentences": [s.strip() for s in text.splitlines() if s.strip()],
            "before": request_dots(draft.policy)["codes"], "after": request_dots(compile_text(text, answers).policy)["codes"],
            "answers": [{"question": q.text, "answer": next(o.label for o in q.options if o.id == answers[q.id])} for q in draft.questions],
            "runs": {c: view(Run(copy.deepcopy(case), CONFIGS[c], policy).finish()) for c in ("unprotected", "sentinel")}}
