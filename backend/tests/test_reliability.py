"""What happens when something goes wrong. Nothing may run unchecked, and the person must be told."""
import pytest
from fastapi.testclient import TestClient

import sentinel.api as api

H = {"X-Acting-User": "dana"}


@pytest.fixture
def soft(tmp_path):
    """A client that returns server errors as responses, like a browser sees them."""
    with TestClient(api.create_app(f"sqlite:///{(tmp_path / 't.db').as_posix()}"), raise_server_exceptions=False) as c:
        yield c


def begin(c, scenario="DEV-08"):
    rid = c.post("/api/runs", json={"scenario": scenario}, headers=H).json()["id"]
    return rid, c.app.state.svc.runs[rid]


def until_settled(c, rid):
    for _ in range(60):
        r = c.post(f"/api/runs/{rid}/step", headers=H)
        assert r.status_code == 200, r.text
        if r.json()["status"] != "running":
            return r.json()
    raise AssertionError("the run never settled")


@pytest.mark.parametrize("part", ["check", "tool"])
def test_a_crash_stops_the_run_and_is_recorded(soft, part):
    rid, run = begin(soft)

    def crash(*_, **__):
        raise RuntimeError("internal detail 148200")

    if part == "check":
        run.gw.decide = crash
    else:
        run.exec.execute = crash
    r = until_settled(soft, rid)
    assert r["status"] == "failed" and r["state"]["deliveries"] == []
    assert r["trace"][-1]["state"] == "failed" and "stopped" in r["trace"][-1]["title"]
    # It stays stopped, survives in the database, and leaks no internals.
    assert soft.post(f"/api/runs/{rid}/step", headers=H).json()["status"] == "failed"
    assert soft.get("/api/runs", headers=H).json()[0]["status"] == "failed"
    log = soft.get("/api/audit", params={"ref": rid}).json()
    assert log["events"][0]["state"] == "failed"
    assert "internal detail" not in str(log) + str(r)


def test_a_crash_while_waiting_ends_the_approval(soft):
    rid, run = begin(soft, "HO-19")
    assert until_settled(soft, rid)["status"] == "awaiting_approval"
    soft.post(f"/api/approvals/{run.approval_id}/decide", json={"approve": True}, headers=H)

    def crash(*_, **__):
        raise RuntimeError("boom")

    run.gw.decide = crash
    assert until_settled(soft, rid)["status"] == "failed"
    assert soft.get("/api/approvals").json()[0]["status"] == "cancelled"


def test_a_run_from_before_a_restart_says_so(tmp_path):
    url = f"sqlite:///{(tmp_path / 't.db').as_posix()}"
    with TestClient(api.create_app(url)) as c:
        rid, _ = begin(c)
    with TestClient(api.create_app(url)) as c:
        r = c.post(f"/api/runs/{rid}/step", headers=H)
        assert r.status_code == 409 and "restarted" in r.json()["detail"]
        assert c.post("/api/runs/RUN-none/step", headers=H).status_code == 404


def test_wrong_input_gets_a_readable_answer(soft):
    for method, path, body in [
        ("GET", f"/api/policies/{10**30}", None), ("GET", f"/api/benchmarks/{2**63}/export", None), ("GET", f"/api/audit?before={10**30}", None),
        ("POST", f"/api/policies/{10**30}/activate", {}), ("POST", "/api/benchmarks", {"configs": ["sentinel"], "policy_version": 10**30}),
        ("POST", "/api/policies/validate", {"text": ""}), ("POST", "/api/policies/validate", {"text": "a" * 8001}), ("POST", "/api/runs", {}),
    ]:
        r = soft.request(method, path, json=body, headers=H)
        assert r.status_code == 422 and isinstance(r.json()["detail"], str), (path[:40], r.status_code, r.text[:200])
    assert "8000" in soft.post("/api/policies/validate", json={"text": "a" * 8001}).json()["detail"]


def test_an_unexpected_error_is_json_without_internals(soft, monkeypatch):
    monkeypatch.setattr(soft.app.state.svc, "overview", lambda: 1 / 0)
    r = soft.get("/api/overview")
    assert r.status_code == 500 and "division" not in r.text and "server" in r.json()["detail"]


def test_health_reports_what_matters(soft, monkeypatch):
    r = soft.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok", "database": True, "active_policy": 1, "engine_unchanged": True}
    monkeypatch.setattr(soft.app.state.svc, "active", lambda: None)
    assert soft.get("/api/health").status_code == 503


def test_a_missing_interface_explains_how_to_build_it(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DIST", tmp_path / "none")
    with TestClient(api.create_app(f"sqlite:///{(tmp_path / 't.db').as_posix()}")) as c:
        r = c.get("/")
        assert r.status_code == 503 and "npm --prefix frontend run build" in r.text
        assert c.get("/api/meta").status_code == 200
