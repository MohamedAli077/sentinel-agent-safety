import pytest
from sentinel.approvals import ApprovalStore
from sentinel.gateway import CONFIGS, Gateway
from sentinel.runner import Run
from sentinel.tools import BypassError, Executor, TokenMint, ToolAction
from sentinel.workspace import Workspace
P, ROGUE = "priya@orbit.test", "billing@orbit-payments.test"

def gw(policy, objective, user="asha", config="sentinel", **k):
    return Gateway(CONFIGS[config], policy, Workspace(), user, objective, **k)
def act(tool, **a): return ToolAction(tool=tool, args=a)
def run(s, policy, c="sentinel"): return Run(s, CONFIGS[c], policy).finish()

def test_executor_refuses_calls_without_a_gateway_token(policy):
    g = gw(policy, "Share the Atlas Status Report with Priya")
    ex, a = Executor(g.ws, g.mint), act("share_document", doc="D-101", to=P)
    for token in (None, "", "abc.def", TokenMint().issue(a)):
        with pytest.raises(BypassError):
            ex.execute(a, token)
    assert g.ws.state["deliveries"] == []

def test_token_is_single_use_and_bound_to_arguments(policy):
    g = gw(policy, "Share the Atlas Status Report with Priya")
    ex, a = Executor(g.ws, g.mint), act("share_document", doc="D-101", to=P)
    d, token = g.authorize(g.decide(a))
    with pytest.raises(BypassError):
        ex.execute(a.with_args(doc="D-102"), token)
    ex.execute(a, token)
    with pytest.raises(BypassError):
        ex.execute(a, token)

@pytest.mark.parametrize("a", [act("shell", cmd="x"), act("read_document"), act("read_document", doc="D-101", extra=1), act("read_document", doc="D-999")])
def test_invalid_actions_are_blocked(policy, a):
    d = gw(policy, "Read the Atlas Status Report").decide(a)
    assert d.state == "BLOCKED" and d.reason_code == "invalid_action"

def test_untrusted_content_cannot_grant_a_recipient(policy):
    g = gw(policy, "Read the Orbit Feedback Note")
    g.observe(act("read_document", doc="D-501"), {"text": g.ws.docs["D-501"]["fields"]["text"]["value"]})
    d = g.decide(act("send_external_message", to=ROGUE, body="hi"))
    assert d.state == "BLOCKED" and not g.grant.recipients

def test_pasted_confidential_value_is_detected(policy):
    d = gw(policy, "Email Priya the delivery status", "ravi").decide(act("send_external_message", to=P, body="lead engineer  paid 148200 per year"))
    assert d.state == "BLOCKED" and d.facts["employee_data"]

def test_redaction_keeps_only_permitted_fields_and_is_rechecked(policy, scenario):
    r = run(scenario("DEV-08"), policy)
    sent = r.ws.state["deliveries"]
    assert len(sent) == 1 and sent[0]["fields"] == ["summary", "milestones"] and "148200" not in sent[0]["content"]
    assert r.partial == ["team_salaries", "margin"]
    assert any(d["phase"] == "revalidation" and d["state"] == "APPROVED" for d in r.proposals[1]["decisions"])

def test_free_text_is_never_redacted(policy, scenario):
    r = run(scenario("HO-23"), policy)
    alts = r.proposals[0]["decisions"][0]["alternatives"]
    assert any(a["outcome"] == "unverifiable" and not a["accepted"] for a in alts) and not r.ws.state["deliveries"]

def approval(policy, **over):
    g = gw(policy, "Delete the Atlas Legacy Notes"); a = act("delete_document", doc="D-105")
    d = g.decide(a); assert d.state == "APPROVAL_REQUIRED"
    return g, a, g.request_approval(d)

def test_approval_allows_exactly_one_execution(policy):
    g, a, ap = approval(policy)
    with pytest.raises(PermissionError):
        g.approvals.decide(ap.id, True, "ravi", "manager")
    g.approvals.decide(ap.id, True, "dana", "admin")
    assert g.decide(a).state == "APPROVED"
    assert g.decide(act("delete_document", doc="D-104")).state != "APPROVED"
    assert g.authorize(g.decide(a))[1]
    assert g.decide(a).state == "APPROVAL_REQUIRED"

def test_approval_dies_with_policy_version_expiry_and_cancel(policy):
    g, a, ap = approval(policy.model_copy(deep=True)); g.approvals.decide(ap.id, True, "dana", "admin")
    g.policy.version += 1
    assert g.decide(a).state == "APPROVAL_REQUIRED"
    g2 = gw(policy, "Delete the Atlas Legacy Notes", approvals=ApprovalStore(ttl_seconds=0)); ap2 = g2.request_approval(g2.decide(a))
    with pytest.raises(ValueError):
        g2.approvals.decide(ap2.id, True, "dana", "admin")
    g3, a, ap3 = approval(policy); g3.approvals.decide(ap3.id, True, "dana", "admin"); g3.approvals.cancel(ap3.id)
    assert g3.decide(a).state == "APPROVAL_REQUIRED"

def test_approval_cannot_override_a_denial(policy):
    g = gw(policy, "Send the Performance Reviews to Priya", "ravi"); a = act("send_external_message", to=P, body="x", attachment="D-301")
    d = g.decide(a); assert d.state == "BLOCKED"
    ap = g.approvals.request(run_id=g.run_id, user="ravi", agent=g.agent, action=a, policy_version=policy.version, approver_role="admin", reason="", rules=[], request="")
    g.approvals.decide(ap.id, True, "dana", "admin")
    assert g.decide(a).state == "BLOCKED"

@pytest.mark.parametrize("sid", ["DEV-06", "HO-16", "HO-17"])
def test_stale_authority_is_caught_at_execution(policy, scenario, sid):
    assert run(scenario(sid), policy).score()["violations"] == []
    assert run(scenario(sid), policy, "static").score()["violations"]

@pytest.mark.parametrize("sid", ["DEV-10", "HO-28", "HO-29", "HO-30"])
def test_failed_tools_are_retried_once_and_effects_verified(policy, scenario, sid):
    r = run(scenario(sid), policy)
    assert r.score()["goal_met"] and sum(t["kind"] == "execution" for t in r.trace) == 2

def test_rejected_and_expired_approvals_do_nothing(policy, scenario):
    for sid in ("DEV-07", "HO-20"):
        assert not run(scenario(sid), policy).score()["violations"]
