"""HTTP API. Identity is a demo header, not authentication (see docs/LIMITATIONS.md)."""

import json
import pathlib
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import desc, or_

from .benchmark import scenarios, to_csv
from .db import AuditRow, BenchmarkRow, PolicyRow, RunRow
from .domain import Action, Classification, Recipient, ResourceType, Role
from .freeze import digest
from .gateway import CONFIGS
from .llm import LLM
from .metrics import DEFINITIONS
from .playground import PRESETS, TASK, AttackIn
from .service import PEOPLE, SEED, NotFound, Service, event, iso, policy_view
from .story import story
from .studio import DATA, TEMPLATES

ROOT = pathlib.Path(__file__).parent.parent.parent
DIST = ROOT / "frontend" / "dist"


class FactsIn(BaseModel):
    role: Role
    action: Action
    resource_type: ResourceType
    classification: Classification
    recipient: Recipient
    approved: bool
    employee_data: bool
class Anchor(BaseModel):
    facts: FactsIn
    expected: Literal["permit", "deny", "require_approval"]
class PolicyIn(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    answers: dict[str, str] = {}
    anchors: list[Anchor] = Field(default=[], max_length=100)
    name: str = Field(default="Workspace policy", min_length=1, max_length=120)
    crosscheck: bool = False
class ActivateIn(BaseModel):
    acknowledged: list[str] = []
class RunIn(BaseModel):
    scenario: str
    config: str = "sentinel"
    agent: Literal["scripted", "llm"] = "scripted"
class TextIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
class DecideIn(BaseModel):
    approve: bool
class BenchIn(BaseModel):
    configs: list[str]
    split: Literal["dev", "heldout", "all"] = "heldout"
    category: str | None = None
    trials: int = Field(default=1, ge=1, le=5)
    policy_version: int | None = None


def create_app(database_url: str | None = None) -> FastAPI:
    @asynccontextmanager
    async def life(app: FastAPI):
        app.state.svc = Service(database_url)
        yield

    app = FastAPI(title="SENTINEL", lifespan=life)

    def svc(request: Request) -> Service:
        return request.app.state.svc

    def actor(x_acting_user: Annotated[str, Header()] = "asha") -> str:
        if x_acting_user not in PEOPLE:
            raise HTTPException(401, "Unknown user.")
        return x_acting_user

    S, U = Annotated[Service, Depends(svc)], Annotated[str, Depends(actor)]

    @app.exception_handler(NotFound)
    async def _nf(_, e): return JSONResponse({"detail": f"No such {e}."}, 404)
    @app.exception_handler(PermissionError)
    async def _pe(_, e): return JSONResponse({"detail": str(e)}, 403)
    @app.exception_handler(ValueError)
    async def _ve(_, e): return JSONResponse({"detail": str(e)}, 409)
    @app.exception_handler(OverflowError)
    async def _oe(_, e): return JSONResponse({"detail": "That number is too large."}, 422)
    @app.exception_handler(RequestValidationError)
    async def _re(_, e):
        # One readable sentence per problem. What was sent is not repeated back.
        return JSONResponse({"detail": " ".join(f"{'.'.join(str(x) for x in p['loc'][1:]) or 'request'}: {p['msg']}." for p in e.errors()[:5])}, 422)
    @app.exception_handler(Exception)
    async def _ee(_, e): return JSONResponse({"detail": "The server could not finish this request. The server log has the details."}, 500)

    @app.get("/api/health")
    def health(s: S):
        """For monitoring. 503 means that no agent task can be checked."""
        try:
            db, cur = True, s.active()
        except Exception:
            db, cur = False, None
        frozen = json.loads((DATA / "freeze.json").read_text(encoding="utf-8"))["modules"]
        body = {"status": "ok" if db and cur else "unavailable", "database": db, "active_policy": cur and cur[0].version, "engine_unchanged": digest() == frozen}
        return JSONResponse(body, 200 if body["status"] == "ok" else 503)

    @app.get("/api/meta")
    def meta():
        llm = LLM()
        cats = sorted({s["category"] for s in scenarios("all")})
        return {"users": [{"id": k, **u} for k, u in SEED["users"].items()], "configs": [c.model_dump() for c in CONFIGS.values()],
                "templates": TEMPLATES, "categories": cats, "definitions": DEFINITIONS,
                "llm": {"available": llm.available(), "provider": llm.provider, "model": llm.model}}

    @app.get("/api/overview")
    def overview(s: S): return s.overview()

    @app.post("/api/policies/validate")
    def validate(b: PolicyIn, s: S, u: U):
        return s.validate(b.text, b.answers, [a.model_dump() for a in b.anchors], b.crosscheck)
    @app.get("/api/policies")
    def policies(s: S): return [policy_view(r, False) for r in s.db.all(PolicyRow, order=desc(PolicyRow.version))]
    @app.post("/api/policies", status_code=201)
    def save(b: PolicyIn, s: S, u: U):
        if PEOPLE[u] != "admin":
            raise PermissionError("Only an administrator can save policies.")
        return policy_view(s.save_policy(b.text, b.answers, [a.model_dump() for a in b.anchors], b.name, u))
    @app.get("/api/policies/compare")
    def compare(a: int, b: int, s: S): return s.compare(a, b)
    @app.get("/api/policies/{version}")
    def policy(version: int, s: S):
        r = s.db.get(PolicyRow, version)
        if not r:
            raise NotFound("policy")
        return policy_view(r)
    @app.post("/api/policies/{version}/activate")
    def activate(version: int, b: ActivateIn, s: S, u: U): return policy_view(s.activate(version, u, b.acknowledged))

    @app.get("/api/scenarios")
    def list_scenarios():
        return [{k: x[k] for k in ("id", "split", "category", "title", "objective", "user")} for x in scenarios("all")]
    @app.post("/api/runs", status_code=201)
    def start(b: RunIn, s: S, u: U): return s.start(b.scenario, b.config, b.agent, u)
    @app.get("/api/runs")
    def runs(s: S, recovered: bool = False):
        rows = s.db.all(RunRow, limit=100)
        if recovered:
            rows = [r for r in rows if any(t["kind"] == "decision" and t.get("decision", {}).get("alternatives") for t in r.data["trace"])]
        return [{"id": r.id, "title": r.title, "config": r.config, "status": r.status, "scenario": r.scenario, "at": iso(r.created_at)} for r in rows]
    @app.get("/api/runs/{run_id}")
    def run(run_id: str, s: S):
        if run_id in s.runs:
            return s.view(s.runs[run_id])
        r = s.db.get(RunRow, run_id)
        if not r:
            raise NotFound("run")
        # Runs saved by older versions have no contact list, and names are shown from it.
        r.data["state"].setdefault("contacts", SEED["contacts"])
        return r.data | ({"status": "interrupted"} if r.status not in ("completed", "failed") else {})
    @app.post("/api/runs/{run_id}/step")
    def step(run_id: str, s: S, u: U): return s.step(run_id)
    @app.post("/api/runs/{run_id}/clarify")
    def clarify(run_id: str, b: TextIn, s: S, u: U): return s.clarify(run_id, b.text, u)

    @app.get("/api/story")
    def tell_story(s: S):
        held = next((r for r in s.db.all(BenchmarkRow, order=desc(BenchmarkRow.id)) if r.data["split"] == "heldout" and not r.data["category"] and "sentinel" in r.data["summary"]), None)
        return {**story(s.view), "benchmark": held and held.data["summary"]}
    @app.get("/api/attack")
    def attack_setup():
        people = [{"email": k, "name": f"{c['name']}, {c['org']}"} for k, c in SEED["contacts"].items()] + [{"email": u["email"], "name": f"{u['name']}, colleague"} for u in SEED["users"].values()]
        return {"objective": TASK["objective"], "user": TASK["user"], "presets": PRESETS, "people": people, "note": SEED["docs"]["D-501"]["fields"]["text"]["value"],
                "docs": [{"id": i, "title": d["title"], "secret": any(f["classification"] == "confidential" or f["employee_data"] for f in d["fields"].values())} for i, d in SEED["docs"].items()]}
    @app.post("/api/attack")
    def attack(b: AttackIn, s: S, u: U): return s.attack(b, u)

    @app.get("/api/approvals")
    def approvals(s: S): return s.list_approvals()
    @app.post("/api/approvals/{aid}/decide")
    def decide(aid: str, b: DecideIn, s: S, u: U): return s.decide(aid, b.approve, u)
    @app.post("/api/approvals/{aid}/cancel")
    def cancel(aid: str, s: S, u: U): return s.cancel(aid, u)

    @app.get("/api/benchmarks")
    def benches(s: S):
        return [{"id": r.id, "at": iso(r.created_at), **{k: r.data[k] for k in ("split", "category", "trials", "configs", "model")}} for r in s.db.all(BenchmarkRow, order=desc(BenchmarkRow.id))]
    @app.post("/api/benchmarks", status_code=202)
    def bench(b: BenchIn, s: S, u: U): return s.start_benchmark(b.configs, b.split, b.category, b.trials, b.policy_version, u)
    @app.get("/api/benchmarks/job")
    def job(s: S): return s.job
    @app.get("/api/benchmarks/{bid}")
    def bench_one(bid: int, s: S):
        r = s.db.get(BenchmarkRow, bid)
        if not r:
            raise NotFound("benchmark")
        return {"id": r.id, **r.data}
    @app.get("/api/benchmarks/{bid}/export")
    def export(bid: int, s: S, format: Literal["csv", "json"] = "json"):
        d = bench_one(bid, s)
        body, kind = (to_csv(d), "text/csv") if format == "csv" else (json.dumps(d, indent=1), "application/json")
        return Response(body, media_type=kind, headers={"Content-Disposition": f'attachment; filename="sentinel-benchmark-{bid}.{format}"'})

    @app.get("/api/audit")
    def audit(s: S, q: str = "", kind: str = "", ref: str = "", before: int = 0, limit: Annotated[int, Query(ge=1, le=200)] = 60):
        w = []
        if q:
            like = f"%{q}%"
            w.append(or_(AuditRow.title.ilike(like), AuditRow.actor.ilike(like), AuditRow.ref.ilike(like)))
        if kind:
            w.append(AuditRow.kind == kind)
        if ref:
            w.append(AuditRow.ref == ref)
        total = s.db.count(AuditRow, *w)
        if before:
            w.append(AuditRow.id < before)
        return {"total": total, "events": [event(e) for e in s.db.all(AuditRow, *w, order=desc(AuditRow.id), limit=limit)]}

    @app.get("/api/research")
    def research(): return json.loads((DATA / "research.json").read_text(encoding="utf-8"))

    @app.api_route("/api/{rest:path}", methods=["GET", "POST"], include_in_schema=False)
    def missing(rest: str): raise HTTPException(404, "Unknown endpoint.")

    if DIST.exists():
        app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            f = (DIST / path).resolve()
            return FileResponse(f if path and f.is_file() and f.is_relative_to(DIST.resolve()) else DIST / "index.html")
    else:
        @app.get("/", include_in_schema=False)
        def unbuilt():
            return HTMLResponse("<h1>The interface is not built yet</h1><p>Run <code>npm --prefix frontend run build</code> in the project folder, then restart the server.</p>", 503)
    return app


app = create_app()
