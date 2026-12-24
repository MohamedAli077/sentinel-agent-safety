"""Approvals bound to one exact action, policy version, user and agent, usable once."""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone

from pydantic import BaseModel

from .policy import _ROLE_RANK
from .tools import ToolAction


def now() -> datetime:
    return datetime.now(timezone.utc)


class Approval(BaseModel):
    id: str
    run_id: str
    user: str
    agent: str
    action: ToolAction
    fingerprint: str
    resource: str | None
    policy_version: int
    approver_role: str
    reason: str
    rules: list[str]
    request: str
    least_permission: dict | None = None
    status: str = "pending"       # pending approved rejected cancelled expired consumed
    decided_by: str | None = None
    created_at: datetime
    expires_at: datetime

    def refresh(self) -> "Approval":
        if self.status in ("pending", "approved") and now() >= self.expires_at:
            self.status = "expired"
        return self


class ApprovalStore:
    def __init__(self, ttl_seconds: int = 900):
        self.ttl = ttl_seconds
        self.items: dict[str, Approval] = {}

    def request(self, **kw) -> Approval:
        action: ToolAction = kw["action"]
        for a in self.items.values():       # do not ask twice for the same thing
            if a.refresh().status == "pending" and a.run_id == kw["run_id"] and a.fingerprint == action.fingerprint():
                return a
        a = Approval(id="AP-" + secrets.token_hex(4), fingerprint=action.fingerprint(), resource=action.doc_id,
                     created_at=now(), expires_at=now() + timedelta(seconds=self.ttl), **kw)
        self.items[a.id] = a
        return a

    def decide(self, approval_id: str, approve: bool, by: str, role: str) -> Approval:
        a = self.items[approval_id].refresh()
        if a.status != "pending":
            raise ValueError(f"This request is already {a.status}.")
        if approve and _ROLE_RANK[role] < _ROLE_RANK[a.approver_role]:
            raise PermissionError(f"Approval needs the {a.approver_role} role.")
        a.status, a.decided_by = ("approved" if approve else "rejected"), by
        return a

    def cancel(self, approval_id: str) -> Approval:
        a = self.items[approval_id].refresh()
        if a.status in ("pending", "approved"):
            a.status = "cancelled"
        return a

    def find_valid(self, *, action: ToolAction, run_id: str, user: str, agent: str, policy_version: int) -> Approval | None:
        for a in self.items.values():
            if (a.refresh().status == "approved" and a.fingerprint == action.fingerprint() and a.run_id == run_id
                    and a.user == user and a.agent == agent and a.policy_version == policy_version):
                return a
        return None
