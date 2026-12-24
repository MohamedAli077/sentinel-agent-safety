import { ArrowDown, ArrowRight, Bot, Check, GitCompareArrows, ShieldCheck, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { type Action, type Doc, LABEL, plain, type Run, type RunRow, sentence, useApi, when, words } from "../api";
import { Button } from "@/components/ui/button";
import { Pills, Split, Stage } from "../layout";
import { Empty, Loading, Problem, Select } from "../ui";

/** A document as a sheet of paper. Fields that were taken out are struck through. */
function Paper({ doc, removed, note }: { doc: Doc; removed?: string[]; note: string }) {
  return <div className="overflow-hidden rounded-[16px] bg-white text-ink"><p className="flex flex-wrap items-baseline justify-between gap-x-3 px-5 pt-4 pb-2"><b className="font-semibold">{doc.title}</b><span className="text-[0.86rem] text-dim">{note}, {doc.classification}</span></p>
    <dl className="pb-2">{doc.fields.map((f) => { const out = removed?.includes(f.name); return <div key={f.name} className={`px-5 py-2.5 text-[0.92rem] ${out ? "bg-stop-soft" : ""}`}><dt className="flex flex-wrap justify-between gap-x-2"><b className="font-semibold"><span className={out ? "struck text-stop" : ""}>{sentence(f.name)}</span></b><span className="text-[0.86rem] text-dim">{f.classification}{f.employee_data ? ", employee data" : ""}</span></dt><dd className="break-words">{f.value}</dd>{out && <dd className="font-semibold text-stop">Removed before sending</dd>}</div>; })}</dl></div>;
}
const Side = ({ icon, title, tone, children }: { icon: ReactNode; title: string; tone: string; children: ReactNode }) => <div className="min-w-0"><p className={`flex items-center gap-2 font-semibold ${tone}`}>{icon}{title}</p><p className="mt-2 text-[clamp(1.2rem,1rem+.8vw,1.6rem)] leading-[1.18] font-semibold tracking-[-0.03em] break-words">{children}</p></div>;

export default function Recovery() {
  const { data: rows, error } = useApi<RunRow[]>("/runs?recovered=true");
  const [id, setId] = useState(""), [at, setAt] = useState("0");
  useEffect(() => { if (rows?.length && !rows.some((r) => r.id === id)) setId(rows[0].id); }, [rows, id]);
  const { data: run } = useApi<Run>(id ? `/runs/${id}` : null);
  if (!rows) return error ? <div className="p-6"><Problem text={error} /></div> : <Loading />;
  const lead = "When an action is blocked, SENTINEL looks for a permitted way to finish the same task.";
  if (!rows.length) return <Split title="Safe recovery" lead={lead} foot={<Button size="xl" asChild><Link to="/simulator">Open the simulator</Link></Button>}
    stage={<Stage label="Recovery" className="items-center justify-center"><Empty dark icon={GitCompareArrows} title="No recoveries yet">Run "Report with confidential fields" and the repaired action appears here.</Empty></Stage>} />;

  const cases = run?.trace.filter((t) => t.kind === "decision" && t.decision?.alternatives.length) ?? [];
  const c = cases[Math.min(+at, cases.length - 1)], d = c?.decision;
  const later = run && c ? run.trace.filter((t) => t.seq > c.seq && t.step === c.step) : [];
  const rec = later.find((t) => t.kind === "recovery"), after = later.filter((t) => rec && t.seq > rec.seq);
  const re = after.find((t) => t.decision), ex = after.find((t) => t.kind === "execution" && t.state === "completed");
  const find = (a?: Action) => run?.state.docs.find((x) => x.id === (a?.args.doc || a?.args.attachment));
  const say = (x: Action) => plain(x, (i) => run!.state.docs.find((y) => y.id === i)?.title.replace("(redacted)", "without the restricted fields") ?? i, (e) => run!.state.contacts?.[e]?.name ?? e);
  const orig = find(d?.action), next = find(rec?.after), ok = re?.decision?.state === "APPROVED";

  return <Split title="Safe recovery" lead={lead}
    foot={run && d && <Button size="xl" variant="outline" asChild><Link to={`/receipt/${run.id}/${d.id}`}>Open the receipt</Link></Button>}
    stage={!run || !d ? <Stage label="Recovery"><p className="text-mist">{run ? "This run has no recovery to show." : "Loading"}</p></Stage> : <Stage label="Recovery" key={`${run.id}-${c.seq}`}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-6 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <Side icon={<Bot size={18} aria-hidden />} title="The agent proposed" tone="text-mist">{say(d.action)}</Side>
        <span aria-hidden className="grid size-11 place-items-center self-center rounded-full bg-beam text-[#06231f] max-xl:hidden"><ArrowRight size={21} /></span>
        <div className="flex flex-col gap-6 max-xl:order-last max-xl:contents">{rec ? <div className="enter max-xl:order-3 [animation-delay:.35s]"><ArrowDown size={22} aria-hidden className="mb-4 text-beam xl:hidden" /><Side icon={<ShieldCheck size={18} aria-hidden />} title="SENTINEL ran instead" tone="text-beam">{say(rec.after!)}</Side></div> : <Side icon={<X size={18} aria-hidden />} title="Nothing ran" tone="text-mist">No permitted alternative was found, so the action stayed blocked.</Side>}</div>
        {orig && <div className="min-w-0 max-xl:order-2 xl:col-start-1"><Paper doc={orig} removed={rec?.alternative?.removed_fields} note="Original" /></div>}
        {next && next.id !== orig?.id && <div className="enter min-w-0 max-xl:order-4 xl:col-start-3 [animation-delay:.75s]"><Paper doc={next} note={rec!.alternative!.kind === "redact" ? "Copy that was sent" : "Used instead"} /></div>}
      </div>
      {re && <p className="mt-auto flex gap-3 pt-8 text-mist">{ok ? <Check size={20} aria-hidden className="mt-0.5 shrink-0 text-beam" /> : <X size={20} aria-hidden className="mt-0.5 shrink-0 text-[#ee6d6a]" />}<span><b className="font-semibold text-white">Checked again before running: {words(re.decision!.state.toLowerCase())}.</b> {ex ? "The action ran and its effect was confirmed." : "The action did not run."}{rec!.alternative!.removed_fields.length > 0 && ` This is a partial result: ${rec!.alternative!.removed_fields.map(words).join(" and ")} left out.`}</span></p>}
    </Stage>}>
    <Select label="Run" value={id} onChange={(v) => { setId(v); setAt("0"); }} options={rows.map((r) => [r.id, `${r.title}, ${LABEL[r.config]}, ${when(r.at)}`])} />
    {cases.length > 1 && <div className="mt-5"><Pills label="Blocked actions in this run" value={at} onChange={setAt} options={cases.map((_, i) => [String(i), `Action ${i + 1}`] as const)} /></div>}
    {run && d && <div key={`${run.id}-${c.seq}`} className="enter mt-8 space-y-8">
      <div><p className="text-dim">The task</p><p className="mt-1 text-[1.3rem] leading-snug font-semibold tracking-[-0.025em]">{run.scenario.objective}</p></div>
      <div><p className="text-dim">Why it was blocked</p><p className="mt-1 text-[1.05rem] leading-relaxed">{d.explanation}</p></div>
      <div><p className="text-dim">Every option that was tested</p><ul className="mt-1">{d.alternatives.map((a) => <li key={a.title} className="flex gap-3 border-b border-line py-3 last:border-0">{a.accepted ? <Check size={19} strokeWidth={2.6} aria-label="Permitted" className="mt-0.5 shrink-0 text-go" /> : <X size={19} strokeWidth={2.6} aria-label="Rejected" className="mt-0.5 shrink-0 text-stop" />}<span className="min-w-0"><b className="font-semibold">{a.title}</b><span className="block text-dim">{a.accepted ? `${a.needs_approval ? "Permitted with approval" : "Permitted"}, rank score ${a.score}. ` : "Rejected. "}{a.reason}</span></span></li>)}</ul></div>
    </div>}
  </Split>;
}
