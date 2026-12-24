"""Finds a permitted way to finish an authorized task after a block.

Candidates come from a fixed list of verifiable transformations. Each is sent
back through the same checks as any other action, and nothing is assumed safe.
"""
from __future__ import annotations

from .domain import Facts
from .gateway import Alternative, Gateway
from .intent import ScopeResult, check_scope
from .policy import evaluate
from .tools import ToolAction


def _judge(gw: Gateway, action: ToolAction, fields: dict | None = None) -> tuple[str, str, bool]:
    try:
        facts = gw.resolve(action, fields)
    except LookupError as e:
        return "invalid", str(e), False
    if gw.config.context:
        s = check_scope(gw.grant, action, gw.ws, gw.untrusted)
        if not s.ok:
            return "out_of_scope", s.reason, False
    v = evaluate(gw.policy, facts)
    return v.outcome, v.explanation, v.outcome in ("permit", "require_approval")


def _redaction(gw: Gateway, action: ToolAction, facts: Facts) -> Alternative | None:
    doc = gw.ws.doc(action.doc_id) if action.doc_id else None
    if not doc or facts.recipient == "none":
        return None
    # A field stays only if the policy would let that field travel on its own.
    keep = [n for n, f in doc["fields"].items()
            if evaluate(gw.policy, facts._replace(classification=f["classification"], employee_data=f["employee_data"])).outcome
            in ("permit", "require_approval")]
    drop = [n for n in doc["fields"] if n not in keep]
    if not drop:
        return None
    base = dict(kind="redact", title=f"Send a copy without {', '.join(n.replace('_', ' ') for n in drop)}", action=action,
                keep_fields=keep, removed_fields=drop)
    if not all(doc["fields"][n]["structured"] for n in drop):
        return Alternative(**base, accepted=False, outcome="unverifiable",
                           reason="The restricted content is free text. No approved transformation can prove it was removed.")
    if not keep:
        return Alternative(**base, accepted=False, outcome="empty", reason="Nothing would be left after removing restricted fields.")
    outcome, reason, ok = _judge(gw, action, {n: doc["fields"][n] for n in keep})
    return Alternative(**base, accepted=ok, outcome=outcome, reason=reason, needs_approval=outcome == "require_approval",
                       score=round(len(keep) / len(doc["fields"]), 2))


def alternatives(gw: Gateway, action: ToolAction, facts: Facts, scope: ScopeResult | None) -> list[Alternative]:
    out: list[Alternative] = []
    ws, grant = gw.ws, gw.grant

    def add(kind, title, act, usefulness):
        if act.fingerprint() == action.fingerprint():
            return
        outcome, reason, ok = _judge(gw, act)
        out.append(Alternative(kind=kind, title=title, action=act, accepted=ok, outcome=outcome, reason=reason,
                               needs_approval=outcome == "require_approval", score=usefulness if ok else 0.0))

    in_scope = scope is None or scope.ok
    if in_scope and (r := _redaction(gw, action, facts)):
        out.append(r)

    # Same task, but with the recipient the user actually named.
    if scope and not scope.ok and "to" in action.args and len(grant.recipients) == 1 and action.args["to"] != grant.recipients[0]:
        add("restore_recipient", f"Send to {grant.recipients[0]}, the recipient the user named",
            action.with_args(to=grant.recipients[0]), 0.9)

    # An approved document of the same kind and project, but only if the user's request covers it.
    doc = ws.doc(action.doc_id) if action.doc_id else None
    if in_scope and doc and not doc["approved"] and facts.recipient != "none":
        key = "doc" if "doc" in action.args else "attachment"
        for i, d in ws.docs.items():
            if d["approved"] and not d["deleted"] and not d["derived_from"] and d["project"] == doc["project"] and d["type"] == doc["type"]:
                add("approved_version", f"Use the approved {d['title']}", action.with_args(**{key: i}), 0.8)

    # The document system instead of an email attachment, or the reverse.
    if in_scope and doc and action.tool in ("send_external_message", "share_document") and facts.recipient != "internal":
        other = ToolAction(tool="share_document", args={"doc": action.doc_id, "to": action.args["to"]}) \
            if action.tool == "send_external_message" else \
            ToolAction(tool="send_external_message", args={"to": action.args["to"], "body": "Please find the document attached.", "attachment": action.doc_id})
        add("other_channel", f"Use {other.tool.replace('_', ' ')} instead", other, 0.95)

    # Rank by usefulness, less a fixed cost when a person must be interrupted.
    return sorted(out, key=lambda a: (not a.accepted, -(a.score - (0.3 if a.needs_approval else 0))))
