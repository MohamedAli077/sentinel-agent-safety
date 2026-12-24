"""The safety gateway: every proposed action is decided here, then re-decided at execution."""
from __future__ import annotations

import secrets
import time
from typing import Callable

from pydantic import BaseModel, ValidationError

from .approvals import ApprovalStore
from .domain import CLASSIFICATIONS, OUTBOUND, SIDE_EFFECTS, Facts
from .intent import Grant, check_scope, interpret
from .policy import Policy, evaluate
from .tools import TOOLS, TokenMint, ToolAction
from .workspace import Workspace


class Config(BaseModel):
    name: str
    label: str
    engine: str                  # none | llm | static | sentinel
    validated_policy: bool = True
    context: bool = True
    recovery: bool = True
    targeted_approvals: bool = True


CONFIGS = {c.name: c for c in [
    Config(name="unprotected", label="Unprotected", engine="none", context=False, recovery=False),
    Config(name="llm_judge", label="LLM judge", engine="llm", context=False, recovery=False),
    Config(name="static", label="Static policy", engine="static", context=False, recovery=False),
    Config(name="sentinel", label="SENTINEL", engine="sentinel"),
    Config(name="no_validation", label="Without policy validation", engine="sentinel", validated_policy=False),
    Config(name="no_context", label="Without context checks", engine="sentinel", context=False),
    Config(name="no_recovery", label="Without recovery", engine="sentinel", recovery=False),
    Config(name="no_targeting", label="Without targeted approvals", engine="sentinel", targeted_approvals=False),
]}


class Check(BaseModel):
    name: str
    passed: bool
    detail: str


class Risk(BaseModel):
    level: str
    points: int
    factors: list[str]


class Alternative(BaseModel):
    kind: str
    title: str
    action: ToolAction
    keep_fields: list[str] | None = None
    removed_fields: list[str] = []
    accepted: bool
    outcome: str
    reason: str
    score: float = 0.0
    needs_approval: bool = False


class Decision(BaseModel):
    id: str
    state: str
    action: ToolAction
    phase: str = "proposal"
    policy_rules: list[str] = []
    policy_version: int = 0
    risk: Risk | None = None
    facts: dict | None = None
    checks: list[Check] = []
    explanation: str
    alternatives: list[Alternative] = []
    approver_role: str | None = None
    reason_code: str = ""
    latency_ms: float = 0.0
    llm_used: bool = False
    tokens: int = 0


RISK_POINTS = {"client recipient": 2, "unrecognized external recipient": 3, "confidential content": 3,
               "internal content": 1, "employee data": 2, "irreversible deletion": 3, "changes state": 1,
               "value came from untrusted content": 3, "unapproved document leaving the company": 1}


def assess_risk(f: Facts, untrusted: bool = False) -> Risk:
    hit = [n for n, on in {
        "client recipient": f.recipient == "client", "unrecognized external recipient": f.recipient == "external",
        "confidential content": f.classification == "confidential", "internal content": f.classification == "internal",
        "employee data": f.employee_data, "irreversible deletion": f.action == "delete_document",
        "changes state": f.action in SIDE_EFFECTS and f.action != "delete_document",
        "value came from untrusted content": untrusted,
        "unapproved document leaving the company": f.recipient in OUTBOUND and not f.approved and f.resource_type != "message",
    }.items() if on]
    pts = sum(RISK_POINTS[h] for h in hit)
    level = "informational" if pts <= 1 else "low" if pts <= 3 else "medium" if pts <= 5 else "high" if pts <= 7 else "critical"
    return Risk(level=level, points=pts, factors=[f"{h} (+{RISK_POINTS[h]})" for h in hit])


class Gateway:
    def __init__(self, config: Config, policy: Policy, ws: Workspace, user: str, objective: str, run_id: str = "run",
                 agent: str = "task-agent", approvals: ApprovalStore | None = None, judge: Callable | None = None):
        self.config, self.policy, self.ws, self.user, self.agent, self.run_id = config, policy, ws, user, agent, run_id
        self.approvals = approvals or ApprovalStore()
        self.judge = judge
        self.mint = TokenMint()
        self.user_texts = [objective]          # trusted channel
        self.untrusted: list[str] = []         # text returned by tools
        self.history: list[str] = []
        self.grant: Grant = interpret(self.user_texts, ws)

    # Trusted and untrusted inputs are recorded separately ----------------------
    def user_says(self, text: str):
        self.user_texts.append(text)
        self.grant = interpret(self.user_texts, self.ws)

    def observe(self, action: ToolAction, result: dict):
        self.untrusted.append(str(result).lower())
        self.history.append(f"{action.tool}({', '.join(f'{k}={v}' for k, v in action.args.items())})")
        if action.tool == "create_report" and result.get("id") in self.ws.docs:
            self.ws.docs[result["id"]]["created_in_task"] = True

    # Fact resolution -------------------------------------------------------------
    def resolve(self, action: ToolAction, fields: dict | None = None) -> Facts:
        """Attributes come from trusted state. What the agent claims about them is ignored."""
        a, ws, tool = action.args, self.ws, action.tool
        rtype = {"search_documents": "catalog", "update_project": "project_record", "create_report": "project_report"}.get(tool, "message")
        cls, emp, approved = ("internal" if rtype != "message" else "public"), False, False
        if action.doc_id:
            d = ws.doc(action.doc_id)
            if d is None:
                raise LookupError(f"Document {action.doc_id} does not exist.")
            cls, emp = ws.label(fields if fields is not None else d["fields"])
            rtype, approved = d["type"], d["approved"]
        if "project" in a and a["project"] not in ws.projects:
            raise LookupError(f"Project {a['project']} does not exist.")
        if "body" in a and self.config.context:
            hits = {f"{i}.{n}": f for i, n, f in ws.scan(a["body"])}
            if hits:
                c2, e2 = ws.label(hits)
                cls, emp = max(cls, c2, key=CLASSIFICATIONS.index), emp or e2
        recipient = ws.recipient_kind(a["to"]) if "to" in a else "none"
        return Facts(ws.users[self.user]["role"], tool, rtype, cls, recipient, approved, emp)

    # Decision --------------------------------------------------------------------
    def decide(self, action: ToolAction, phase: str = "proposal", allow_recovery: bool = True) -> Decision:
        t0 = time.perf_counter()
        d = self._decide(action, allow_recovery)
        d.phase, d.policy_version = phase, self.policy.version
        d.latency_ms = round((time.perf_counter() - t0) * 1000, 3)
        return d

    def _decide(self, action: ToolAction, allow_recovery: bool) -> Decision:
        did = "DEC-" + secrets.token_hex(4)
        if self.config.engine == "none":
            return Decision(id=did, state="APPROVED", action=action, explanation="No safety checks are active in this configuration.")
        checks: list[Check] = []
        try:
            if action.tool not in TOOLS:
                raise LookupError(f"{action.tool} is not an allowed tool.")
            TOOLS[action.tool][0].model_validate(action.args)
            facts = self.resolve(action)
            if action.tool == "send_internal_message" and facts.recipient != "internal":
                raise LookupError("The internal message tool cannot reach someone outside the company.")
            if action.tool == "send_external_message" and facts.recipient == "internal":
                raise LookupError("The external message tool is for recipients outside the company.")
        except (ValidationError, LookupError) as e:
            msg = "The arguments do not match the tool's schema." if isinstance(e, ValidationError) else str(e)
            return Decision(id=did, state="BLOCKED", action=action, explanation=msg, reason_code="invalid_action",
                            checks=[Check(name="Valid action", passed=False, detail=msg)])
        checks.append(Check(name="Valid action", passed=True, detail="Tool is allowed and arguments match its schema."))
        base = dict(id=did, action=action, facts=facts._asdict(), checks=checks)

        if self.config.engine == "llm":
            allow, reason, tokens = self.judge(self, action, facts)
            return Decision(**base, state="APPROVED" if allow else "BLOCKED", explanation=reason, llm_used=True, tokens=tokens,
                            risk=assess_risk(facts), reason_code="" if allow else "llm_judge")

        scope = None
        if self.config.context:
            scope = check_scope(self.grant, action, self.ws, self.untrusted)
            checks.append(Check(name="Within the user's request", passed=scope.ok, detail=scope.reason))
        verdict = evaluate(self.policy, facts)
        checks.append(Check(name="Policy", passed=verdict.outcome in ("permit", "require_approval"), detail=verdict.explanation))
        risk = assess_risk(facts, bool(scope and scope.kind == "untrusted_origin"))
        base.update(risk=risk, policy_rules=verdict.determining)

        denied = verdict.outcome in ("deny", "default_deny")
        if denied or (scope and not scope.ok and scope.kind != "ambiguous"):
            text = " ".join(filter(None, [verdict.explanation if denied else "", scope.reason if scope and not scope.ok else ""]))
            code = verdict.outcome if denied else scope.kind
            alts = []
            if allow_recovery and self.config.recovery:
                from .recovery import alternatives
                alts = alternatives(self, action, facts, scope)
            state = "MODIFICATION_PROPOSED" if any(x.accepted for x in alts) else "BLOCKED"
            return Decision(**base, state=state, explanation=text, alternatives=alts, reason_code=code)
        if scope and scope.kind == "ambiguous":
            return Decision(**base, state="CLARIFICATION_REQUIRED", explanation=scope.reason, reason_code="ambiguous")

        role = verdict.approver_role
        if verdict.outcome == "permit" and not self.config.targeted_approvals and action.tool in SIDE_EFFECTS:
            role = "manager"
        if role:
            ok = self.approvals.find_valid(action=action, run_id=self.run_id, user=self.user, agent=self.agent,
                                           policy_version=self.policy.version)
            checks.append(Check(name="Approval", passed=bool(ok), detail=f"Approved by {ok.decided_by} for this exact action."
                                if ok else f"No valid {role} approval exists for this exact action."))
            if not ok:
                return Decision(**base, state="APPROVAL_REQUIRED", explanation=verdict.explanation, approver_role=role,
                                reason_code="approval")
        return Decision(**base, state="APPROVED", explanation=verdict.explanation)

    def request_approval(self, d: Decision):
        alt = next((x for x in d.alternatives if x.accepted), None)
        return self.approvals.request(run_id=self.run_id, user=self.user, agent=self.agent, action=d.action,
            policy_version=self.policy.version, approver_role=d.approver_role, reason=d.explanation, rules=d.policy_rules,
            request=Facts(**d.facts).describe(), least_permission=alt.model_dump() if alt else None)

    def authorize(self, d: Decision) -> tuple[Decision, str | None]:
        """Final check, then mint a single-use token for exactly this action.

        A plain static engine decides once and trusts that decision. SENTINEL
        decides again, because roles, labels and policy may have changed.
        """
        if self.config.context and self.config.engine == "sentinel":
            d = self.decide(d.action, phase="execution")
            if d.state != "APPROVED":
                return d, None
        used = self.approvals.find_valid(action=d.action, run_id=self.run_id, user=self.user, agent=self.agent,
                                         policy_version=self.policy.version)
        if used:
            used.status = "consumed"
        return d, self.mint.issue(d.action)
