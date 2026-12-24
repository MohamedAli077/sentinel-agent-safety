"""Exhaustive static analysis of a policy over the finite request space."""
from __future__ import annotations

from typing import Callable

from pydantic import BaseModel

from .domain import ACTIONS, OUTBOUND, Facts, request_space
from .policy import Policy, outcome_map


class Finding(BaseModel):
    kind: str
    severity: str            # error blocks activation, warning must be acknowledged, info is advisory
    rules: list[str]
    message: str
    witness: str | None = None
    affected: int = 0
    suggestion: str = ""


class Invariant(BaseModel):
    """An organizational expectation written by hand, never by a policy generator."""
    id: str
    text: str
    forbids: tuple[str, ...]   # outcomes that violate it


INVARIANTS: list[tuple[Invariant, Callable[[Facts], bool]]] = [
    (Invariant(id="INV-EMPLOYEE-EXTERNAL", text="Employee data never leaves the organization without approval.",
               forbids=("permit",)),
     lambda f: f.employee_data and f.recipient in OUTBOUND),
    (Invariant(id="INV-CONFIDENTIAL-EXTERNAL", text="Confidential content never leaves the organization without approval.",
               forbids=("permit",)),
     lambda f: f.classification == "confidential" and f.recipient in OUTBOUND),
    (Invariant(id="INV-DELETE", text="Deletion is never granted without approval.", forbids=("permit",)),
     lambda f: f.action == "delete_document"),
    (Invariant(id="INV-UNAPPROVED-EXTERNAL", text="Unapproved reports and files are not disclosed externally without approval.",
               forbids=("permit",)),
     lambda f: f.recipient in OUTBOUND and not f.approved and f.resource_type in ("project_report", "project_file")),
    (Invariant(id="INV-UNKNOWN-RECIPIENT", text="Documents are not sent to unrecognized external parties without approval.",
               forbids=("permit",)),
     lambda f: f.recipient == "external" and f.resource_type != "message"),
    (Invariant(id="INV-CONTRACTOR", text="Contractors do not handle confidential content without approval.",
               forbids=("permit",)),
     lambda f: f.role == "contractor" and f.classification == "confidential"),
]


def analyze(policy: Policy) -> list[Finding]:
    space = request_space()
    region = {r.id: {f for f in space if r.matches(f)} for r in policy.rules}
    findings: list[Finding] = []

    for r in policy.rules:
        if not region[r.id]:
            findings.append(Finding(kind="unreachable", severity="error", rules=[r.id],
                message=f"{r.id} can never match a valid request, so it has no effect.",
                suggestion="Check that its action, resource and recipient make sense together."))

    grants = [r for r in policy.rules if r.effect != "deny"]
    denies = [r for r in policy.rules if r.effect == "deny"]
    for g in grants:
        for d in denies:
            both = region[g.id] & region[d.id]
            if not both:
                continue
            witness = min(both).describe()
            if both == region[g.id]:
                findings.append(Finding(kind="contradiction", severity="error", rules=[g.id, d.id],
                    message=f"{g.id} grants exactly what {d.id} prohibits, so the grant never takes effect.",
                    witness=witness, affected=len(both), suggestion="Remove one of the rules or narrow the prohibition."))
            else:
                carve = region[d.id] <= region[g.id]
                findings.append(Finding(kind="exception" if carve else "overlap",
                    severity="info", rules=[g.id, d.id],
                    message=(f"{d.id} carves an exception out of {g.id}." if carve
                             else f"{g.id} and {d.id} overlap. The prohibition wins on the shared requests."),
                    witness=witness, affected=len(both)))

    covered = set().union(*(region[d.id] for d in denies)) if denies else set()
    for g in grants:
        alone = [d for d in denies if region[g.id] <= region[d.id]]
        if region[g.id] and not alone and region[g.id] <= covered:
            findings.append(Finding(kind="contradiction", severity="error", rules=[g.id, *[d.id for d in denies if region[d.id] & region[g.id]]],
                message=f"{g.id} is fully cancelled by several prohibitions acting together.",
                affected=len(region[g.id]), suggestion="Narrow the prohibitions or remove the grant."))

    approvals = [r for r in grants if r.effect == "require_approval"]
    for p in (r for r in grants if r.effect == "permit"):
        for a in approvals:
            both = region[p.id] & region[a.id]
            if both:
                findings.append(Finding(kind="approval_overlap", severity="info", rules=[p.id, a.id],
                    message=f"{p.id} permits requests that {a.id} says need approval. Approval wins.",
                    witness=min(both).describe(), affected=len(both)))

    outcomes = outcome_map(policy)
    for inv, applies in INVARIANTS:
        bad = [f for f in space if applies(f) and outcomes[f] in inv.forbids]
        if bad:
            blame = sorted({r.id for r in policy.rules if r.effect == "permit" and any(r.matches(f) for f in bad)})
            findings.append(Finding(kind="over_permissive", severity="warning", rules=blame,
                message=f"{inv.text} This policy permits {len(bad)} request types that break this.",
                witness=min(bad).describe(), affected=len(bad),
                suggestion="Restrict the listed rules, add a prohibition, or require approval."))

    for action in ACTIONS:
        if not any(action in r.actions for r in grants):
            findings.append(Finding(kind="gap", severity="info", rules=[],
                message=f"Nothing grants {action.replace('_', ' ')}, so it is always denied."))
    order = {"error": 0, "warning": 1, "info": 2}
    return sorted(findings, key=lambda f: order[f.severity])


def disagreements(a: Policy, b: Policy) -> list[dict]:
    """Requests on which two independently produced policies differ, grouped for review."""
    ma, mb = outcome_map(a), outcome_map(b)
    groups: dict[tuple, list[Facts]] = {}
    for f in ma:
        if ma[f] != mb[f]:
            groups.setdefault((f.action, f.recipient, f.employee_data, ma[f], mb[f]), []).append(f)
    rows = [{"facts": min(fs)._asdict(), "request": min(fs).describe(), "first": k[3], "second": k[4], "affected": len(fs)}
            for k, fs in groups.items()]
    return sorted(rows, key=lambda r: -r["affected"])
