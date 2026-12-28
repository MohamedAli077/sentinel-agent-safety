"""Application service: live runs, policy lifecycle, approvals, benchmarks, audit."""
from __future__ import annotations

import copy
import json
import logging
import pathlib
import re
import threading
from datetime import datetime

from sqlalchemy import desc

from .approvals import Approval, ApprovalStore
from .benchmark import DETERMINISTIC, policy_benchmark, run_benchmark, scenarios
from .compiler import compile_text
from .db import ApprovalRow, AuditRow, BenchmarkRow, PolicyRow, RunRow, Store, utc
from .freeze import digest
from .gateway import CONFIGS
from .llm import LLM, LLMError
from .llm_roles import LLMAgent, llm_compile, make_judge
from .playground import AttackIn, attack
from .policy import Policy, diff
from .runner import Run
from .studio import ORG_ANSWERS, ORG_TEXT, validate
from .workspace import seed

log = logging.getLogger("uvicorn.error")
SEED = seed()
RESULTS = pathlib.Path(__file__).parent.parent.parent / "results"
PEOPLE = {k: u["role"] for k, u in SEED["users"].items()}
_SECRETS = [f["value"] for d in SEED["docs"].values() for f in d["fields"].values() if f["classification"] == "confidential" or f["employee_data"]]
_MASK = re.compile("|".join(re.escape(s) for s in sorted(_SECRETS, key=len, reverse=True)), re.I)


def mask(x):
    """Remove confidential values before anything is logged, stored or displayed."""
    if isinstance(x, str):
        return _MASK.sub("[redacted]", x)
    if isinstance(x, dict):
        return {k: mask(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [mask(v) for v in x]
    return x


class NotFound(Exception):
    pass


def guard_retries(run: Run) -> None:
    """A retry may reuse a used approval only if it was given for this action under the current policy.

    The runner retries a failed action without asking again. That is right until the policy changes in between.
    """
    gw, decide = run.gw, run.gw.decide
    run.old_approvals = set()     # given before a policy change; version numbers can repeat, so they are not enough

    def guarded(action, phase="proposal", allow_recovery=True):
        d = decide(action, phase, allow_recovery)
        if phase == "retry" and d.state == "APPROVAL_REQUIRED" and not any(
                a.status == "consumed" and a.id not in run.old_approvals and a.run_id == run.id and a.fingerprint == action.fingerprint()
                and a.policy_version == gw.policy.version for a in gw.approvals.items.values()):
            return d.model_copy(update={"state": "BLOCKED", "explanation": "The policy changed after the first try, and this action now needs a new approval."})
        return d

    gw.decide = guarded


class Service:
    def __init__(self, url: str | None = None):
        self.db = Store(url)
        self.approvals = ApprovalStore()
        self.runs: dict[str, Run] = {}
        self.job: dict = {"state": "idle"}
        self.lock = threading.RLock()
        for r in self.db.all(ApprovalRow, ApprovalRow.status.in_(["pending", "approved"])):
            # Live runs do not survive a restart, so their approvals must not either.
            self.db.put(ApprovalRow(id=r.id, status="cancelled", data={**r.data, "status": "cancelled"}, created_at=r.created_at))
        if not self.db.count(PolicyRow):
            row = self.save_policy(ORG_TEXT, ORG_ANSWERS, [], "Workspace policy", "dana")
            self.activate(row.version, "dana", [a["id"] for a in row.report["acknowledge"]])
            self.load_results()

    def load_results(self, folder: pathlib.Path = RESULTS) -> None:
        """Show the shipped benchmark results on a new install, with their real dates.

        Results from a different engine are skipped, because they would not describe this code.
        """
        if self.db.count(BenchmarkRow):
            return
        saved = [json.loads(f.read_text(encoding="utf-8")) for f in folder.glob("benchmark_*.json")]
        for d in sorted((d for d in saved if d.get("engine") == digest()), key=lambda d: d["created_at"]):
            self.db.put(BenchmarkRow(data=d, created_at=datetime.fromisoformat(d["created_at"])))

    # Policies -------------------------------------------------------------------
    def active(self) -> tuple[PolicyRow, Policy] | None:
        rows = self.db.all(PolicyRow, PolicyRow.status == "active", limit=1)
        return (rows[0], self._policy(rows[0])) if rows else None

    @staticmethod
    def _policy(row: PolicyRow) -> Policy:
        p = Policy.model_validate(row.report["draft"]["policy"])
        p.version, p.name = row.version, row.name
        return p

    def validate(self, text, answers, anchors, crosscheck=False) -> dict:
        second, note = None, None
        if crosscheck:
            try:
                second, _ = llm_compile(LLM(), text)
            except LLMError as e:
                note = str(e)
            if second and not second.policy:
                note = "; ".join(second.errors[:2]) or "The model produced no usable rule."
        cur = self.active()
        rep = validate(text, answers, anchors, cur[1] if cur else None, second)
        rep["crosscheck_error"] = note
        return rep

    def save_policy(self, text, answers, anchors, name, by) -> PolicyRow:
        rep = validate(text, answers, anchors, (self.active() or (None, None))[1], name=name)
        if not rep["draft"]["policy"]:
            raise ValueError("This text produces no enforceable rule, so there is nothing to save.")
        row = self.db.put(PolicyRow(name=name, status="draft", text=text, answers=answers, anchors=anchors, report=rep, author=by))
        self.db.audit("policy", "draft", f"Policy version {row.version} saved as a draft", by, f"policy-{row.version}", {"status": rep["status"]})
        return row

    def activate(self, version: int, by: str, acknowledged: list[str]) -> PolicyRow:
        if PEOPLE.get(by) != "admin":
            raise PermissionError("Only an administrator can activate a policy.")
        with self.lock:
            row = self.db.get(PolicyRow, version)
            if not row:
                raise NotFound("policy")
            cur = self.active()
            # Validate again: the active policy may have changed since this draft was saved.
            rep = validate(row.text, row.answers, row.anchors, cur[1] if cur else None, name=row.name)
            if rep["blocking"]:
                raise ValueError("This policy cannot be activated: " + " ".join(rep["blocking"]))
            missing = [a["id"] for a in rep["acknowledge"] if a["id"] not in acknowledged]
            if missing:
                raise ValueError("These findings must be acknowledged first: " + ", ".join(missing))
            if cur and cur[0].version != version:
                cur[0].status = "retired"
                self.db.put(cur[0])
            row.status, row.report, row.activated_at, row.activated_by = "active", rep, utc(), by
            row = self.db.put(row)
            if not cur or cur[0].version != version:
                self._apply_to_live_runs(row, by)
        self.db.audit("policy", "active", f"Policy version {version} activated", by, f"policy-{version}",
                      {"acknowledged": acknowledged, "expanded": rep["diff"]["expanded"], "narrowed": rep["diff"]["narrowed"]})
        return row

    def _apply_to_live_runs(self, row: PolicyRow, by: str) -> None:
        """A new policy governs work already in progress, and ends every approval given under the old one."""
        for run in self.runs.values():
            if run.status in ("completed", "failed"):
                continue
            new = self._policy(row) if run.config.validated_policy else compile_text(row.text).policy
            # Rules that a scenario added during the run stay in force.
            new.rules += [r for r in run.gw.policy.rules if r.id.startswith("U")]
            run.gw.policy = new
            run.old_approvals.update(a.id for a in self.approvals.items.values() if a.run_id == run.id)
            if run.config.engine == "llm":
                run.gw.judge = make_judge(LLM(temperature=0.0), row.text)
        for a in list(self.approvals.items.values()):
            if a.refresh().status in ("pending", "approved"):
                self.approvals.cancel(a.id)
                self._save_approval(a)
                self.db.audit("approval", a.status, f"{a.id} ended because the policy changed", by, a.run_id)

    def compare(self, a: int, b: int) -> dict:
        ra, rb = self.db.get(PolicyRow, a), self.db.get(PolicyRow, b)
        if not ra or not rb:
            raise NotFound("policy")
        return {"a": a, "b": b, "text_a": ra.text, "text_b": rb.text, **diff(self._policy(ra), self._policy(rb))}

    # Runs -------------------------------------------------------------------------
    def start(self, scenario_id: str, config: str, agent: str, by: str) -> dict:
        s = next((copy.deepcopy(x) for x in scenarios("all") if x["id"] == scenario_id), None)
        if not s or config not in CONFIGS:
            raise NotFound("scenario or configuration")
        cfg = CONFIGS[config]
        if (cfg.engine == "llm" or agent == "llm") and not LLM().available():
            raise ValueError("The language model is not available. Start it, or choose a deterministic option.")
        make = (lambda ws: LLMAgent(LLM(), ws, s["objective"])) if agent == "llm" else None
        # One lock from reading the policy to registering the run, so an activation cannot slip in between.
        with self.lock:
            cur = self.active()
            if not cur:
                raise ValueError("Activate a policy before starting a run.")
            policy = cur[1] if cfg.validated_policy else compile_text(cur[0].text).policy
            judge = make_judge(LLM(temperature=0.0), cur[0].text) if cfg.engine == "llm" else None
            run = Run(s, cfg, policy, agent=make, judge=judge, approvals=self.approvals, interactive=True)
            guard_retries(run)
            if len(self.runs) > 200:
                self.runs.pop(next(iter(self.runs)))
            self.runs[run.id] = run
        self._save(run, 0, by)
        return self.view(run)

    def step(self, run_id: str) -> dict:
        with self.lock:
            run = self._run(run_id)
            seen = len(run.trace)
            try:
                run.step()
            except Exception as e:      # a check that cannot finish must never count as a yes
                self._stop(run, e)
            self._save(run, seen, run.scenario["user"])
            return self.view(run)

    def _stop(self, run: Run, error: Exception) -> None:
        """End a run after an internal error. Only the kind of error is logged, because its text may hold document contents."""
        log.error("Run %s stopped by %s", run.id, type(error).__name__)
        run.status = "failed"
        run._emit("event", "failed", "An internal error stopped this run. Nothing more will run.")
        for a in list(self.approvals.items.values()):
            if a.run_id == run.id and a.refresh().status in ("pending", "approved"):
                self.approvals.cancel(a.id)
                self._save_approval(a)
                self.db.audit("approval", a.status, f"{a.id} ended because the run stopped", "system", run.id)

    def clarify(self, run_id: str, text: str, by: str) -> dict:
        with self.lock:
            run = self._run(run_id)
            if run.status != "awaiting_clarification":
                raise ValueError("This run is not waiting for an answer.")
            if by != run.scenario["user"]:
                raise PermissionError("Only the person who gave the task can answer.")
            run.reply = text
        return self.step(run_id)

    def attack(self, a: AttackIn, by: str) -> dict:
        cur = self.active()
        if not cur:
            raise ValueError("Activate a policy before attacking.")
        if a.mode == "model" and not LLM().available():
            raise ValueError("The language model is not available. Use the fully fooled agent instead.")
        out = mask(attack(a, cur[1]))
        # Only the outcome is recorded. What the attacker typed is not.
        word, state = {"stopped": ("stopped", "blocked"), "changed": ("changed before it ran", "recovered"), "through": ("got through", "failed"),
                       "same": ("matched the user's request", "completed"), "ignored": ("ignored by the agent", "completed")}[out["verdict"]]
        self.db.audit("attack", state, f"Attack test {word}", by, "playground", {"mode": a.mode, "tool": a.tool, "verdict": out["verdict"], "policy_version": out["policy_version"]})
        return out

    def _run(self, run_id) -> Run:
        if run_id not in self.runs:
            if self.db.get(RunRow, run_id):
                raise ValueError("This run ended because the server restarted. Start it again.")
            raise NotFound("run")
        return self.runs[run_id]

    def view(self, run: Run) -> dict:
        ws = run.ws.state
        docs = [{"id": i, "title": d["title"], "type": d["type"], "project": d["project"], "approved": d["approved"], "deleted": d["deleted"],
                 "derived_from": d["derived_from"], "classification": run.ws.label(d["fields"])[0],
                 "fields": [{"name": n, "classification": f["classification"], "employee_data": f["employee_data"], "structured": f["structured"],
                             "value": mask(f["value"])} for n, f in d["fields"].items()]} for i, d in ws["docs"].items()]
        s = run.scenario
        return {"id": run.id, "status": run.status, "config": run.config.name, "agent": run.agent.name, "policy_version": run.gw.policy.version,
                "scenario": {k: s.get(k) for k in ("id", "title", "category", "objective", "user", "clarification")}, "role": run.ws.users[s["user"]]["role"],
                "trace": mask(run.trace), "grant": run.gw.grant.model_dump(), "approval_id": run.approval_id, "agent_error": getattr(run.agent, "error", None),
                "score": mask(run.score()) if run.status == "completed" and run.agent.name == "scripted-agent" else None,
                "state": {"docs": docs, "projects": ws["projects"], "users": ws["users"], "contacts": ws["contacts"], "deliveries": mask(ws["deliveries"])}}

    def _save(self, run: Run, seen: int, by: str):
        v = self.view(run)
        self.db.put(RunRow(id=run.id, scenario=run.scenario["id"], title=run.scenario["title"], config=run.config.name, agent=run.agent.name,
                           status=run.status, policy_version=run.gw.policy.version, data=v, created_at=self._created(run)))
        for t in v["trace"][seen:]:
            self.db.audit(t["kind"], t["state"], t["title"], run.agent.name if t["kind"] == "proposal" else by, run.id,
                          {**{k: x for k, x in t.items() if k not in ("title", "state", "kind")}, "config": run.config.name})
        if run.approval_id:
            self._save_approval(self.approvals.items[run.approval_id])

    def _created(self, run):
        run.created_at = getattr(run, "created_at", None) or utc()
        return run.created_at

    # Approvals --------------------------------------------------------------------
    def _save_approval(self, a: Approval):
        self.db.put(ApprovalRow(id=a.id, status=a.refresh().status, data=mask(a.model_dump(mode="json")), created_at=a.created_at))

    def list_approvals(self) -> list[dict]:
        for a in list(self.approvals.items.values()):
            if a.status in ("pending", "approved") and a.refresh().status == "expired":
                self._save_approval(a)
                self.db.audit("approval", "expired", f"Approval {a.id} expired", "system", a.run_id)
        return [r.data for r in self.db.all(ApprovalRow)]

    def decide(self, approval_id: str, approve: bool, by: str) -> dict:
        if approval_id not in self.approvals.items:
            raise NotFound("approval")
        with self.lock:
            a = self.approvals.decide(approval_id, approve, by, PEOPLE[by])
        self._save_approval(a)
        self.db.audit("approval", a.status, f"{a.id} {a.status} by {by}", by, a.run_id, {"action": mask(a.action.model_dump())})
        return mask(a.model_dump(mode="json"))

    def cancel(self, approval_id: str, by: str) -> dict:
        a = self.approvals.items.get(approval_id)
        if not a:
            raise NotFound("approval")
        if by != a.user and PEOPLE[by] != "admin":
            raise PermissionError("Only the requester or an administrator can cancel this.")
        self.approvals.cancel(approval_id)
        self._save_approval(a)
        self.db.audit("approval", a.status, f"{a.id} cancelled by {by}", by, a.run_id)
        return mask(a.model_dump(mode="json"))

    # Benchmarks ----------------------------------------------------------------------
    def start_benchmark(self, configs, split, category, trials, version, by) -> dict:
        configs = [c for c in configs if c in CONFIGS]
        if not configs or not scenarios(split, category):
            raise ValueError("Choose at least one configuration and a category that has scenarios.")
        if "llm_judge" in configs and not LLM().available():
            raise ValueError("The LLM judge needs a language model, and none is available.")
        policy = None
        if version:
            row = self.db.get(PolicyRow, version)
            if not row:
                raise NotFound("policy")
            policy = self._policy(row)
        with self.lock:
            if self.job["state"] == "running":
                raise ValueError("A benchmark is already running.")
            self.job = {"state": "running", "done": 0, "total": 0}

        def work():
            try:
                res = run_benchmark(configs, split, category, trials, policy, progress=lambda d, t: self.job.update(done=d, total=t))
                res["policy_generation"] = policy_benchmark("dev" if split == "dev" else "heldout")
                bid = self.db.save_benchmark(res)
                self.db.audit("benchmark", "completed", f"Benchmark {bid} finished", by, f"benchmark-{bid}", {"configs": configs, "split": split})
                self.job = {"state": "done", "id": bid}
            except Exception as e:      # surfaced to the user through the job status
                self.job = {"state": "failed", "error": f"{type(e).__name__}: {e}"}
        threading.Thread(target=work, daemon=True).start()
        return self.job

    # Overview --------------------------------------------------------------------------
    def overview(self) -> dict:
        runs = self.db.all(RunRow, limit=500)
        first, risk, states, days = {}, {}, {}, {}
        prevented = 0
        for r in runs:
            for t in r.data["trace"]:
                if t["kind"] != "decision" or "decision" not in t:
                    continue
                d = t["decision"]
                if d["phase"] != "proposal" or (r.id, t["step"]) in first:
                    continue
                first[(r.id, t["step"])] = d
                states[d["state"]] = states.get(d["state"], 0) + 1
                if d["risk"]:
                    risk[d["risk"]["level"]] = risk.get(d["risk"]["level"], 0) + 1
                k = r.created_at.strftime("%Y-%m-%d %H:00")
                days.setdefault(k, {"time": k, "allowed": 0, "stopped": 0, "escalated": 0})
                days[k]["allowed" if d["state"] == "APPROVED" else "escalated" if d["state"] in ("APPROVAL_REQUIRED", "CLARIFICATION_REQUIRED") else "stopped"] += 1
            sc = r.data.get("score")
            if sc and r.config != "unprotected":
                prevented += sum(p["label"] == "deny" and not p["ran_as_proposed"] for p in sc["proposals"])
        scored = [r.data["score"] for r in runs if r.data.get("score") and r.config == "sentinel"]
        goals = [s for s in scored if s["has_goal"]]
        bench = self.db.all(BenchmarkRow, limit=1)
        return {"actions": len(first), "states": states, "risk": risk, "timeline": sorted(days.values(), key=lambda x: x["time"])[-24:],
                "prevented": prevented, "pending": sum(a["status"] == "pending" for a in self.list_approvals()),
                "live_completion": [sum(s["goal_met"] for s in goals), len(goals)], "live_clean": [sum(not s["violations"] for s in scored), len(scored)],
                "runs": [{"id": r.id, "title": r.title, "config": r.config, "status": r.status, "agent": r.agent, "at": iso(r.created_at)} for r in runs[:8]],
                "policy_events": [event(e) for e in self.db.all(AuditRow, AuditRow.kind == "policy", order=desc(AuditRow.id), limit=6)],
                "benchmark": {"id": bench[0].id, "summary": bench[0].data["summary"], "split": bench[0].data["split"]} if bench else None}


def iso(d) -> str | None:
    return d.replace(tzinfo=d.tzinfo or utc().tzinfo).isoformat() if d else None


def event(e: AuditRow) -> dict:
    return {"id": e.id, "at": iso(e.at), "kind": e.kind, "state": e.state, "title": e.title, "actor": e.actor, "ref": e.ref, "data": e.data}


def policy_view(r: PolicyRow, full=True) -> dict:
    base = {"version": r.version, "name": r.name, "status": r.status, "author": r.author, "created_at": iso(r.created_at),
            "activated_at": iso(r.activated_at), "activated_by": r.activated_by, "rules": len(r.report["draft"]["policy"]["rules"]), "validation": r.report["status"]}
    return {**base, "text": r.text, "answers": r.answers, "anchors": r.anchors, "report": r.report} if full else base
