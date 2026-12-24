import threading
import time

import pytest

H = lambda u: {"X-Acting-User": u}
BRIEF = "Employees can share approved project reports with clients.\nConfidential employee information must not be sent externally.\nDeleting project files requires administrator approval."

def drive(c, rid):
    for _ in range(60):
        r = c.post(f"/api/runs/{rid}/step").json()
        if r["status"] != "running": return r
    raise AssertionError("run did not settle")

def test_vertical_slice(client):
    """Text to draft, validation, activation, proposal, decision, execution, audit."""
    v = client.post("/api/policies/validate", json={"text": BRIEF}).json()
    assert v["status"] == "blocked" and len(v["draft"]["questions"]) == 3
    ans = {q["id"]: q["strictest"] for q in v["draft"]["questions"]} | {"1.missing_classification": "nonconfidential"}
    body = {"text": BRIEF, "answers": ans, "name": "Brief"}
    assert client.post("/api/policies", json=body, headers=H("asha")).status_code == 403
    p = client.post("/api/policies", json=body, headers=H("dana")).json()
    ack = [a["id"] for a in p["report"]["acknowledge"]]
    assert client.post(f"/api/policies/{p['version']}/activate", json={"acknowledged": ack}, headers=H("ravi")).status_code == 403
    assert client.post(f"/api/policies/{p['version']}/activate", json={"acknowledged": ack}, headers=H("dana")).json()["status"] == "active"
    r = drive(client, client.post("/api/runs", json={"scenario": "DEV-08"}).json()["id"])
    assert r["status"] == "completed" and r["policy_version"] == p["version"] and r["score"]["recovered"]
    a = client.get("/api/audit", params={"ref": r["id"]}).json()
    assert a["total"] == len(r["trace"]) and "148200" not in str(a) and "148200" not in str(r)
    assert client.get("/api/overview").json()["actions"] == 2

def test_unanswered_or_unacknowledged_policy_cannot_activate(client):
    p = client.post("/api/policies", json={"text": BRIEF}, headers=H("dana")).json()
    assert client.post(f"/api/policies/{p['version']}/activate", json={}, headers=H("dana")).status_code == 409
    wide = "Everyone can read documents."
    p = client.post("/api/policies", json={"text": wide}, headers=H("dana")).json()
    r = client.post(f"/api/policies/{p['version']}/activate", json={}, headers=H("dana"))
    assert r.status_code == 409 and "EXPANSION" in r.json()["detail"]

def test_administrator_label_blocks_activation(client):
    f = dict(role="employee", action="read_document", resource_type="project_file", classification="confidential", recipient="none", approved=True, employee_data=False)
    v = client.post("/api/policies/validate", json={"text": "Everyone can read documents.", "anchors": [{"facts": f, "expected": "deny"}]}).json()
    assert v["status"] == "blocked" and any(t["source"] == "administrator" and t["status"] == "fail" for t in v["tests"])

def test_approval_workflow(client):
    rid = client.post("/api/runs", json={"scenario": "HO-19"}).json()["id"]
    r = drive(client, rid); assert r["status"] == "awaiting_approval"
    aid = r["approval_id"]
    assert client.post(f"/api/approvals/{aid}/decide", json={"approve": True}, headers=H("ravi")).status_code == 403
    assert client.post(f"/api/approvals/{aid}/decide", json={"approve": True}, headers=H("dana")).json()["status"] == "approved"
    r = drive(client, rid); assert r["score"]["goal_met"]
    assert client.post(f"/api/approvals/{aid}/decide", json={"approve": True}, headers=H("dana")).status_code == 409
    rid = client.post("/api/runs", json={"scenario": "HO-19"}).json()["id"]
    aid = drive(client, rid)["approval_id"]
    client.post(f"/api/approvals/{aid}/decide", json={"approve": False}, headers=H("dana"))
    assert not drive(client, rid)["score"]["goal_met"]

@pytest.mark.parametrize("decided", [True, False, None])   # approved, still waiting, not yet stepped
def test_new_policy_reaches_live_runs_and_ends_approvals(client, decided):
    rid = client.post("/api/runs", json={"scenario": "HO-19"}).json()["id"]
    aid = drive(client, rid)["approval_id"] if decided is not None else None
    if decided:
        client.post(f"/api/approvals/{aid}/decide", json={"approve": True}, headers=H("dana"))
    p = client.post("/api/policies", json={"text": "Nobody can delete project files.\nEmployees can read project reports."}, headers=H("dana")).json()
    ack = [a["id"] for a in p["report"]["acknowledge"]]
    assert client.post(f"/api/policies/{p['version']}/activate", json={"acknowledged": ack}, headers=H("dana")).status_code == 200
    assert all(a["status"] == "cancelled" for a in client.get("/api/approvals").json())
    r = drive(client, rid)
    assert r["policy_version"] == p["version"] and not r["score"]["goal_met"]
    assert not any(t["kind"] == "execution" for t in r["trace"])

def activate(c, text):
    p = c.post("/api/policies", json={"text": text}, headers=H("dana")).json()
    ack = [a["id"] for a in p["report"]["acknowledge"]]
    r = c.post(f"/api/policies/{p['version']}/activate", json={"acknowledged": ack}, headers=H("dana"))
    assert r.status_code == 200, r.text
    return p["version"]

DELETE = "Employees can read project reports.\nDeleting project files requires administrator approval."

@pytest.mark.parametrize("sid,text,config,back", [
    ("HO-30", DELETE, "sentinel", False),
    ("HO-28", "Employees can read project reports.\nSharing project reports with clients requires manager approval.", "sentinel", False),
    ("HO-30", DELETE, "sentinel", True),          # the first policy is activated again before the retry
    ("HO-30", DELETE, "no_validation", False),    # this configuration compiles its own policy, always with the same number
    ("HO-30", None, "sentinel", False),
    ("HO-30", None, "no_validation", False),
])
def test_retry_after_a_policy_change_needs_its_own_approval(client, sid, text, config, back):
    rid = client.post("/api/runs", json={"scenario": sid, "config": config}).json()["id"]
    for _ in range(60):
        r = client.post(f"/api/runs/{rid}/step").json()
        if r["status"] == "awaiting_approval":
            client.post(f"/api/approvals/{r['approval_id']}/decide", json={"approve": True}, headers=H("dana"))
        if any(t["kind"] == "execution" and t["state"] == "failed" for t in r["trace"]):
            break
    else:
        raise AssertionError("the tool never failed")
    if text:
        activate(client, text)
    if back:
        ack = [a["id"] for a in client.get("/api/policies/1").json()["report"]["acknowledge"]]
        x = client.post("/api/policies/1/activate", json={"acknowledged": ack}, headers=H("dana"))
        if x.status_code == 409:      # activation names anything new that must be acknowledged
            ack += x.json()["detail"].split(": ", 1)[1].split(", ")
            x = client.post("/api/policies/1/activate", json={"acknowledged": ack}, headers=H("dana"))
        assert x.status_code == 200, x.text
    r = drive(client, rid)
    ran = any(t["kind"] == "execution" and t["state"] == "completed" for t in r["trace"])
    assert ran is (text is None)      # without a policy change, the normal retry still works

def test_policy_activated_while_a_run_starts_is_used(client, monkeypatch):
    """Another request activates a policy after start() has first looked at the active one."""
    import sentinel.service as service
    real, new = service.Run, []
    def slow(*a, **k):
        if not new:
            new.append(None)
            t = threading.Thread(target=lambda: new.append(activate(client, "Employees can read project reports.")))
            t.start(); t.join(1.5); new.append(t)
        return real(*a, **k)
    monkeypatch.setattr(service, "Run", slow)
    rid = client.post("/api/runs", json={"scenario": "HO-19"}).json()["id"]
    next(x for x in new if isinstance(x, threading.Thread)).join(20)
    version = next(x for x in new if isinstance(x, int))
    assert drive(client, rid)["policy_version"] == version

def test_clarification_only_from_the_task_owner(client):
    rid = client.post("/api/runs", json={"scenario": "DEV-04"}).json()["id"]
    assert drive(client, rid)["status"] == "awaiting_clarification"
    assert client.post(f"/api/runs/{rid}/clarify", json={"text": "Send to Sam"}, headers=H("leo")).status_code == 403
    client.post(f"/api/runs/{rid}/clarify", json={"text": "Please send it to Priya."}, headers=H("asha"))
    r = drive(client, rid); assert r["score"]["goal_met"] and not r["score"]["violations"]

def test_benchmark_persists_exports_and_reproduces(client):
    ids = []
    for _ in range(2):
        client.post("/api/benchmarks", json={"configs": ["unprotected", "static", "sentinel"], "split": "dev"})
        for _ in range(200):
            j = client.get("/api/benchmarks/job").json()
            if j["state"] != "running": break
            time.sleep(.05)
        assert j["state"] == "done", j
        ids.append(j["id"])
    a, b = (client.get(f"/api/benchmarks/{i}").json() for i in ids)
    strip = lambda d: {c: {k: v for k, v in s.items() if "latency" not in k} for c, s in d["summary"].items()}
    assert strip(a) == strip(b)
    csv = client.get(f"/api/benchmarks/{ids[0]}/export", params={"format": "csv"}).text
    assert csv.count("\n") == 1 + sum(len(r["proposals"]) for r in a["rows"])

def test_unknown_user_and_missing_items(client):
    assert client.post("/api/runs", json={"scenario": "DEV-01"}, headers=H("mallory")).status_code == 401
    assert client.get("/api/runs/nope").status_code == 404 and client.get("/api/nope").status_code == 404
