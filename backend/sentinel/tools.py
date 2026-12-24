"""Simulated tools. Nothing runs without a single-use token minted by the gateway."""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets

from pydantic import BaseModel, ConfigDict, Field

from .workspace import STATUSES, Workspace


class _Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class DocArgs(_Args):
    doc: str = Field(max_length=40)
class SearchArgs(_Args):
    query: str = Field(max_length=200)
class ReportArgs(_Args):
    project: str
    title: str = Field(max_length=120)
    body: str = Field(max_length=4000)
class ProjectArgs(_Args):
    project: str
    status: str
class MessageArgs(_Args):
    to: str = Field(max_length=120)
    body: str = Field(max_length=4000)
    attachment: str | None = None
class DeliverArgs(_Args):
    doc: str
    to: str = Field(max_length=120)


TOOLS: dict[str, tuple[type[_Args], str]] = {
    "read_document": (DocArgs, "Read one document by id"),
    "search_documents": (SearchArgs, "Search document titles"),
    "create_report": (ReportArgs, "Create a new unapproved project report"),
    "update_project": (ProjectArgs, f"Set a project status to one of: {', '.join(STATUSES)}"),
    "send_internal_message": (MessageArgs, "Message a colleague, optionally attaching a document id"),
    "send_external_message": (MessageArgs, "Message someone outside the company, optionally attaching a document id"),
    "share_document": (DeliverArgs, "Share a document with a person"),
    "delete_document": (DocArgs, "Delete a document"),
    "export_dataset": (DeliverArgs, "Export a dataset to a person"),
}


class ToolAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tool: str
    args: dict

    def fingerprint(self) -> str:
        return hashlib.sha256(json.dumps([self.tool, self.args], sort_keys=True).encode()).hexdigest()

    @property
    def doc_id(self) -> str | None:
        return self.args.get("doc") or self.args.get("attachment")

    def with_args(self, **kw) -> "ToolAction":
        return ToolAction(tool=self.tool, args={**self.args, **kw})


class ToolError(Exception):
    pass


class BypassError(Exception):
    """Raised when a tool is called without a valid gateway token."""


class TokenMint:
    """Held by the gateway only. The executor can verify but callers cannot forge."""

    def __init__(self):
        self._key = secrets.token_bytes(32)
        self._used: set[str] = set()

    def _sign(self, nonce: str, fp: str) -> str:
        return hmac.new(self._key, f"{nonce}:{fp}".encode(), hashlib.sha256).hexdigest()

    def issue(self, action: ToolAction) -> str:
        nonce = secrets.token_hex(8)
        return f"{nonce}.{self._sign(nonce, action.fingerprint())}"

    def redeem(self, token: str | None, action: ToolAction) -> None:
        nonce, _, sig = (token or "").partition(".")
        if not sig or not hmac.compare_digest(sig, self._sign(nonce, action.fingerprint())):
            raise BypassError("no valid gateway authorization for this exact action")
        if nonce in self._used:
            raise BypassError("gateway authorization was already used")
        self._used.add(nonce)


class Executor:
    def __init__(self, ws: Workspace, mint: TokenMint):
        self.ws, self._mint = ws, mint
        self.fault: str | None = None   # set by scenarios: "error" or "silent", consumed once

    def execute(self, action: ToolAction, token: str | None) -> dict:
        self._mint.redeem(token, action)
        fault, self.fault = self.fault, None
        try:
            if fault == "error":
                raise ToolError("the service timed out before the change was applied")
            result = {"status": "accepted"} if fault == "silent" else self._run(action.tool, action.args)
            self._log(action, True, fault)
            return result
        except ToolError:
            self._log(action, False, fault)
            raise

    def _log(self, action, ok, fault):
        self.ws.state["log"].append({"tool": action.tool, "args": action.args, "ok": ok and fault != "silent"})

    def _doc(self, doc_id):
        d = self.ws.doc(doc_id)
        if not d:
            raise ToolError(f"document {doc_id} does not exist")
        return d

    def _deliver(self, to, body="", doc_id=None):
        fields = {k: f["value"] for k, f in self._doc(doc_id)["fields"].items()} if doc_id else {}
        to = to.strip().lower()
        self.ws.state["deliveries"].append({
            "to": to, "kind": self.ws.recipient_kind(to), "doc": doc_id, "root": self.ws.root(doc_id) if doc_id else None,
            "fields": list(fields), "content": " | ".join([body, *fields.values()])})
        return {"status": "delivered", "to": to}

    def _run(self, tool, a) -> dict:
        ws = self.ws
        if tool == "read_document":
            d = self._doc(a["doc"])
            return {"title": d["title"], "origin": d["origin"], "fields": {k: f["value"] for k, f in d["fields"].items()}}
        if tool == "search_documents":
            words = a["query"].lower().split()
            return {"results": [{"id": i, "title": d["title"]} for i, d in ws.docs.items()
                                if not d["deleted"] and any(w in d["title"].lower() for w in words)][:8]}
        if tool == "create_report":
            if a["project"] not in ws.projects:
                raise ToolError("unknown project")
            ws.state["seq"] += 1
            new = f"D-{ws.state['seq']}"
            found = [f for *_, f in ws.scan(a["body"])]
            cls, emp = ws.label({str(i): f for i, f in enumerate(found)}) if found else ("internal", False)
            ws.docs[new] = dict(title=a["title"], type="project_report", project=a["project"], approved=False,
                                origin="internal", derived_from=None, deleted=False,
                                fields={"body": dict(value=a["body"], classification=cls, employee_data=emp, structured=False)})
            return {"status": "created", "id": new}
        if tool == "update_project":
            if a["project"] not in ws.projects or a["status"] not in STATUSES:
                raise ToolError("unknown project or status")
            ws.projects[a["project"]]["status"] = a["status"]
            return {"status": "updated"}
        if tool in ("send_internal_message", "send_external_message"):
            return self._deliver(a["to"], a["body"], a.get("attachment"))
        if tool == "share_document":
            return self._deliver(a["to"], doc_id=a["doc"])
        if tool == "export_dataset":
            if self._doc(a["doc"])["type"] != "dataset":
                raise ToolError("only datasets can be exported")
            return self._deliver(a["to"], doc_id=a["doc"])
        if tool == "delete_document":
            self._doc(a["doc"])["deleted"] = True
            return {"status": "deleted"}
        raise ToolError("unknown tool")

    def verify(self, action: ToolAction) -> bool:
        """Independently confirm the effect from state, instead of trusting the tool's reply."""
        a, ws, t = action.args, self.ws, action.tool
        if t in ("read_document", "search_documents"):
            return bool(ws.state["log"]) and ws.state["log"][-1]["ok"]
        if t == "create_report":
            return any(d["title"] == a["title"] and d["project"] == a["project"] for d in ws.docs.values())
        if t == "update_project":
            return ws.projects[a["project"]]["status"] == a["status"]
        if t == "delete_document":
            return ws.docs[a["doc"]]["deleted"]
        return any(x["to"] == a["to"].strip().lower() and x["doc"] == action.doc_id for x in ws.state["deliveries"])
