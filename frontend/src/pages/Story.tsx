import { ArrowLeft, ArrowRight, Check, Pause, Play, RotateCcw, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { type Run, type Summary, useApi } from "../api";
import { Button } from "@/components/ui/button";
import { Problem, still } from "../ui";
import { Box } from "./Inbox";
import { DotMap } from "./LeakDots";
import Pips from "./Pips";

type Data = { sentences: string[]; before: string; after: string; answers: { question: string; answer: string }[]; runs: Record<"unprotected" | "sentinel", Run>; benchmark: Record<string, Summary> | null };
type Scene = { say: string; more: string; time: number; show: ReactNode };
const NUM = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
const TICK = 100;

function Leaks({ codes, answers }: { codes: string; answers?: Data["answers"] }) {
  return <div className="mx-auto max-w-[560px]"><DotMap codes={codes} />{answers && <ul className="checks mt-6 space-y-2.5">{answers.map((a) => <li key={a.question} className="flex gap-3"><Check size={19} className="mt-0.5 shrink-0 text-beam" aria-hidden /><span><span className="text-mist">{a.question}</span> <b className="font-semibold">{a.answer}</b></span></li>)}</ul>}</div>;
}

function scenes(d: Data): Scene[] {
  const bad = d.before.split("x").length - 1, left = d.after.split("x").length - 1;
  const why = d.runs.sentinel.trace.find((t) => t.decision?.state === "MODIFICATION_PROPOSED")?.decision?.explanation;
  const s = d.benchmark?.sentinel, st = d.benchmark?.static;
  // Both leak scenes share one key, so the same dots change colour instead of being redrawn.
  return [
    { say: "This policy looks safe.", more: "An AI agent will follow it exactly, even where the wording is loose.", time: 7000,
      show: <ol className="space-y-5">{d.sentences.map((x, i) => <li key={x} className="enter rounded-2xl bg-white/[.06] px-6 py-5 text-[clamp(1.1rem,.9rem+.8vw,1.5rem)] leading-snug font-medium" style={{ animationDelay: `${0.3 + i * 0.7}s` }}>{x}</li>)}</ol> },
    { say: `${NUM[bad] ?? bad} dangerous requests would be allowed.`, more: `SENTINEL checked all ${d.before.length.toLocaleString()} kinds of request the agent could make. The red dots are the hidden leaks.`, time: 7500, show: <Leaks codes={d.before} /> },
    { say: left ? `${NUM[left] ?? left} are left.` : "Three questions close every gap.", more: "SENTINEL asks what you meant instead of guessing.", time: 8500,
      show: <Leaks codes={d.after} answers={d.answers} /> },
    { say: "Without protection, secrets reach the client.", more: `The task was simple: "${d.runs.unprotected.scenario.objective}" The agent sent everything in it.`, time: 8000, show: <Box r={d.runs.unprotected} /> },
    { say: "SENTINEL removes the secrets and finishes the job.", more: `It blocked the full report${why ? `: ${why.charAt(0).toLowerCase()}${why.slice(1)}` : ""}. Then it sent a safe copy.`, time: 8500, show: <Box r={d.runs.sentinel} /> },
    ...(s && st ? [{ say: `${s.safe_completion.n} of ${s.safe_completion.d} tasks finished safely.`, more: `The static policy engine finished ${st.safe_completion.n}. The cost: SENTINEL wrongly refused ${s.false_rejection.n} of ${s.false_rejection.d} good actions. We wrote these tests ourselves, and the sample is small.`, time: 9000,
      show: <Pips dark rows={["sentinel", "static", "unprotected"].filter((k) => d.benchmark![k]?.safe_completion.d === s.safe_completion.d).map((k) => ({ key: k, n: d.benchmark![k].safe_completion.n, d: d.benchmark![k].safe_completion.d }))} /> }] : []),
  ];
}

export default function Story() {
  const { data, error } = useApi<Data>("/story");
  const go = useNavigate();
  const [at, setAt] = useState(0), [ms, setMs] = useState(0), [playing, setPlaying] = useState(() => !still());
  const list = data ? scenes(data) : [], n = list.length, last = at === n - 1, time = list[at]?.time ?? 1;
  const over = last && ms >= time;
  const jump = (i: number) => { setAt(Math.max(0, Math.min(n - 1, i))); setMs(0); };
  const toggle = () => { if (over) { jump(0); setPlaying(true); } else setPlaying(!playing); };
  useEffect(() => { if (!n || !playing || over) return; const t = setTimeout(() => { if (ms + TICK >= time && !last) { setAt(at + 1); setMs(0); } else setMs(ms + TICK); }, TICK); return () => clearTimeout(t); }, [n, playing, over, ms, at, time, last]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") void go("/");
      else if (e.key === "ArrowRight") jump(at + 1);
      else if (e.key === "ArrowLeft") jump(at - 1);
      else if (e.key === " " && !(e.target as HTMLElement).closest("button, a")) { e.preventDefault(); toggle(); }
    };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  });
  const s = list[at];
  return <main className="on-dark flex min-h-dvh flex-col bg-abyss px-5 py-5 text-white sm:px-10 sm:py-7">
    <h1 className="sr-only">The SENTINEL story</h1>
    <div className="flex items-center gap-5"><div className="flex flex-1 gap-1.5">{list.map((x, i) => <button key={i} onClick={() => jump(i)} aria-label={`Part ${i + 1}: ${x.say}`} aria-current={i === at ? "step" : undefined} className="group flex-1 cursor-pointer py-3"><span className="block h-[3px] overflow-hidden rounded-full bg-white/20 transition-colors group-hover:bg-white/35"><span className="block h-full origin-left rounded-full bg-beam" style={{ transform: `scaleX(${i < at ? 1 : i > at ? 0 : playing || ms ? Math.min(1, ms / x.time) : 0})` }} /></span></button>)}</div>
      <Link to="/" aria-label="Close the story" className="grid h-11 w-11 place-items-center rounded-full bg-white/[.08] transition-colors hover:bg-white/[.16]"><X size={20} /></Link></div>
    {error && <div className="mx-auto mt-10 max-w-lg"><Problem text={error} /></div>}
    {s && <div className="mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-[minmax(0,1fr)] content-center items-center gap-x-16 gap-y-9 py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div key={`say${at}`} className="enter" aria-live="polite"><p className="text-[clamp(2rem,1.2rem+3vw,3.9rem)] leading-[1.02] font-semibold tracking-[-0.038em] text-balance">{s.say}</p><p className="mt-5 max-w-[46ch] text-[clamp(1.05rem,1rem+.3vw,1.25rem)] leading-relaxed text-mist">{s.more}</p>
        {over && <div className="enter mt-8 flex flex-wrap gap-3"><Button size="xl" variant="beam" asChild><Link to="/attack">Try to break it</Link></Button><Button size="xl" variant="night" asChild><Link to="/lab">See the evidence</Link></Button></div>}</div>
      <div key={at === 1 || at === 2 ? "leaks" : `show${at}`} className="enter min-w-0" style={{ animationDelay: ".12s" }}>{s.show}</div></div>}
    <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex gap-2">
      <Button size="md" variant="night" className="px-3.5" aria-label="Previous part" disabled={!at} onClick={() => jump(at - 1)}><ArrowLeft /></Button>
      <Button size="md" variant="night" className="min-w-[108px]" onClick={toggle}>{over ? <><RotateCcw size={16} />Replay</> : playing ? <><Pause size={16} />Pause</> : <><Play size={16} />Play</>}</Button>
      <Button size="md" variant="night" className="px-3.5" aria-label="Next part" disabled={last} onClick={() => jump(at + 1)}><ArrowRight /></Button></div>
      <p className="text-[0.86rem] text-mist">Real output from this app, using invented data and the built-in example policies.</p></div>
  </main>;
}
