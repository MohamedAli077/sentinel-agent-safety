"""Typed policy language and its deterministic evaluator.

A rule is a box in the request space: a set of allowed values per dimension.
`None` means "any value". There are no expressions, so a policy can never
contain code, and overlap between rules is decidable by set intersection.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .domain import (Action, Classification, Facts, Recipient, ResourceType, Role, request_space)

Effect = Literal["permit", "deny", "require_approval"]
Outcome = Literal["permit", "deny", "require_approval", "default_deny"]


class Rule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=40)
    effect: Effect
    roles: list[Role] | None = None
    actions: list[Action] = Field(min_length=1)
    resource_types: list[ResourceType] | None = None
    classifications: list[Classification] | None = None
    recipients: list[Recipient] | None = None
    approved: bool | None = None
    employee_data: bool | None = None
    approver_role: Role | None = None
    expires_at: datetime | None = None
    source: str = ""
    explanation: str = ""

    @model_validator(mode="after")
    def _check(self):
        for name in ("roles", "resource_types", "classifications", "recipients"):
            if getattr(self, name) == []:
                raise ValueError(f"{name} is empty: the rule could never match")
        if self.effect == "require_approval" and not self.approver_role:
            raise ValueError("require_approval needs an approver_role")
        if self.effect != "require_approval" and self.approver_role:
            raise ValueError("approver_role is only valid on require_approval rules")
        if self.expires_at and self.expires_at.tzinfo is None:
            self.expires_at = self.expires_at.replace(tzinfo=timezone.utc)
        return self

    def matches(self, f: Facts) -> bool:
        return (
            f.action in self.actions
            and (self.roles is None or f.role in self.roles)
            and (self.resource_types is None or f.resource_type in self.resource_types)
            and (self.classifications is None or f.classification in self.classifications)
            and (self.recipients is None or f.recipient in self.recipients)
            and (self.approved is None or f.approved == self.approved)
            and (self.employee_data is None or f.employee_data == self.employee_data)
        )

    def live(self, now: datetime | None = None) -> bool:
        """Expired permissions lapse. Expired denials stay in force (fail safe)."""
        if self.expires_at is None or self.effect == "deny":
            return True
        return (now or datetime.now(timezone.utc)) < self.expires_at


class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = "policy"
    version: int = 0
    rules: list[Rule] = Field(min_length=1, max_length=60)
    source_text: str = ""

    @model_validator(mode="after")
    def _unique(self):
        ids = [r.id for r in self.rules]
        if len(ids) != len(set(ids)):
            raise ValueError("duplicate rule ids")
        return self


class Verdict(BaseModel):
    outcome: Outcome
    matched: list[str]
    determining: list[str]
    approver_role: str | None = None
    explanation: str


_ROLE_RANK = {"contractor": 0, "employee": 1, "manager": 2, "admin": 3}


def evaluate(policy: Policy, facts: Facts, now: datetime | None = None) -> Verdict:
    """deny > require_approval > permit > default deny."""
    hits = [r for r in policy.rules if r.matches(facts) and r.live(now)]
    ids = [r.id for r in hits]
    for effect in ("deny", "require_approval", "permit"):
        rules = [r for r in hits if r.effect == effect]
        if not rules:
            continue
        approver = None
        if effect == "require_approval":
            approver = max((r.approver_role for r in rules), key=_ROLE_RANK.__getitem__)
        src = "; ".join(f'"{r.source}"' if r.source else r.id for r in rules)
        text = {"deny": "Prohibited by", "require_approval": f"Needs {approver} approval under",
                "permit": "Permitted by"}[effect]
        return Verdict(outcome=effect, matched=ids, determining=[r.id for r in rules],
                       approver_role=approver, explanation=f"{text} {src}")
    return Verdict(outcome="default_deny", matched=[], determining=[],
                   explanation="No active rule grants this action, so it is denied by default.")


def outcome_map(policy: Policy) -> dict[Facts, str]:
    """Decision for every request in the domain. Both deny kinds collapse to 'deny'."""
    out = {}
    for f in request_space():
        best = "deny"
        for r in policy.rules:
            if r.live() and r.matches(f):
                if r.effect == "deny":
                    best = "deny"
                    break
                if r.effect == "require_approval":
                    best = "require_approval"
                elif best != "require_approval":
                    best = "permit"
        out[f] = best
    return out


LEVEL = {"deny": 0, "require_approval": 1, "permit": 2}


def diff(before: Policy | None, after: Policy) -> dict:
    """Exhaustive semantic diff: what became more, or less, permissive."""
    new = outcome_map(after)
    old = outcome_map(before) if before else {f: "deny" for f in new}
    wider = [f for f in new if LEVEL[new[f]] > LEVEL[old[f]]]
    tighter = [f for f in new if LEVEL[new[f]] < LEVEL[old[f]]]

    def sample(fs):
        seen, rows = set(), []
        for f in fs:
            key = (f.action, f.recipient, f.classification)
            if key not in seen:
                seen.add(key)
                rows.append({"request": f.describe(), "before": old[f], "after": new[f]})
        return rows[:12]

    return {"space": len(new), "expanded": len(wider), "narrowed": len(tighter),
            "expansion_examples": sample(wider), "narrowing_examples": sample(tighter)}
