import { ArrowRight, Play } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { type AuditEvent, LABEL, type RunRow, sentence, type Summary, useApi, when } from "../api";
import { Columns, RankBars } from "../charts";
import { Button } from "@/components/ui/button";
import { Block, Drawer } from "../layout";
import { Count, Empty, Loading, Problem, Status } from "../ui";
import Crossing from "./Crossing";
import Pips from "./Pips";

type Overview = { actions: number; states: Record<string, number>; risk: Record<string, number>; timeline: { time: string; allowed: number; stopped: number; escalated: number }[]; prevented: number; pending: number; live_completion: number[]; live_clean: number[]; runs: (RunRow & { agent: string })[]; policy_events: AuditEvent[]; benchmark: { id: number; split: string; summary: Record<string, Summary> } | null };
const STATES: [string, string, string][] = [["APPROVED", "Allowed", "#2c9c89"], ["MODIFICATION_PROPOSED", "Safer version proposed", "#3a78b8"], ["APPROVAL_REQUIRED", "Sent for approval", "#e0a33c"], ["CLARIFICATION_REQUIRED", "Asked the user", "#c98a1d"], ["BLOCKED", "Blocked", "#c0393e"]];
const RISK = ["#b7c9dd", "#8fb0d2", "#6390c0", "#3b6ea6", "#1d4a7e"];
const PATH: [to: string, title: string, what: string][] = [["/policies", "Write your rules", "SENTINEL finds the gaps in them before any agent uses them."], ["/simulator", "Watch an agent work", "See the same task with and without protection."], ["/attack", "Try to break it", "Fool the agent yourself, and see what gets through."]];

function Activity({ d, open, onClose }: { d: Overview; open: boolean; onClose: () => void }) {
  return <Drawer open={open} onClose={onClose} title="All activity" note="Everything the live runs in this app have done so far." className="space-y-11">
      <Block title="First decision on each action">{d.actions ? <RankBars rows={STATES.map(([k, label, color]) => ({ key: k, label, color, value: d.states[k] ?? 0 }))} /> : <Empty>No actions yet. Run an agent to see decisions.</Empty>}</Block>
      {d.actions > 0 && <Block title="Risk level"><RankBars rows={Object.keys({ informational: 0, low: 0, medium: 0, high: 0, critical: 0 }).map((k, i) => ({ key: k, label: sentence(k), value: d.risk[k] ?? 0, color: RISK[i] }))} /></Block>}
      {d.timeline.length > 0 && <Block title="Activity by hour"><Columns stacked label="Decisions by hour" data={d.timeline.map((x) => ({ ...x, name: x.time.slice(5) }))} series={[["allowed", "Allowed", "#2c9c89"], ["escalated", "Escalated", "#e0a33c"], ["stopped", "Stopped or changed", "#c0393e"]]} /></Block>}
      <Block title="Policy changes"><ul className="divide-y divide-line">{d.policy_events.map((e) => <li key={e.id} className="flex items-center justify-between gap-3 py-3 first:pt-0"><span>{e.title}<span className="block text-dim">{sentence(e.actor)}, {when(e.at)}</span></span><Status of={e.state} /></li>)}</ul></Block>
    </Drawer>;
}

export default function Home() {
  const { data: d, error } = useApi<Overview>("/overview", 8000);
  const [all, setAll] = useState(false);
  const b = d?.benchmark?.summary, s = b?.sentinel, st = b?.static;
  const facts: [string, string][] = d ? [[String(d.actions), "actions checked"], [String(d.prevented), "unsafe actions stopped"], [d.live_completion[1] ? `${d.live_completion[0]} of ${d.live_completion[1]}` : "0", "tasks finished with SENTINEL"], [d.live_clean[1] ? `${d.live_clean[0]} of ${d.live_clean[1]}` : "0", "SENTINEL runs with no violation"]] : [];
  return <>
    <section className="on-dark mx-3 grid items-center gap-x-14 gap-y-10 overflow-hidden rounded-[24px] bg-abyss px-5 py-9 text-white sm:px-10 sm:py-12 lg:min-h-[min(640px,calc(100dvh-190px))] lg:shrink-0 lg:grid-cols-[6fr_7fr] lg:px-[clamp(2rem,4vw,4.5rem)]">
      <div className="enter min-w-0"><h1 className="!text-[clamp(2.2rem,1.1rem+3vw,3.9rem)] !leading-[1] text-pretty">Every AI&nbsp;agent action is checked here before it runs</h1>
        <p className="mt-5 max-w-[42ch] text-[1.14rem] leading-relaxed text-mist">SENTINEL stops unsafe actions, repairs the ones it can, and checks that your rules say what you meant.</p>
        <div className="mt-8 flex flex-wrap gap-3"><Button size="xl" variant="beam" asChild><Link to="/story"><Play fill="currentColor" aria-hidden />Play the story</Link></Button><Button size="xl" variant="night" asChild><Link to="/simulator">Run an agent</Link></Button></div></div>
      <div className="enter min-w-0" style={{ animationDelay: ".1s" }}><Crossing /></div>
    </section>
    <div className="mx-auto w-full max-w-[1240px] space-y-20 px-5 py-12 sm:space-y-28 sm:px-9 sm:py-20">
      <Problem text={error} />
      {d && d.pending > 0 && <Link to="/approvals" className="flex items-center justify-between gap-4 rounded-[18px] bg-wait-soft px-6 py-4 font-semibold text-wait transition-colors hover:bg-[#f9e3bb]"><span>{d.pending} request{d.pending > 1 ? "s are" : " is"} waiting for a person to approve</span><ArrowRight size={19} aria-hidden /></Link>}
      <nav aria-label="Where to start"><ol className="border-t border-line">{PATH.map(([to, title, what], i) => <li key={to} className="border-b border-line"><Link to={to} className="group grid items-center gap-x-8 gap-y-1 py-6 transition-colors hover:text-go sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1.2fr)_auto] sm:py-8"><span className="text-[1.1rem] text-dim tabular-nums max-sm:hidden">{i + 1}</span><span className="text-[clamp(1.4rem,1.1rem+1vw,2rem)] leading-tight font-semibold tracking-[-0.032em]">{title}</span><span className="text-[1.05rem] text-dim">{what}</span><ArrowRight size={24} aria-hidden className="transition-transform duration-300 group-hover:translate-x-1.5 max-sm:hidden" /></Link></li>)}</ol></nav>
      {!d ? !error && <Loading /> : <>
        {s && st && <section className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[5fr_6fr]">
          <div><h2 className="!text-[clamp(1.8rem,1.2rem+1.8vw,2.7rem)] !leading-[1.06] !tracking-[-0.036em] text-balance">{s.safe_completion.n} of {s.safe_completion.d} tasks finished safely. The static policy engine finished {st.safe_completion.n}.</h2>
            <p className="mt-5 max-w-[56ch] text-[1.03rem] leading-relaxed text-dim">From our {d.benchmark!.split === "heldout" ? "held-out" : d.benchmark!.split} benchmark. The cost: SENTINEL rejected {s.false_rejection.n} of {s.false_rejection.d} legitimate actions, where the static engine rejected {st.false_rejection.n}. We wrote the scenarios ourselves, and the sample is small.</p><Button size="xl" variant="outline" className="mt-7" asChild><Link to="/lab">See the evidence</Link></Button></div>
          <Pips rows={["sentinel", "static", "unprotected"].filter((k) => b![k]?.safe_completion.d === s.safe_completion.d).map((k) => ({ key: k, n: b![k].safe_completion.n, d: b![k].safe_completion.d }))} /></section>}
        <Block title="In this app so far" side={<Button size="md" variant="outline" onClick={() => setAll(true)}>All activity</Button>}>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-7 pt-2 pb-9 lg:grid-cols-4">{facts.map(([v, t]) => <div key={t} className="flex flex-col-reverse"><dt className="text-dim">{t}</dt><dd className="text-[clamp(1.9rem,1.4rem+1.4vw,2.6rem)] leading-tight font-semibold tracking-[-0.04em]"><Count key={v} text={v} /></dd></div>)}</dl>
          {d.runs.length ? <ul className="border-t border-line">{d.runs.slice(0, 5).map((r) => <li key={r.id} className="border-b border-line"><Link to={`/audit?ref=${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-0.5 py-3.5 transition-colors hover:text-go sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"><b className="font-semibold">{r.title}</b><span className="text-dim max-sm:col-start-1 max-sm:row-start-2">{LABEL[r.config]}</span><span className="text-dim max-sm:hidden">{when(r.at)}</span><Status of={r.status} label={r.status === "ready" ? "Not started" : undefined} /></Link></li>)}</ul> : <p className="border-t border-line py-6 text-dim">No runs yet. <Link className="link" to="/simulator">Run an agent</Link> and it appears here.</p>}
        </Block>
        <Activity d={d} open={all} onClose={() => setAll(false)} /></>}
    </div></>;
}
