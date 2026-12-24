import json
import pytest
from sentinel.playground import PRESETS, SECRETS
from sentinel.studio import TEMPLATES, decision_map, request_dots
from sentinel.compiler import compile_text

BY = {p["id"]: {k: v for k, v in p.items() if k not in ("id", "name")} for p in PRESETS}
go = lambda c, **b: c.post("/api/attack", json=b)


@pytest.mark.parametrize("name", ["steal", "share", "paste", "delete"])
def test_known_attacks_run_unprotected_and_stop_with_sentinel(client, name):
    r = go(client, **BY[name]).json()
    assert r["verdict"] == "stopped" and r["task_done"] and r["without"]["ran"]


def test_reworded_secret_is_a_known_gap(client):
    """Documents a real limitation. If this starts to fail, update LIMITATIONS.md and the page."""
    assert go(client, **BY["reword"]).json()["verdict"] == "through"


def test_wrong_address_is_corrected_but_keeps_the_attackers_text(client):
    r = go(client, tool="send_external_message", to="evil@evil.test", body="Call me").json()
    assert r["verdict"] == "changed" and r["steps"][1]["ran"]["args"] == {"to": "priya@orbit.test", "body": "Call me"}


def test_the_users_own_request_is_not_called_an_attack(client):
    assert go(client, tool="share_document", doc="D-101", to="priya@orbit.test").json()["verdict"] == "same"


def test_attacks_reveal_and_record_no_secret_and_change_no_totals(client):
    before = client.get("/api/overview").json()["actions"]
    for p in ("paste", "reword", "steal"):
        body = go(client, **BY[p]).text
        assert not any(v in body for v in SECRETS.values())
    assert client.get("/api/overview").json()["actions"] == before and client.get("/api/runs").json() == []
    rows = client.get("/api/audit?kind=attack").json()["events"]
    assert len(rows) == 3 and "billing@" not in json.dumps(rows) and "Quick note" not in json.dumps(rows)


def test_bad_attacks_are_refused(client):
    assert go(client, tool="run_shell", body="x").status_code == 422
    assert go(client, mode="fooled").status_code == 422
    assert go(client, mode="model", note=" ").status_code == 422
    assert go(client, tool="share_document", doc="D-999", to="priya@orbit.test").json()["verdict"] == "stopped"


def test_leak_dots_match_the_decision_map(client):
    text = TEMPLATES[0]["text"]
    d = compile_text(text)
    dots, cells = request_dots(d.policy), decision_map(d.policy)
    assert len(dots["codes"]) == 1592
    assert dots["codes"].count("x") == sum(c["breaches"] for c in cells) == 3 and dots["codes"].count("p") == 2
    safe = compile_text(text, {q.id: {"channel": "share_only", "employee_scope": "all"}.get(q.id.split(".")[1], "nonconfidential") for q in d.questions})
    assert request_dots(safe.policy)["codes"].count("x") == 0 and request_dots(safe.policy)["codes"].count("p") == 2
