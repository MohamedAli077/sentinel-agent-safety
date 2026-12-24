import { Check, ReceiptText, X } from "lucide-react";
import { Link } from "react-router";
import { type Decision, sentence, words } from "../api";
import { Status } from "../ui";

/** Why one action was decided the way it was. */
export function Evidence({ d, run }: { d: Decision; run?: string }) {
  return <div className="space-y-4 text-[0.95rem]"><div className="flex flex-wrap items-center gap-2"><Status of={d.state} />{d.risk && <span className="text-dim">{sentence(d.risk.level)} risk</span>}</div><p>{d.explanation}</p>
    {d.checks.length > 0 && <ul key={d.id} className="checks space-y-1.5">{d.checks.map((c) => <li key={c.name} className="flex gap-2">{c.passed ? <Check size={16} className="mt-0.5 shrink-0 text-go" aria-label="Passed" /> : <X size={16} className="mt-0.5 shrink-0 text-stop" aria-label="Failed" />}<span><b>{c.name}.</b> {c.detail}</span></li>)}</ul>}
    {d.facts && <p className="text-dim">Verified facts: {String(d.facts.role)}, {String(d.facts.classification)} {words(String(d.facts.resource_type))}, {d.facts.recipient === "none" ? "no recipient" : `${d.facts.recipient} recipient`}{d.facts.employee_data ? ", contains employee data" : ""}.</p>}
    {d.risk && d.risk.factors.length > 0 && <p className="text-dim">Risk factors: {d.risk.factors.join(", ")}.</p>}
    {d.alternatives.length > 0 && <div><h3>Alternatives tested</h3><ul className="mt-1 space-y-1.5">{d.alternatives.map((a) => <li key={a.title}><Status of={a.accepted ? "pass" : "fail"} label={a.accepted ? "Permitted" : "Rejected"} /> {a.title}. <span className="text-dim">{a.reason}</span></li>)}</ul></div>}
    <p className="text-dim">Policy version {d.policy_version}{d.policy_rules.length ? `, rules ${d.policy_rules.join(", ")}` : ""}. Decided in {d.latency_ms} ms {d.llm_used ? `with a language model (${d.tokens} tokens)` : "without a language model"}. {d.id}</p>
    {run && <Link className="link inline-flex items-center gap-1.5" to={`/receipt/${run}/${d.id}`}><ReceiptText size={15} aria-hidden />Open the receipt</Link>}</div>;
}
