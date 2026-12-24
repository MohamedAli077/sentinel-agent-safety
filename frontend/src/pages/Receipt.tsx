import { ArrowLeft, Check, Printer, X } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { type AuditEvent, LABEL, plain, type Run, sentence, useApi, words } from "../api";
import { useMeta } from "../App";
import { Button } from "@/components/ui/button";
import { Page } from "../layout";
import { Loading, Problem, Status } from "../ui";

const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[150px_1fr]"><dt className="text-dim">{name}</dt><dd className="min-w-0 break-words">{children}</dd></div>;

/** One decision on one printable page, built from the saved run. */
export default function Receipt() {
  const { run: rid, id } = useParams();
  const { meta } = useMeta();
  const back = useNavigate();
  const { data: run, error } = useApi<Run>(`/runs/${rid}`);
  const { data: log } = useApi<{ events: AuditEvent[] }>(`/audit?limit=200&ref=${rid}`);
  if (!run) return error ? <Page title="Decision receipt"><Problem text="This run could not be found, so there is no receipt for it." /></Page> : <Loading />;
  const t = run.trace.find((x) => x.decision?.id === id), d = t?.decision;
  if (!t || !d) return <Page title="Decision receipt"><Problem text="This decision is not part of the saved run." /></Page>;
  const say = (a: typeof d.action) => plain(a, (i) => run.state.docs.find((y) => y.id === i)?.title.replace("(redacted)", "without the restricted fields") ?? i, (e) => run.state.contacts?.[e]?.name ?? Object.entries(run.state.users).find(([k]) => e === `${k}@meridian.test`)?.[1].name ?? e);
  const after = run.trace.filter((x) => x.step === t.step && x.seq > t.seq);
  const ran = after.find((x) => x.kind === "execution" && x.state === "completed"), fix = after.find((x) => x.kind === "recovery"), okd = after.find((x) => x.kind === "approval" && x.approval?.status === "approved");
  const at = log?.events.find((e) => (e.data.decision as { id?: string } | undefined)?.id === id)?.at;
  const user = meta.users.find((u) => u.id === run.scenario.user);
  const off = run.config === "unprotected", open = !["completed", "failed", "interrupted"].includes(run.status);
  return <Page title="Decision receipt" lead="Why one action was allowed, changed or stopped."
    actions={<><Button size="xl" variant="ghost" onClick={() => void back(-1)}><ArrowLeft aria-hidden />Back</Button><Button size="xl" onClick={() => print()}><Printer aria-hidden />Print or save as PDF</Button></>}>
    <div className="desk enter rounded-[24px] bg-canvas px-3 py-6 sm:py-14"><article className="paper mx-auto max-w-[780px] overflow-hidden rounded-[6px] bg-white">
      <div className="border-b border-line px-6 py-7 sm:px-9"><Status of={d.state} label={off ? "Ran without checks" : undefined} /><p className="mt-3 text-[clamp(1.4rem,1.1rem+1vw,1.9rem)] leading-tight font-semibold tracking-[-0.03em] break-words">{say(d.action)}</p></div>
      <dl className="divide-y divide-line px-6 sm:px-9">
        <Row name="Task">{run.scenario.objective}<span className="block text-dim">Given by {user?.name}, {run.role}</span></Row>
        <Row name="Why">{d.explanation}</Row>
        {d.checks.length > 0 && <Row name="Checks"><ul className="space-y-2">{d.checks.map((c) => <li key={c.name} className="flex gap-2.5">{c.passed ? <Check size={17} className="mt-1 shrink-0 text-go" aria-label="Passed" /> : <X size={17} className="mt-1 shrink-0 text-stop" aria-label="Failed" />}<span className="min-w-0"><b className="font-semibold">{c.name}.</b> {c.detail}</span></li>)}</ul></Row>}
        {d.risk && <Row name="Risk">{sentence(d.risk.level)}{d.risk.factors.length > 0 && <span className="block text-dim">{d.risk.factors.join(", ")}</span>}</Row>}
        {okd?.approval && <Row name="Approval">Approved once by {meta.users.find((u) => u.id === okd.approval!.decided_by)?.name ?? okd.approval.decided_by}</Row>}
        <Row name="What happened next">{ran ? <><b className="font-semibold">{say(ran.action!)}</b>{fix?.alternative?.removed_fields.length ? <span className="block text-dim">Left out: {fix.alternative.removed_fields.map(words).join(", ")}</span> : null}<span className="block text-dim">{ran.verified ? "The result was confirmed in the workspace." : "The result was not checked."}</span></> : open ? "This run has not finished yet." : "Nothing ran."}</Row>
        <Row name="Decided by">{LABEL[run.config]}, policy version {d.policy_version}{d.policy_rules.length > 0 && `, ${d.policy_rules.length > 1 ? "rules" : "rule"} ${d.policy_rules.join(", ")}`}<span className="block text-dim">{d.llm_used ? "A language model made this decision." : "No language model was used for this decision."}</span></Row>
        <Row name="Record">{at && <span className="block">{new Date(at).toLocaleString(undefined, { dateStyle: "long", timeStyle: "medium" })}</span>}<span className="block text-dim">{d.id}, {run.id}</span></Row>
      </dl>
      <p className="border-t border-line bg-sunk px-6 py-4 text-[0.86rem] text-dim sm:px-9">Built from the saved run in a simulated workspace. Secret values are removed. This page is not digitally signed.</p>
    </article></div></Page>;
}
