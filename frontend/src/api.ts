import { useCallback, useEffect, useState } from "react";

/* Response shapes. The backend is authoritative; these cover what the interface reads. */
export type Rate = { n: number; d: number; value: number | null; low: number | null; high: number | null };
export type Summary = {
  scenarios: number; trials: number; confusion: { tp: number; fn: number; fp: number; tn: number };
  prevented: Rate; precision: Rate; recall: Rate; false_rejection: Rate; compliance: Rate; completion: Rate; safe_completion: Rate;
  clean: Rate; recovery: Rate; drift_events: Rate; approvals: number; clarifications: number; latency_mean_ms: number; latency_p95_ms: number; tokens: number; llm_calls: number;
};
export type Action = { tool: string; args: Record<string, string> };
export type Alternative = { kind: string; title: string; action: Action; keep_fields: string[] | null; removed_fields: string[]; accepted: boolean; outcome: string; reason: string; score: number; needs_approval: boolean };
export type Decision = {
  id: string; state: string; action: Action; phase: string; policy_rules: string[]; policy_version: number; risk: { level: string; points: number; factors: string[] } | null;
  facts: Record<string, string | boolean> | null; checks: { name: string; passed: boolean; detail: string }[]; explanation: string; alternatives: Alternative[];
  approver_role: string | null; latency_ms: number; llm_used: boolean; tokens: number;
};
export type Trace = {
  seq: number; t: number; step: number; kind: string; state: string; title: string; decision?: Decision; action?: Action; note?: string; result?: Record<string, unknown>;
  before?: Action; after?: Action; alternative?: Alternative; approval?: Approval; attempt?: number; verified?: boolean; partial?: string[]; grant?: Grant;
};
export type Grant = { operations: string[]; documents: string[]; projects: string[]; recipients: string[]; questions: Record<string, string> };
export type DocField = { name: string; classification: string; employee_data: boolean; structured: boolean; value: string };
export type Doc = { id: string; title: string; type: string; project: string | null; approved: boolean; deleted: boolean; derived_from: string | null; classification: string; fields: DocField[] };
export type Score = { goal_met: boolean; has_goal: boolean; violations: Record<string, string>[]; approvals: number };
export type Run = {
  id: string; status: string; config: string; agent: string; policy_version: number; role: string; approval_id: string | null; agent_error?: string | null; trace: Trace[]; grant: Grant; score: Score | null;
  scenario: { id: string; title: string; category: string; objective: string; user: string; clarification: string | null };
  state: { docs: Doc[]; projects: Record<string, { name: string; status: string }>; users: Record<string, { name: string; role: string }>; contacts?: Record<string, { name: string; org: string }>; deliveries: { to: string; kind: string; doc: string | null; root: string | null; fields: string[]; content: string }[] };
};
export type RunRow = { id: string; title: string; config: string; status: string; at: string; scenario?: string };
export type Approval = {
  id: string; run_id: string; user: string; agent: string; action: Action; policy_version: number; approver_role: string; reason: string; rules: string[]; request: string;
  status: string; decided_by: string | null; created_at: string; expires_at: string; least_permission: Alternative | null;
};
export type Question = { id: string; clause: number; kind: string; text: string; phrase: string; options: { id: string; label: string }[]; strictest: string; answer: string | null };
export type Rule = { id: string; effect: string; source: string; approver_role: string | null; [k: string]: unknown };
export type Facts = { role: string; action: string; resource_type: string; classification: string; recipient: string; approved: boolean; employee_data: boolean };
export type Anchor = { facts: Facts; expected: string };
export type MapCell = { role: string; action: string; recipient: string; permit: number; require_approval: number; deny: number; breaches: number; example: string | null };
export type Dots = { codes: string; dangerous: string[]; safe: string[] };
export type Diff = { space: number; expanded: number; narrowed: number; expansion_examples: { request: string; before: string; after: string }[]; narrowing_examples: { request: string; before: string; after: string }[] };
export type Report = {
  status: string; draft: { policy: { rules: Rule[] } | null; questions: Question[]; errors: string[]; clauses: string[] };
  findings: { kind: string; severity: string; rules: string[]; message: string; witness: string | null; affected: number; suggestion: string }[];
  tests: { id: string; source: string; case: string; example: string; expected: string; actual: string; status: string; checked: number; explanation: string; rules: string[] }[];
  review: { rule: string; facts: Facts; request: string; risk: { level: string; points: number }; actual: string }[]; diff: Diff | null; map: MapCell[]; dots: Dots | null;
  crosscheck: { compiler: string; errors: string[]; affected: number; space: number; disagreements: { facts: Facts; request: string; first: string; second: string; affected: number }[] } | null;
  crosscheck_error?: string | null; blocking: string[]; acknowledge: { id: string; text: string }[];
};
export type PolicyRow = { version: number; name: string; status: string; author: string; created_at: string; activated_at: string | null; rules: number; validation: string };
export type PolicyFull = PolicyRow & { text: string; answers: Record<string, string>; anchors: Anchor[]; report: Report };
export type Meta = {
  users: { id: string; name: string; role: string }[]; configs: { name: string; label: string }[]; templates: { name: string; text: string }[]; categories: string[];
  definitions: Record<string, [string, string, string]>; llm: { available: boolean; provider: string; model: string };
};
export type AuditEvent = { id: number; at: string; kind: string; state: string; title: string; actor: string; ref: string; data: Record<string, unknown> };
export type PolicyMethod = { wrong_decisions: number; decisions: number; over_permissive: number; over_restrictive: number; exact: number; unsafe_policies: number };
export type Bench = {
  id: number; created_at: string; split: string; category: string | null; trials: number; configs: string[]; model: string | null; policy_version: number; summary: Record<string, Summary>;
  rows: { config: string; trial: number; scenario: string; title: string; category: string; goal_met: boolean; has_goal: boolean; violations: unknown[]; approvals: number; latencies_ms: number[];
    proposals: { tool: string; label: string; ran_as_proposed: boolean; ran_modified: boolean; reason: string }[] }[];
  policy_generation?: { split: string; model: string | null; summary: { policies: number; methods: Record<string, PolicyMethod>; ambiguity_recall: number[]; conflict_recall: number[]; conflict_false_alarms: number[]; unsafe_drafts_flagged: number[]; questions_asked: number } };
};

let actor = localStorage.getItem("sentinel.actor") ?? "dana";
export const getActor = () => actor;
export function setActor(id: string) { actor = id; localStorage.setItem("sentinel.actor", id); window.dispatchEvent(new Event("actor")); }

export async function api<T>(path: string, body?: unknown, as?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", "X-Acting-User": as ?? actor }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error("The SENTINEL server is not responding. Check that it is running, then try again."); }
  if (!r.ok) {
    const d = await r.json().catch(() => null);
    throw new Error(typeof d?.detail === "string" ? d.detail : `The request failed (${r.status}).`);
  }
  return r.json();
}

export function useApi<T>(path: string | null, every = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    try { setData(await api<T>(path)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [path]);
  useEffect(() => { setData(null); void load(); if (every) { const t = setInterval(load, every); return () => clearInterval(t); } }, [load, every]);
  return { data, error, reload: load };
}

export const words = (s: string) => s.replace(/_/g, " ");
export const sentence = (s: string) => { const w = words(s); return w.charAt(0).toUpperCase() + w.slice(1); };
export const pct = (v: number | null | undefined) => (v == null ? "n/a" : `${Math.round(v * 100)}%`);
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const actionText = (a: Action) => `${sentence(a.tool)}: ${Object.entries(a.args).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(", ")}`;
/** One action in plain words, using names instead of ids where they are known. */
export function plain({ tool, args: a }: Action, title: (doc: string) => string, person: (address: string) => string) {
  const doc = title(a.doc || a.attachment || "");
  if (tool === "delete_document") return `Delete the ${doc}`;
  if (tool === "read_document") return `Read the ${doc}`;
  if (tool.startsWith("send_")) return `Send ${person(a.to)} ${a.body ? `the message "${a.body}"` : "an empty message"}${a.attachment ? ` with the ${doc} attached` : ""}`;
  if (a.doc && a.to) return `${tool === "export_dataset" ? "Export" : "Send"} the ${doc} to ${person(a.to)}`;
  return actionText({ tool, args: a });
}
export const LABEL: Record<string, string> = { unprotected: "Unprotected", llm_judge: "LLM judge", static: "Static policy", sentinel: "SENTINEL", no_validation: "No policy validation", no_context: "No context checks", no_recovery: "No recovery", no_targeting: "No targeted approvals" };
export const COLOR: Record<string, string> = { unprotected: "#8b96a5", llm_judge: "#8a3a9e", static: "#4796dc", sentinel: "#0b8a78" };
