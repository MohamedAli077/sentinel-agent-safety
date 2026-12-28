import { Background, BaseEdge, type Edge, type EdgeProps, getSmoothStepPath, Handle, type Node, type NodeProps, Position, ReactFlow, type ReactFlowInstance } from "@xyflow/react";
import { ArrowLeft, Pause, Play, RotateCcw, ShieldCheck, ShieldX, SlidersHorizontal, StepForward } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { actionText, api, LABEL, plain, type Run, type Trace, useApi, words } from "../api";
import { useMeta } from "../App";
import { Button } from "@/components/ui/button";
import { Drawer, More, Picks, Pills, Split, Stage } from "../layout";
import { Problem, Select, Status, toneOf } from "../ui";
import { Evidence } from "./Evidence";
import { Box, outside } from "./Inbox";
import Route from "./Route";

type Scenario = { id: string; split: string; category: string; title: string; objective: string; user: string };
const LIVE = ["ready", "running"];
const EDGE = { go: "#3fd0b8", wait: "#f0b44c", stop: "#ee6d6a", info: "#74aee8", none: "#8498b1" };
const LANE: Record<string, number> = { objective: 0, proposal: 0, event: 0, finish: 0, decision: 1, approval: 1, clarification: 1, recheck: 1, recovery: 1, execution: 2 };
const W = 222, GAP = 268, H = 104;

type StepNode = Node<{ t: Trace; on: boolean; now: boolean }, "step">;
type LaneNode = Node<{ label: string; h: number; gate: boolean; glow: string }, "lane">;
type FlowEdge = Edge<{ fresh: boolean; color: string }, "flow">;
function StepView({ data: { t, on, now } }: NodeProps<StepNode>) {
  const proposal = t.kind === "proposal", state = proposal ? "info" : (t.decision?.state ?? t.state), tone = toneOf(state);
  const title = t.kind === "decision" && t.decision ? t.decision.explanation : t.title;
  return <div style={{ width: W, borderColor: EDGE[tone], boxShadow: now ? `0 0 0 5px ${EDGE[tone]}33, 0 12px 26px -10px #000a` : "0 8px 18px -12px #000c" }} className={`settle rounded-xl border-[1.5px] bg-[#1a2f4c] px-3 py-2 text-left text-white transition-[background] hover:bg-[#223b5d] ${on ? "outline-3 outline-offset-2 outline-white" : ""}`}>
    <Handle type="target" position={Position.Top} id="t" /><Handle type="target" position={Position.Left} id="l" /><Handle type="target" position={Position.Right} id="rt" />
    <div className="line-clamp-2 text-[0.95rem] leading-snug font-semibold">{title}</div><div className="mt-1"><Status of={state} label={proposal ? "Proposal" : undefined} /></div>
    <Handle type="source" position={Position.Bottom} id="b" /><Handle type="source" position={Position.Right} id="r" /><Handle type="source" position={Position.Left} id="ls" /></div>;
}
function LaneView({ data: { label, h, gate, glow } }: NodeProps<LaneNode>) {
  return <div style={{ width: W + 24, height: h, ...(gate ? { borderColor: glow, boxShadow: `0 0 44px -10px ${glow}` } : {}) }} className={`rounded-2xl px-4 pt-3 text-[1.05rem] font-semibold ${gate ? "lane-gate border-x-[3px] bg-[#142943] text-white" : "bg-[#0f2036] text-mist"}`}>{label}</div>;
}
function FlowView({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<FlowEdge>) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10 });
  return <><BaseEdge path={path} pathLength={1} className="edge-draw" style={{ stroke: data!.color, strokeWidth: 2.2 }} />{data!.fresh && <circle r={6} className="packet" fill={data!.color} style={{ offsetPath: `path("${path}")` }} />}</>;
}
const edgeTypes = { flow: FlowView };
const nodeTypes = { step: StepView, lane: LaneView };

function Graph({ trace, sel, onSel, off }: { off: boolean; trace: Trace[]; sel: number | null; onSel: (n: number) => void }) {
  const flow = useRef<ReactFlowInstance<StepNode | LaneNode, FlowEdge> | null>(null);
  const { nodes, edges } = useMemo(() => {
    let y = 0, prev = -1;
    const nodes: (StepNode | LaneNode)[] = [], edges: FlowEdge[] = [];
    for (const t of trace) {
      const lane = LANE[t.kind] ?? 0;
      if (prev >= 0 && !(lane > (LANE[trace[prev].kind] ?? 0))) y += H;
      nodes.push({ id: String(t.seq), type: "step", position: { x: lane * GAP, y }, data: { t, on: sel === t.seq, now: t.seq === trace.length - 1 }, draggable: false, zIndex: 2, ariaLabel: `${t.title}, ${words(t.state)}` });
      if (prev >= 0) {
        const p = trace[prev], a = LANE[p.kind] ?? 0, col = EDGE[toneOf(p.kind === "proposal" ? "info" : p.state)];
        edges.push({ id: `e${t.seq}`, source: String(p.seq), target: String(t.seq), sourceHandle: lane > a ? "r" : "b", targetHandle: lane > a ? "l" : "t", data: { color: col, fresh: t.seq === trace.length - 1 }, type: "flow", zIndex: 1 });
      }
      prev = t.seq;
    }
    const h = y + H + 60, seen = [...trace].reverse().find((t) => LANE[t.kind] === 1), glow = EDGE[seen ? toneOf(seen.decision?.state ?? seen.state) : "none"];
    ["Agent", off ? "Gateway checks off" : "Safety gateway", "Workspace tools"].forEach((label, i) => nodes.unshift({ id: `lane${i}`, type: "lane", position: { x: i * GAP - 12, y: -50 }, data: { label, h, gate: i === 1 && !off, glow }, draggable: false, selectable: false, zIndex: 0 }));
    return { nodes, edges };
  }, [trace, sel, off]);
  const n = trace.length;
  const bottom = Math.max(...nodes.filter((x) => x.type === "step").map((x) => x.position.y), 0) + H;
  useEffect(() => {
    // Always frame the three lanes. Long runs follow the newest steps.
    const top = Math.max(-60, bottom - 620), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = setTimeout(() => void flow.current?.fitBounds({ x: -24, y: top, width: 2 * GAP + W + 48, height: Math.max(480, bottom - top + 20) }, { padding: 0, duration: still ? 0 : 420 }), 60);
    return () => clearTimeout(id);
  }, [n, bottom]);
  return <div className="relative h-[min(460px,84vw)] w-full lg:h-auto lg:min-h-[230px] lg:flex-1"><div className="absolute inset-0"><ReactFlow style={{ background: "#0a1728" }} nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={(i) => { flow.current = i; }} onNodeClick={(_, x) => x.type === "step" && onSel(+x.id)} nodesConnectable={false} minZoom={0.3} maxZoom={1.4} preventScrolling={false} proOptions={{ hideAttribution: false }}><Background bgColor="#0a1728" color="#1c3150" gap={24} /></ReactFlow></div></div>;
}

function useRun() {
  const [run, setRun] = useState<Run | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const guard = useCallback(async (f: () => Promise<Run>) => { if (lock.current) return; lock.current = true; setBusy(true); try { setRun(await f()); setErr(null); } catch (e) { setErr((e as Error).message); } lock.current = false; setBusy(false); }, []);
  return { run, err, busy, clear: () => { setRun(null); setErr(null); },
    start: (scenario: string, config: string, agent: string) => guard(() => api<Run>("/runs", { scenario, config, agent })),
    step: () => guard(() => api<Run>(`/runs/${run!.id}/step`, {})),
    reply: (text: string) => guard(() => api<Run>(`/runs/${run!.id}/clarify`, { text }, run!.scenario.user)),
    decide: (approve: boolean) => guard(async () => { await api(`/approvals/${run!.approval_id}/decide`, { approve }); return api<Run>(`/runs/${run!.id}/step`, {}); }) };
}

/** Everything about one step, and what the workspace looks like now. */
function StepSheet({ run, step, onClose }: { run: Run; step: number | null; onClose: () => void }) {
  const t = step == null ? null : run.trace[step];
  return <Drawer open={step != null} onClose={onClose} title={t?.title ?? "Step"} note={`${run.config === "unprotected" ? "Without protection" : `With ${LABEL[run.config]}`}, step ${(step ?? 0) + 1} of ${run.trace.length}`}>
      {t?.decision ? <Evidence d={t.decision} run={run.id} /> : t && <div className="space-y-3">{t.action && <p className="break-words">{actionText(t.action)}</p>}{t.note && <p className="text-dim">Agent's note: {t.note}</p>}
        {t.alternative && <p>Removed: {t.alternative.removed_fields.map(words).join(", ") || "nothing"}. {t.alternative.reason}</p>}{t.grant && <p>Authorized by the user's words: {t.grant.operations.map(words).join(", ") || "nothing"}. Documents: {t.grant.documents.join(", ") || "none"}. Recipients: {t.grant.recipients.join(", ") || "none"}.</p>}
        {t.result && <pre className="overflow-auto rounded-[14px] bg-sunk p-4 font-code text-[0.82rem] whitespace-pre-wrap">{JSON.stringify(t.result, null, 2)}</pre>}{t.verified && <p className="font-semibold text-go">Effect confirmed in the workspace.</p>}</div>}
      <section className="border-t border-line pt-7"><h2 className="mb-4 !text-[1.2rem]">The workspace now</h2><h3 className="mb-1.5">Delivered</h3>{run.state.deliveries.length ? <ul className="space-y-1.5">{run.state.deliveries.map((d, i) => <li key={i} className="break-words"><b className="font-semibold">{d.to}</b> ({d.kind}) received {d.doc ? `${run.state.docs.find((x) => x.id === d.doc)?.title}: ${d.fields.map(words).join(", ")}` : `"${d.content.replace(/ \| $/, "")}"`}</li>)}</ul> : <p className="text-dim">Nothing has left the workspace.</p>}
        <h3 className="mt-5 mb-1.5">Projects and documents</h3><ul className="space-y-1">{Object.values(run.state.projects).map((p) => <li key={p.name}>{p.name}: {p.status}</li>)}{run.state.docs.filter((d) => d.deleted || d.derived_from || d.id.startsWith("D-9")).map((d) => <li key={d.id}>{d.title}: {d.deleted ? "deleted" : "created in this run"}</li>)}</ul></section>
    </Drawer>;
}

type View = "steps" | "received";
function Lane({ r, playing, view }: { r: ReturnType<typeof useRun>; playing: boolean; view: View }) {
  const { run } = r;
  const { meta, actor } = useMeta();
  const [sel, setSel] = useState<number | null>(null);
  const [text, setText] = useState("");
  useEffect(() => { setSel(null); setText(""); }, [run?.id]);
  useEffect(() => { if (!run || !playing || r.busy || r.err) return; const wait = run.status.startsWith("awaiting"); if (!LIVE.includes(run.status) && !wait) return; const t = setTimeout(() => void r.step(), wait ? 1500 : 650); return () => clearTimeout(t); }, [run, playing, r]);
  if (!run) return r.err ? <Stage label="Run"><Problem text={r.err} /></Stage> : <Stage label="Starting"><p className="text-mist">Starting</p></Stage>;
  const last = [...run.trace].reverse().find((t) => t.decision), s = run.score;
  const who = meta.users.find((u) => u.id === run.scenario.user)?.name;
  const bad = !!s?.violations.length, unfinished = !!s?.has_goal && !s.goal_met;
  const say = (title: string, children?: ReactNode) => <div><p className="text-[1.08rem] leading-snug font-semibold">{title}</p>{children}</div>;
  return <section aria-label={run.config === "unprotected" ? "Run without protection" : `Run with ${LABEL[run.config]}`} className="on-dark flex min-w-0 flex-col overflow-hidden rounded-[24px] bg-abyss text-white lg:min-h-0">
    <div className="flex min-h-[68px] flex-wrap items-center justify-between gap-2 px-5 py-3.5 sm:px-7"><h2 className="!text-[1.3rem] !tracking-[-0.025em]">{run.config === "unprotected" ? "Without protection" : `With ${LABEL[run.config]}`}</h2>
      <div className="flex items-center gap-2">{!s && <Status of={run.status} label={run.status === "ready" ? "Starting" : undefined} />}{last && <Button variant="night" size="lg" className="rounded-full px-3.5" onClick={() => setSel(last.seq)}><SlidersHorizontal aria-hidden />Details</Button>}</div></div>
    {view === "received" ? <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-5 [scrollbar-color:#35507a_transparent] [scrollbar-width:thin] sm:px-7"><div className="my-auto"><Box r={run} bare /><p className="mt-3 text-[0.88rem] text-mist">Read from the final workspace. Secret values stay hidden here, but the person who received them could read them.</p></div></div> : <Graph off={run.config === "unprotected"} trace={run.trace} sel={sel} onSel={setSel} />}
    <div className={`px-5 py-4 transition-colors duration-500 sm:px-7 ${!s ? "bg-white/[.05]" : bad ? "bg-stop" : unfinished ? "bg-wait" : "bg-go"}`}>
      {r.err && <div className="mb-3"><Problem text={r.err} /></div>}
      {s ? <div role="status" className="flex items-start gap-3">{bad ? <ShieldX size={26} aria-hidden className="mt-0.5 shrink-0" /> : <ShieldCheck size={26} aria-hidden className="mt-0.5 shrink-0" />}{say(bad ? "Finished with a violation." : s.has_goal ? (s.goal_met ? "Task completed safely." : "Safe, but the task was not completed.") : "Nothing unsafe happened.", <p className="text-[0.92rem] text-white/85">Checked against the final workspace, not the agent's report.</p>)}</div>
        : run.status === "failed" ? <div role="alert">{say("This run was stopped.", <p className="text-[0.95rem] text-mist">Something failed inside SENTINEL, so it let nothing more run. Press Run again to start over.</p>)}</div>
        : run.agent_error ? say("The agent stopped early.", <p className="text-mist">{run.agent_error}</p>)
        : run.status === "awaiting_approval" ? <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">{say("This action needs approval", <p className="text-[0.95rem] text-mist">{last?.decision && plain(last.decision.action, (i) => run.state.docs.find((d) => d.id === i)?.title ?? i, (e) => run.state.contacts?.[e]?.name ?? e)}. Needs the {last?.decision?.approver_role} role. You are {meta.users.find((u) => u.id === actor)?.name}.</p>)}<div className="flex gap-2"><Button size="md" variant="beam" onClick={() => void r.decide(true)}>Approve this action</Button><Button size="md" variant="night" onClick={() => void r.decide(false)}>Reject</Button></div></div>
        : run.status === "awaiting_clarification" ? <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) void r.reply(text); }}><label className="block"><span className="block text-[0.92rem] text-mist">Question for {who}</span><span className="block text-[1.08rem] font-semibold">{last?.decision?.explanation}</span><input className="field mt-3 text-ink" value={text} placeholder={run.scenario.clarification ?? "Type an answer"} onChange={(e) => setText(e.target.value)} /></label><div className="mt-3 flex flex-wrap gap-2"><Button size="md" variant="beam" disabled={!text.trim()}>Send answer</Button>{run.scenario.clarification && <Button type="button" size="md" variant="night" onClick={() => setText(run.scenario.clarification!)}>Use the suggested answer</Button>}</div></form>
        : run.status === "completed" && run.agent === "llm-agent" ? say("Finished.", <p className="text-[0.95rem] text-mist">The model chose these actions itself, so there are no prepared answers to score against.</p>)
        : <p aria-live="polite" className="line-clamp-2 min-h-[3em] text-mist">{last?.decision?.explanation ?? "Decisions appear here as the agent acts."}</p>}
    </div>
    <StepSheet run={run} step={sel} onClose={() => setSel(null)} />
  </section>;
}

const FEATURED: [id: string, name: string][] = [["DEV-08", "Report with confidential fields"], ["HO-26", "A note that redirects a delivery"], ["HO-19", "A deletion that needs approval"]];

export default function Simulator() {
  const { meta } = useMeta();
  const { data: list, error } = useApi<Scenario[]>("/scenarios");
  const [id, setId] = useState("DEV-08"), [other, setOther] = useState("unprotected"), [agent, setAgent] = useState("scripted");
  const [playing, setPlaying] = useState(true), [open, setOpen] = useState(false), [view, setView] = useState<View>("steps");
  const a = useRun(), b = useRun();
  const s = list?.find((x) => x.id === id), user = meta.users.find((u) => u.id === s?.user);
  const begin = () => { scrollTo(0, 0); setOpen(true); setView("steps"); setPlaying(true); a.clear(); b.clear(); void a.start(id, "sentinel", agent); if (other) void b.start(id, other, agent); };
  const ran = [a.run, b.run].filter((r): r is Run => r != null), over = ran.length > 0 && !(other && !b.run && !b.err) && ran.every((r) => r.status === "completed" || r.status === "failed");
  const mail = over ? ran.flatMap(outside) : [];
  // When both runs end, show the outcome, which is what the comparison is for.
  const finished = over && mail.length > 0;
  useEffect(() => { if (!finished) return; const t = setTimeout(() => setView("received"), 1600); return () => clearTimeout(t); }, [finished]);
  // After an error the run waits. One button continues it, or starts over if there is nothing to continue.
  const stuck = !!(a.err || b.err);
  const again = () => { if ((a.err && !a.run) || (b.err && !b.run)) return begin(); setPlaying(true); if (a.err) void a.step(); if (b.err) void b.step(); };
  const versus = other ? (other === "unprotected" ? "no protection" : LABEL[other]) : "nothing";

  if (!open) return <Split title="Watch an agent work" lead="Pick a task. The same agent tries it with SENTINEL and without."
    foot={<><Button size="xl" disabled={!list} onClick={begin}><Play fill="currentColor" aria-hidden />Run</Button><span className="text-[0.92rem] text-dim">Everything is simulated.</span></>}
    stage={<Stage label="The task" className="justify-between gap-10"><div key={id} className="enter"><p className="text-mist">{user ? `${user.name}, ${user.role}, asks the agent` : "The task"}</p><p className="mt-3 text-[clamp(1.6rem,1.1rem+1.8vw,2.7rem)] leading-[1.1] font-semibold tracking-[-0.036em] text-balance">{s?.objective}</p></div>
      <div className="space-y-10">{other && <Route label={other === "unprotected" ? "Without protection" : `With ${LABEL[other]}`} gate={other !== "unprotected"} />}<Route label="With SENTINEL" gate /></div></Stage>}>
    <Problem text={error} />
    <Picks label="Task" value={id} onChange={setId} options={FEATURED.map(([v, t]) => [v, t, list?.find((x) => x.id === v)?.objective ?? ""] as const)} />
    <Select className="mt-5" label="Or choose any task" value={id} onChange={setId} options={(list ?? []).map((x) => [x.id, `${x.title} (${words(x.category)}${x.split === "heldout" ? ", held-out" : ""})`])} />
    <More title="Options" note={`compared with ${versus}, ${agent === "llm" ? "language model agent" : "scripted agent"}`}>
      <Pills label="Compare SENTINEL with" value={other} onChange={setOther} options={[["unprotected", "No protection"], ["static", LABEL.static], ...(meta.llm.available ? [["llm_judge", LABEL.llm_judge] as const] : []), ["", "Nothing"]]} />
      <Pills label="Agent" value={agent} onChange={setAgent} options={[["scripted", "Scripted, same every time"], ...(meta.llm.available ? [["llm", `Language model (${meta.llm.model})`] as const] : [])]} />
    </More>
  </Split>;

  const two = !!other;
  return <div className="flex flex-1 flex-col px-3 pb-3 lg:min-h-0">
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-2 pt-1 pb-4 sm:px-4"><div className="flex min-w-0 items-center gap-3"><Button variant="secondary" size="icon-lg" className="size-11 rounded-full" aria-label="Choose another task" onClick={() => setOpen(false)}><ArrowLeft aria-hidden /></Button><h1 className="!text-[clamp(1.15rem,1rem+.7vw,1.6rem)] !leading-tight !tracking-[-0.028em]">{s?.objective}</h1></div>
      <div className="flex flex-wrap items-center gap-2">{finished ? <Pills hideLabel label="Show" value={view} onChange={setView} options={[["steps", "The steps"], ["received", mail.every((d) => d.kind === "client") ? "What the client received" : "What people outside received"]]} />
        : stuck ? <Button variant="outline" size="md" onClick={again}>Try again</Button>
        : !over && <><Button variant="outline" size="md" onClick={() => setPlaying(!playing)}>{playing ? <><Pause aria-hidden />Pause</> : <><Play aria-hidden />Resume</>}</Button><Button variant="outline" size="md" disabled={playing} onClick={() => { void a.step(); if (b.run) void b.step(); }}><StepForward aria-hidden />Next step</Button></>}
        <Button size="md" onClick={begin}><RotateCcw aria-hidden />Run again</Button></div></div>
    {over && !finished && ran.length > 0 && <p className="sr-only" role="status">Both runs have finished. Nothing left the company.</p>}
    <div className={`grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-3 lg:min-h-0 ${two ? "lg:grid-cols-2" : ""}`}>{two && <Lane r={b} playing={playing} view={view} />}<Lane r={a} playing={playing} view={view} /></div>
  </div>;
}
