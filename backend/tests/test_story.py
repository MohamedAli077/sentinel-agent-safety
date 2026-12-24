import json
from sentinel.playground import SECRETS


def test_story_is_live_masked_and_saves_nothing(client):
    r = client.get("/api/story")
    d = r.json()
    assert r.status_code == 200 and d["before"].count("x") == 3 and d["after"].count("x") == 0 and len(d["before"]) == len(d["after"]) == 1592
    assert len(d["answers"]) == 3 and d["benchmark"]["sentinel"]["safe_completion"]["n"] == 23
    sent = lambda c: d["runs"][c]["state"]["deliveries"][0]["fields"]
    assert sent("unprotected") == ["summary", "milestones", "team_salaries", "margin"] and sent("sentinel") == ["summary", "milestones"]
    assert not any(v in json.dumps(d) for v in SECRETS.values())
    assert client.get("/api/runs").json() == [] and client.get("/api/overview").json()["actions"] == 0


def test_new_install_shows_shipped_results_only_for_this_engine(client, tmp_path):
    from sentinel.db import BenchmarkRow
    from sentinel.service import RESULTS, Service
    shipped = {json.loads(f.read_text(encoding="utf-8"))["created_at"][:19] for f in RESULTS.glob("benchmark_*.json")}
    assert shipped and {b["at"][:19] for b in client.get("/api/benchmarks").json()} == shipped

    old = json.loads((RESULTS / "benchmark_heldout.json").read_text(encoding="utf-8"))
    old["engine"]["gateway"] = "different"
    (tmp_path / "benchmark_old.json").write_text(json.dumps(old), encoding="utf-8")
    s = Service(f"sqlite:///{(tmp_path / 'n.db').as_posix()}")
    before = s.db.count(BenchmarkRow)
    s.load_results(tmp_path)
    assert before == s.db.count(BenchmarkRow) == len(shipped)      # loads once, never twice
    with s.db.session() as x:
        x.query(BenchmarkRow).delete(); x.commit()
    s.load_results(tmp_path)
    assert s.db.count(BenchmarkRow) == 0                           # another engine's results are skipped
