import { ArrowLeft, ArrowRight, Ban, Check, CircleHelp, FileUp } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { type Anchor, api, type Facts, type PolicyFull, type PolicyRow, type Question, type Report, useApi } from "../api";
import { useMeta } from "../App";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Notice, Problem } from "../ui";
import Details, { type Tab } from "./policy/Details";
import Stage from "./policy/Stage";

const STEPS = ["Write", "Answer", "Activate"] as const;
const EFFECT: Record<string, [text: string, tone: string, icon: typeof Check]> = { permit: ["Allowed", "text-go", Check], require_approval: ["Ask first", "text-wait", CircleHelp], deny: ["Never", "text-stop", Ban] };

/** One step. It takes focus when it opens, so keyboard and screen reader users land in the right place. */
function Step({ title, lead, children, foot, focus }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; foot: ReactNode; focus: boolean }) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) h.current?.focus({ preventScroll: true }); }, [focus]);
  return <motion.div initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.42, ease: [0.2, 0.8, 0.2, 1] }} className="flex flex-1 flex-col">
    <h1 ref={h} tabIndex={-1} className="!text-[clamp(1.75rem,1.2rem+1.7vw,2.6rem)] !leading-[1.08] outline-none!">{title}</h1>
    {lead && <div className="mt-3 text-[1.05rem] leading-relaxed text-dim">{lead}</div>}
    <div className="mt-7 flex-1">{children}</div>
    <div className="z-10 mt-4 flex flex-wrap items-center gap-3 bg-white py-4 lg:sticky lg:bottom-0">{foot}</div></motion.div>;
}

/** The sentence a question is about, with the unclear words marked. */
function Quote({ text, phrase }: { text: string; phrase: string }) {
  const i = text.toLowerCase().indexOf(phrase.toLowerCase()), part = i >= 0 && phrase.length < text.length;
  return <>Your rule: {part ? <>{text.slice(0, i)}<mark className="rounded bg-wait-soft px-1 font-semibold text-wait">{text.slice(i, i + phrase.length)}</mark>{text.slice(i + phrase.length)}</> : text}</>;
}

export default function Studio() {
  const { meta, actor } = useMeta();
  const [text, setText] = useState(meta.templates[0].text);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [rep, setRep] = useState<Report | null>(null);
  const [checked, setChecked] = useState(text);
  const [step, setStep] = useState(0), [qi, setQi] = useState(0), [moved, setMoved] = useState(false);
  const [acks, setAcks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [scan, setScan] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const { data: versions, reload } = useApi<PolicyRow[]>("/policies");
  const file = useRef<HTMLInputElement>(null), last = useRef(0);
  const admin = meta.users.find((u) => u.id === actor)?.role === "admin";

  const run = useCallback(async (t: string, a: Record<string, string>, an: Anchor[], cross = false) => {
    const mine = ++last.current;
    setBusy(true); setErr(null);
    try { const r = await api<Report>("/policies/validate", { text: t, answers: a, anchors: an, crosscheck: cross }); if (mine === last.current) { setRep(r); setChecked(t); } return r; }
    catch (e) { if (mine === last.current) setErr((e as Error).message); return null; }
    finally { if (mine === last.current) setBusy(false); }
  }, []);
  useEffect(() => { void run(meta.templates[0].text, {}, []).then(() => setScan(1)); }, [run, meta]);

  const go = (s: number, q = 0) => { setMoved(true); setStep(s); setQi(q); };
  const load = (t: string, a = {}, an: Anchor[] = []) => { setText(t); setAnswers(a); setAnchors(an); setAcks([]); setDone(null); go(0); void run(t, a, an).then(() => setScan((n) => n + 1)); };
  const answer = (id: string, v: string) => { const a = { ...answers, [id]: v }; setAnswers(a); setAcks([]); setDone(null); void run(text, a, anchors); };
  const label = (facts: Facts, expected: string) => { const an = [...anchors.filter((x) => JSON.stringify(x.facts) !== JSON.stringify(facts)), { facts, expected }]; setAnchors(an); setDone(null); void run(text, answers, an); };
  async function check() {
    if (!stale && rep && !rep.draft.errors.length) return go(questions.length ? 1 : 2);
    setAcks([]); setDone(null);
    const r = await run(text, {}, anchors);
    if (!r) return;
    setScan((n) => n + 1);
    if (!r.draft.errors.length) go(r.draft.questions.length ? 1 : 2);
  }
  async function activate() {
    setBusy(true); setErr(null);
    try {
      const p = await api<PolicyFull>("/policies", { text, answers, anchors, name: "Workspace policy" });
      await api(`/policies/${p.version}/activate`, { acknowledged: acks });
      setDone(p.version); setAcks([]); await reload(); void run(text, answers, anchors);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  const stale = text !== checked;
  const questions = rep?.draft.questions ?? [], open = questions.filter((q) => !(answers[q.id] ?? q.answer));
  const q: Question | undefined = questions[Math.min(qi, questions.length - 1)];
  const others = busy ? [] : rep?.blocking.filter((b) => !/still needs? an answer/.test(b)) ?? [];
  // The last answer may still be on its way to the server, so an old "blocked" result must not be shown as final.
  const settling = busy && !open.length && !!rep?.blocking.length;
  const missing = rep?.acknowledge.some((a) => !acks.includes(a.id));
  const reach = (i: number) => i === 0 || (!stale && !!rep && !rep.draft.errors.length && (i === 2 || questions.length > 0));

  const body = step === 0 ? <Step key="write" focus={moved} title="What may your AI agent do?" lead="Write one rule per line, in plain English."
    foot={<><Button size="xl" disabled={busy || !text.trim()} onClick={check}>{busy ? "Checking" : stale || !rep || rep.draft.errors.length ? "Check my rules" : open.length ? `Answer ${open.length} question${open.length > 1 ? "s" : ""}` : "Review and activate"}<ArrowRight aria-hidden /></Button>
      <input ref={file} type="file" accept=".txt,.md" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) load((await f.text()).slice(0, 8000)); e.target.value = ""; }} /><Button variant="ghost" size="xl" onClick={() => file.current?.click()}><FileUp aria-hidden />Upload a file</Button></>}>
    <label className="sr-only" htmlFor="policy">Policy text</label>
    <textarea id="policy" value={text} maxLength={8000} spellCheck onChange={(e) => { setText(e.target.value); setAnswers({}); setDone(null); }}
      className="block field-sizing-content max-h-[46vh] min-h-[210px] w-full resize-none rounded-[18px] bg-canvas px-6 py-5 text-[1.16rem] leading-[1.75] transition-shadow outline-none! focus:shadow-[inset_0_0_0_2px_#2a78c8]" />
    {!stale && rep?.draft.errors.map((e) => <div key={e} className="mt-4"><Notice tone="stop" role="alert">{e}</Notice></div>)}
    <div className="mt-5 flex flex-wrap items-center gap-2"><span className="mr-1 text-dim">Try an example</span>{meta.templates.map((t) => <button key={t.name} aria-pressed={text === t.text} onClick={() => load(t.text)} className={`h-9 cursor-pointer rounded-full border px-3.5 text-[0.88rem] font-medium transition-colors ${text === t.text ? "border-navy bg-navy text-white" : "border-line hover:border-[#93a6bd] hover:bg-sunk"}`}>{t.name.replace(/ \(.*\)/, "")}</button>)}</div>
  </Step>

  : step === 1 && q ? <Step key={q.id} focus={moved} title={q.text} lead={<Quote text={rep!.draft.clauses[q.clause]} phrase={q.phrase} />}
    foot={<><Button variant="ghost" size="xl" className="-ml-6" onClick={() => (qi ? go(1, qi - 1) : go(0))}><ArrowLeft aria-hidden />Back</Button><Button size="xl" disabled={!(answers[q.id] ?? q.answer)} onClick={() => (qi < questions.length - 1 ? go(1, qi + 1) : go(2))}>{qi < questions.length - 1 ? "Next question" : "Review and activate"}<ArrowRight aria-hidden /></Button>
      <span className="ml-auto text-[0.92rem] text-dim tabular-nums">Question {qi + 1} of {questions.length}</span></>}>
    <RadioGroup aria-label={q.text} value={answers[q.id] ?? q.answer ?? ""} onValueChange={(v) => answer(q.id, v)} className="gap-3">{q.options.map((o) => { const on = (answers[q.id] ?? q.answer) === o.id; return <label key={o.id} className={`flex min-h-[68px] cursor-pointer items-center gap-4 rounded-[18px] px-5 py-4 text-[1.08rem] transition-[background,box-shadow] duration-200 has-focus-visible:shadow-[inset_0_0_0_2px_#2a78c8] ${on ? "bg-go-soft font-semibold shadow-[inset_0_0_0_2px_var(--color-go)]" : "shadow-[inset_0_0_0_1px_#d3dbe5] hover:bg-sunk hover:shadow-[inset_0_0_0_1px_#93a6bd]"}`}><RadioGroupItem value={o.id} aria-label={o.label} className="size-5 focus-visible:ring-0 data-checked:border-go data-checked:bg-go" /><span className="flex-1">{o.label}</span>{o.id === q.strictest && <span className="text-[0.88rem] font-normal text-dim">Strictest</span>}</label>; })}</RadioGroup>
  </Step>

  : done ? <Step key="done" focus={moved} title={`Policy version ${done} is active`} lead={<span role="status">Every new agent run now follows these rules. See them at work.</span>}
    foot={<Button variant="ghost" size="xl" className="-ml-6" onClick={() => go(0)}><ArrowLeft aria-hidden />Edit the rules</Button>}>
    <motion.span aria-hidden initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 17 }} className="mb-7 grid size-20 place-items-center rounded-full bg-go text-white"><Check size={38} strokeWidth={2.6} /></motion.span>
    <div className="flex flex-wrap gap-3"><Button size="xl" asChild><Link to="/simulator">Test it with an agent</Link></Button><Button size="xl" variant="outline" asChild><Link to="/attack">Try to break it</Link></Button></div>
  </Step>

  : <Step key="activate" focus={moved} title={settling ? "Checking your answers" : rep?.blocking.length ? "Not ready yet" : "Ready to activate"} lead={open.length ? `${open.length} question${open.length > 1 ? "s" : ""} still need${open.length > 1 ? "" : "s"} an answer.` : others.length ? "Fix this first. The policy cannot be activated until then." : "This is what your agent will follow."}
    foot={<><Button variant="ghost" size="xl" className="-ml-6" onClick={() => (questions.length ? go(1, questions.length - 1) : go(0))}><ArrowLeft aria-hidden />Back</Button>{open.length ? <Button size="xl" onClick={() => go(1, questions.indexOf(open[0]))}>Answer them<ArrowRight aria-hidden /></Button> : others.length ? <Button size="xl" onClick={() => go(0)}>Edit the rules</Button> : <Button size="xl" variant="go" disabled={busy || !admin || !rep || missing} onClick={activate}>Activate policy</Button>}
      {!admin && !open.length && !others.length && <span className="text-[0.92rem] text-dim">Only an administrator can activate. Switch to Dana Cole at the top right.</span>}
      {admin && !rep?.blocking.length && missing && <span className="text-[0.92rem] text-dim">Tick the box{rep!.acknowledge.length > 1 ? "es" : ""} first.</span>}</>}>
    <div className="space-y-6">
      {others.map((b) => <Notice key={b} tone="stop">{b}</Notice>)}
      <ul>{rep?.draft.policy?.rules.map((r) => { const [t, tone, Icon] = EFFECT[r.effect] ?? EFFECT.deny; return <li key={r.id} className="flex items-baseline gap-4 border-b border-line py-3 text-[1.04rem]"><span className={`flex w-[88px] shrink-0 items-center gap-1.5 text-[0.92rem] font-semibold ${tone}`}><Icon size={15} strokeWidth={2.6} aria-hidden />{t}</span><span className="min-w-0">{r.source}</span></li>; })}</ul>
      {!!rep?.diff && rep.diff.expanded + rep.diff.narrowed > 0 && <p className="text-dim">Compared with the active policy, <b className="text-ink">{rep.diff.expanded.toLocaleString()}</b> kinds of request become easier and <b className="text-ink">{rep.diff.narrowed.toLocaleString()}</b> become stricter. <button className="link" onClick={() => setTab("diff")}>See what changes</button></p>}
      {!rep?.blocking.length && rep?.acknowledge.map((a) => <label key={a.id} className="flex cursor-pointer gap-3.5 rounded-[16px] bg-wait-soft/60 px-5 py-4"><Checkbox aria-label={`I accept this: ${a.text}`} className="mt-0.5 size-5 border-wait/60 bg-white data-checked:border-go data-checked:bg-go" checked={acks.includes(a.id)} onCheckedChange={(on) => setAcks(on ? [...acks, a.id] : acks.filter((i) => i !== a.id))} /><span><b className="font-semibold">I accept this:</b> {a.text}</span></label>)}
    </div>
  </Step>;

  return <div className="flex min-w-0 flex-1 flex-col-reverse gap-6 pb-3 lg:grid lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] lg:gap-0 lg:pr-3">
    <div className="flex min-h-0 min-w-0 flex-col px-5 pb-2 [scrollbar-color:#cfd8e3_transparent] [scrollbar-width:thin] sm:px-9 lg:overflow-x-clip lg:overflow-y-auto lg:pt-4 lg:pr-12 lg:pl-[clamp(2rem,4.5vw,5rem)]">
      <ol className="mb-9 grid grid-cols-3 gap-2 lg:mb-[clamp(1.5rem,5vh,4rem)]">{STEPS.map((s, i) => <li key={s}><button disabled={!reach(i)} aria-current={i === step ? "step" : undefined} onClick={() => go(i)} className="w-full cursor-pointer text-left disabled:cursor-default"><span className="block h-1 overflow-hidden rounded-full bg-line"><motion.span className="block h-full origin-left rounded-full bg-go" initial={false} animate={{ scaleX: i < step || done ? 1 : i > step ? 0 : i === 1 && questions.length ? (qi + 1) / questions.length : 1 }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} /></span><span className={`mt-2.5 block text-[0.9rem] ${i === step ? "font-semibold" : "text-dim"}`}>{i + 1}. {s}</span></button></li>)}</ol>
      {err && <div className="mb-6"><Problem text={err} /></div>}
      {body}
    </div>
    <Stage dots={rep?.dots ?? null} scan={scan} stale={stale} onDetails={() => setTab("map")} onMap={() => setTab("map")} />
    <Details tab={tab} setTab={setTab} rep={rep} busy={busy} anchors={anchors} versions={versions} onLabel={label} onCross={() => void run(text, answers, anchors, true)} onOpen={(p) => { setTab(null); load(p.text, p.answers, p.anchors); }} />
  </div>;
}
