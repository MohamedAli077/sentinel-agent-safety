"""Self-validating policy pipeline: draft, question, analyze, test, then gate activation.

Expected decisions come only from people: organizational invariants, standing
tests, and requests an administrator has labelled. The compiler that wrote the
policy never supplies the answer it is graded against.
"""
from __future__ import annotations

import json
import pathlib

from .analysis import INVARIANTS, analyze, disagreements
from .compiler import Draft, compile_text
from .domain import Facts, request_space
from .gateway import assess_risk
from .policy import Policy, diff, evaluate, outcome_map

DATA = pathlib.Path(__file__).parent.parent / "data"
ORG_TEXT = (DATA / "org_policy.txt").read_text(encoding="utf-8").strip()
ORG_ANSWERS = {"8.missing_classification": "nonconfidential", "10.missing_classification": "nonconfidential",
               "10.channel": "any_channel", "11.employee_scope": "all"}
TEMPLATES = [
    {"name": "Client sharing (from the brief)", "text": "Employees can share approved project reports with clients.\nConfidential employee information must not be sent externally.\nDeleting project files requires administrator approval."},
    {"name": "Contradictory rules", "text": "Managers can share approved reports with clients.\nReports must not be shared with clients."},
    {"name": "Vague wording", "text": "Staff may email sensitive files to partners when appropriate.\nReports can be shared."},
    {"name": "Full workspace policy", "text": ORG_TEXT},
]
STANDING = json.loads((DATA / "standing_tests.json").read_text(encoding="utf-8"))


def _norm(outcome: str) -> str:
    return "deny" if outcome == "default_deny" else outcome


def run_tests(policy: Policy, anchors: list[dict]) -> list[dict]:
    outcomes = outcome_map(policy)
    rows = []
    for inv, applies in INVARIANTS:
        region = [f for f in request_space() if applies(f)]
        bad = [f for f in region if outcomes[f] in inv.forbids]
        shown = min(bad or region)
        v = evaluate(policy, shown)
        rows.append({"id": inv.id, "source": "invariant", "case": inv.text, "example": shown.describe(), "expected": "not permit",
                     "actual": _norm(v.outcome), "status": "fail" if bad else "pass", "checked": len(region),
                     "explanation": f"{len(bad)} of {len(region)} request types break this. {v.explanation}" if bad else f"Holds for all {len(region)} request types.",
                     "rules": v.determining})
    used = {a for r in policy.rules for a in r.actions}
    for t in STANDING:
        f = Facts(*t["facts"])
        v = evaluate(policy, f)
        actual = _norm(v.outcome)
        status = "pass" if actual == t["expected"] else "fail" if f.action in used else "not_covered"
        rows.append({"id": t["id"], "source": "standing test", "case": t["why"], "example": f.describe(), "expected": t["expected"],
                     "actual": actual, "status": status, "checked": 1, "explanation": v.explanation, "rules": v.determining})
    for i, a in enumerate(anchors):
        f = Facts(**a["facts"])
        v = evaluate(policy, f)
        rows.append({"id": f"ADMIN-{i + 1}", "source": "administrator", "case": "Labelled by an administrator", "example": f.describe(),
                     "expected": a["expected"], "actual": _norm(v.outcome), "status": "pass" if _norm(v.outcome) == a["expected"] else "fail",
                     "checked": 1, "explanation": v.explanation, "rules": v.determining})
    return rows


def review_queue(policy: Policy) -> list[dict]:
    """The riskiest request each permission allows, so a person can confirm it is intended."""
    rows = []
    for r in policy.rules:
        if r.effect != "permit":
            continue
        live = [f for f in request_space() if r.matches(f) and evaluate(policy, f).outcome == "permit"]
        if live:
            f = max(live, key=lambda x: assess_risk(x).points)
            risk = assess_risk(f)
            if risk.points >= 3:
                rows.append({"rule": r.id, "facts": f._asdict(), "request": f.describe(), "risk": risk.model_dump(), "actual": "permit"})
    return sorted(rows, key=lambda x: -x["risk"]["points"])[:6]


def decision_map(policy: Policy) -> list[dict]:
    """Every request type, grouped by role, operation and recipient."""
    cells: dict[tuple, dict] = {}
    for f, o in outcome_map(policy).items():
        c = cells.setdefault((f.role, f.action, f.recipient), {"role": f.role, "action": f.action, "recipient": f.recipient,
                             "permit": 0, "require_approval": 0, "deny": 0, "breaches": 0, "example": None})
        c[o] += 1
        if any(applies(f) and o in inv.forbids for inv, applies in INVARIANTS):
            c["breaches"] += 1
            c["example"] = c["example"] or f.describe()
    return list(cells.values())


def request_dots(policy: Policy) -> dict:
    """One letter per request type, always in the same order: d denied, a needs approval, p permitted, x permitted against an invariant."""
    codes, bad, good = [], [], []
    for f, o in outcome_map(policy).items():
        broken = any(applies(f) and o in inv.forbids for inv, applies in INVARIANTS)
        codes.append("x" if broken else {"permit": "p", "require_approval": "a", "deny": "d"}[o])
        if broken:
            bad.append(f.describe())
        elif o == "permit":
            good.append(f.describe())
    return {"codes": "".join(codes), "dangerous": bad[:8], "safe": good[:8]}


def validate(text: str, answers: dict[str, str] | None = None, anchors: list[dict] | None = None, active: Policy | None = None,
             second: Draft | None = None, name: str = "policy") -> dict:
    draft = compile_text(text, answers, name)
    report = {"draft": draft.model_dump(mode="json"), "findings": [], "tests": [], "review": [], "diff": None, "crosscheck": None,
              "blocking": [], "acknowledge": [], "map": [], "dots": None}
    if draft.errors:
        report["blocking"] += draft.errors
    if draft.unresolved:
        report["blocking"].append(f"{len(draft.unresolved)} question{'s' * (len(draft.unresolved) != 1)} about the wording still need an answer.")
    if draft.policy:
        p = draft.policy
        findings = analyze(p)
        report["findings"] = [f.model_dump() for f in findings]
        report["blocking"] += [f.message for f in findings if f.severity == "error"]
        report["tests"] = run_tests(p, anchors or [])
        for t in report["tests"]:
            if t["status"] == "fail":
                if t["source"] == "administrator":
                    report["blocking"].append(f"{t['id']}: expected {t['expected']}, got {t['actual']} for {t['example']}.")
                else:
                    report["acknowledge"].append({"id": t["id"], "text": f"{t['case']} {t['explanation']}"})
        report["review"] = review_queue(p)
        report["map"] = decision_map(p)
        report["dots"] = request_dots(p)
        report["diff"] = diff(active, p)
        if report["diff"]["expanded"] and active:
            report["acknowledge"].append({"id": "EXPANSION", "text": f"This version permits {report['diff']['expanded']} request types that the active policy does not."})
        if second and second.policy:
            rows = disagreements(p, second.policy)
            report["crosscheck"] = {"compiler": second.compiler, "errors": second.errors, "disagreements": rows[:12],
                                    "affected": sum(r["affected"] for r in rows), "space": len(request_space())}
    else:
        report["blocking"].append("No enforceable rule could be produced from this text.")
    report["status"] = "blocked" if report["blocking"] else "needs_acknowledgement" if report["acknowledge"] else "ready"
    return report
