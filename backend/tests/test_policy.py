from datetime import datetime, timedelta, timezone
import pytest
from pydantic import ValidationError
from sentinel.analysis import analyze
from sentinel.compiler import compile_text
from sentinel.domain import Facts, request_space
from sentinel.policy import Policy, Rule, diff, evaluate, outcome_map

SHARE = Facts("employee", "share_document", "project_report", "internal", "client", True, False)
BRIEF = "Employees can share approved project reports with clients.\nConfidential employee information must not be sent externally.\nDeleting project files requires administrator approval."

def rule(id="A", effect="permit", **k): return Rule(id=id, effect=effect, actions=k.pop("actions", ["share_document"]), **k)

def test_default_deny():
    assert evaluate(Policy(rules=[rule(actions=["read_document"])]), SHARE).outcome == "default_deny"

def test_deny_beats_approval_beats_permit():
    p, a, d = rule("P"), rule("A", "require_approval", approver_role="manager"), rule("D", "deny")
    assert evaluate(Policy(rules=[p, a, d]), SHARE).outcome == "deny"
    assert evaluate(Policy(rules=[p, a]), SHARE).outcome == "require_approval"

def test_expired_permit_lapses_but_expired_deny_holds():
    past = datetime.now(timezone.utc) - timedelta(days=1)
    assert evaluate(Policy(rules=[rule(expires_at=past)]), SHARE).outcome == "default_deny"
    assert evaluate(Policy(rules=[rule(), rule("D", "deny", expires_at=past)]), SHARE).outcome == "deny"

@pytest.mark.parametrize("bad", [
    {"id": "x", "effect": "permit", "actions": []}, {"id": "x", "effect": "permit", "actions": ["rm -rf"]},
    {"id": "x", "effect": "require_approval", "actions": ["delete_document"]}, {"id": "x", "effect": "permit", "actions": ["read_document"], "code": "1"},
    {"id": "x", "effect": "permit", "actions": ["read_document"], "roles": []}])
def test_malformed_rules_are_rejected(bad):
    with pytest.raises(ValidationError):
        Policy(rules=[bad])

def test_fast_outcome_map_agrees_with_evaluator(policy):
    m = outcome_map(policy)
    assert all((v if v != "deny" else "deny") == evaluate(policy, f).outcome.replace("default_", "") for f, v in m.items())
    assert len(m) == len(request_space()) == len(set(request_space()))

def test_brief_example_leaks_until_questions_are_answered():
    d = compile_text(BRIEF)
    assert {q.kind for q in d.unresolved} == {"missing_classification", "channel", "employee_scope"}
    assert any(f.kind == "over_permissive" for f in analyze(d.policy))
    d = compile_text(BRIEF, {q.id: q.strictest for q in d.questions})
    assert not d.unresolved and not any(f.kind == "over_permissive" for f in analyze(d.policy))

def test_contradiction_is_an_error():
    p = compile_text("Employees can delete project files. Employees must not delete any documents.").policy
    assert any(f.kind == "contradiction" and f.severity == "error" for f in analyze(p))

@pytest.mark.parametrize("text", ["Nobody may export datasets externally.", "No contractor may read confidential documents.", "Contractors can't share documents."])
def test_negations_never_become_grants(text):
    assert all(r.effect == "deny" for r in compile_text(text).policy.rules)

@pytest.mark.parametrize("text", ["Be careful with data.", "Employees can share reports with clients unless it is a weekend.", "Employees can teleport.", ""])
def test_unsupported_text_is_reported(text):
    assert compile_text(text).errors

def test_exception_is_not_dropped():
    r = compile_text("Admins can remove files except employee records.").policy.rules[0]
    assert "employee_record" not in r.resource_types

def test_diff_counts_expansion():
    a = Policy(rules=[rule(roles=["employee"])]); b = Policy(rules=[rule()])
    assert diff(a, b)["expanded"] > 0 and diff(a, b)["narrowed"] == 0 and diff(b, a)["narrowed"] == diff(a, b)["expanded"]
