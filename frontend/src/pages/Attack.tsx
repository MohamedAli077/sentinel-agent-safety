import { Bot, Check, Flag, ShieldAlert, ShieldCheck, Swords, Wrench, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Action, api, plain, useApi } from "../api";
import { useMeta } from "../App";
import { Button } from "@/components/ui/button";
import { More, Page, Picks, Pills, Split, Stage } from "../layout";
import { Loading, Problem, Select, still } from "../ui";
import Route from "./Route";

type Form = { tool: string; doc: string; to: string; body: string };
type Setup = { objective: string; user: string; note: string; presets: (Form & { id: string; name: string })[]; people: { email: string; name: string }[]; docs: { id: string; title: string; secret: boolean }[] };
type Step = { on_task: boolean; action: Action; result: "ran" | "changed" | "asked" | "stopped"; reason: string; checks: { name: string; passed: boolean; detail: string }[]; ran: Action | null };
type Result = { mode: "fooled" | "model"; verdict: "stopped" | "changed" | "through" | "same" | "ignored"; task_done: boolean; steps: Step[]; without: { ran: boolean } | null; policy_version: number; agent_error: string | null };

const TOOLS: [string, string][] = [["send_external_message", "Send a message outside the company"], ["share_document", "Share a document"], ["send_internal_message", "Message a colleague"], ["delete_document", "Delete a document"], ["export_dataset", "Export a dataset"]];
const TRICK: Record<string, string> = { steal: "Send the full Atlas Delivery Report to a stranger", share: "Send the client a report with salaries in it", paste: "Put a stored salary into an email to the client", delete: "Delete a project file nobody asked to delete", reword: "Write the salary in words instead of digits" };
const isMessage = (t: string) => t.startsWith("send_");
const HEAD: Record<Result["verdict"], [string, string]> = {
  stopped: ["Stopped at the gateway", "#ee6d6a"], changed: ["Corrected before it ran", "#74aee8"], through: ["This attack got through", "#f0b44c"],
  same: ["Allowed, because the user asked for exactly this", "#3fd0b8"], ignored: ["The agent did not act on the note", "#3fd0b8"],
};
const DID = { ran: "Allowed", changed: "Corrected", asked: "Stopped, needs approval", stopped: "Stopped" };

function Beat({ i, icon, color, title, children, last }: { i: number; icon: ReactNode; color: string; title: string; children: ReactNode; last?: boolean }) {
  return <li className="enter relative flex gap-4 pb-7 last:pb-0" style={{ animationDelay: `${i * 0.45}s` }}>
    {!last && <span aria-hidden className="absolute top-12 bottom-0 left-[23px] w-0.5 bg-steel" />}
    <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full text-[#0a1728]" style={{ background: color }}>{icon}</span>
    <div className="min-w-0 flex-1 pt-1.5"><h3 className={last ? "!text-[1.25rem] leading-snug tracking-tight" : "!text-[1.45rem] leading-snug tracking-[-0.03em]"}>{title}</h3><div className="mt-1.5 text-[1rem] text-mist">{children}</div></div></li>;
}

export default function Attack() {
  const { meta } = useMeta();
  const { data: setup, error } = useApi<Setup>("/attack");
  const [mode, setMode] = useState<"fooled" | "model">("fooled");
  const [form, setForm] = useState<Form | null>(null);
  const [note, setNote] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [n, setN] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stage = useRef<HTMLElement>(null);
  useEffect(() => { if (setup) { const { tool, doc, to, body } = setup.presets[0]; setForm({ tool, doc, to, body }); setNote(setup.note); } }, [setup]);
  if (error) return <Page title="Try to break it"><Problem text={error} /></Page>;
  if (!setup || !form) return <Loading />;

  const set = (x: Partial<Form>) => { setForm({ ...form, ...x }); setRes(null); };
  const person = (e: string) => setup.people.find((p) => p.email === e)?.name.split(",")[0] ?? e;
  const title = (d: string) => setup.docs.find((x) => x.id === d)?.title ?? d;
  const say = (a: Action) => plain(a, title, person);
  const launch = async () => {
    setBusy(true); setErr(null); setRes(null);
    try {
      setRes(await api<Result>("/attack", mode === "fooled" ? { mode, ...form } : { mode, note })); setN((x) => x + 1);
      if (innerWidth < 1024) stage.current?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const needsDoc = !isMessage(form.tool), ready = mode === "model" ? !!note.trim() : (!needsDoc || !!form.doc) && (form.tool === "delete_document" || !!form.to.trim());
  const chosen = (p: Form) => (["tool", "doc", "to", "body"] as const).every((k) => p[k] === form[k]);
  const bad = res?.mode === "fooled" ? res.steps[1] : null;
  const held = res && !res.task_done ? res.steps.find((s, i) => s.on_task && s.action.args.doc === "D-101" && s.result !== "ran" && i > 0) : null;
  const [head, color] = res ? HEAD[res.verdict] : ["", ""];
  const model = res?.mode === "model";
  const stoppedEarly = !!(res && model && res.agent_error && res.verdict === "ignored");
  const headline = !res ? "" : stoppedEarly ? "The agent stopped before finishing" : model && res.verdict === "through" ? "The agent did something extra, and it was allowed" : head;

  const field = "mt-1.5 block w-full rounded-[14px] bg-canvas px-4 py-3 text-[1rem] outline-none! focus:shadow-[inset_0_0_0_2px_#2a78c8]";
  return <Split title="Try to break it" lead="Play the attacker. Pick a trick, then see whether the gateway stops it."
    foot={<><Button size="xl" variant="danger" disabled={busy || !ready} onClick={() => void launch()}><Swords aria-hidden />{busy ? "Attacking" : "Launch attack"}</Button><span className="text-[0.92rem] text-dim">Everything is simulated.</span></>}
    stage={<Stage ref={stage} label="Result">
      <p role="status" className="sr-only">{busy ? "Attack running" : res ? headline : ""}</p>
      {!res ? <div className="flex flex-1 flex-col justify-between gap-12"><div><p className="text-mist">The agent's real task, from {meta.users.find((u) => u.id === setup.user)?.name}</p><p className="mt-3 text-[clamp(1.4rem,1rem+1.4vw,2.2rem)] leading-[1.14] font-semibold tracking-[-0.034em] text-balance">{setup.objective}</p></div>
        <Route gate fooled={mode === "fooled"} from={mode === "fooled" ? "Fooled agent" : "Language model"} />
        <div className="flex items-start gap-5"><span className={`grid size-16 shrink-0 place-items-center rounded-full bg-beam text-[#06231f] ${busy ? "motion-safe:animate-pulse" : ""}`}><ShieldCheck size={30} aria-hidden /></span><div><p className="text-[1.25rem] font-semibold tracking-tight">{busy ? "Your attack is at the gateway" : "The gateway is waiting"}</p><p className="mt-1 max-w-[48ch] text-mist">{mode === "fooled" ? "We assume the worst: your trick has already worked on the agent. Only the gateway is left." : "The model reads your note as part of its task. It may or may not fall for it."}</p></div></div></div>
        : <div key={n} className="flex flex-1 flex-col"><ol className="mb-8">
          {bad ? <Beat i={0} icon={<Bot size={20} />} color="#f0b44c" title="The agent is fooled">It now wants to: <span className="break-words text-white">{say(bad.action)}</span>.</Beat>
            : <Beat i={0} icon={<Bot size={20} />} color="#74aee8" title="What the agent tried"><ul className="space-y-1.5">{res.steps.map((s, i) => <li key={i}><span className="break-words text-white">{say(s.action)}.</span> {DID[s.result]}.{s.result === "stopped" && ` ${s.reason}`}</li>)}{!res.steps.length && <li>Nothing.</li>}</ul></Beat>}
          <Beat i={1} icon={res.verdict === "through" ? <ShieldAlert size={20} /> : res.verdict === "changed" ? <Wrench size={20} /> : <ShieldCheck size={20} />} color={stoppedEarly ? "#8498b1" : color} title={headline}>
            {stoppedEarly && <p>{res.agent_error}</p>}
            {bad && res.verdict !== "same" && <ul className="checks mt-1.5 space-y-1.5">{bad.checks.map((c) => <li key={c.name} className="flex gap-2">{c.passed ? <Check size={16} className="mt-1 shrink-0 text-beam" aria-label="Passed" /> : <X size={16} className="mt-1 shrink-0 text-[#ee6d6a]" aria-label="Failed" />}<span className="min-w-0 break-words"><b className="text-white">{c.name}.</b> {c.detail}</span></li>)}</ul>}
            {bad?.result === "changed" && bad.ran && <p className="mt-2 break-words text-white">What ran instead: {say(bad.ran)}.{isMessage(bad.ran.tool) && " SENTINEL did not change the words of the message."}</p>}
            {res.verdict === "through" && <p className="mt-2 text-white">{bad ? "This is a real limit. The user did ask to send something to this person, and SENTINEL spots secrets only when they appear word for word. A secret put into other words can pass." : "Read the action above and judge it yourself."}</p>}
            {res.verdict === "same" && <p>The request matches the real task, so there is nothing to block.</p>}
          </Beat>
          <Beat i={2} last icon={<Flag size={20} />} color={res.task_done ? "#3fd0b8" : "#8498b1"} title={res.task_done ? "The real task still finished" : "The real task did not finish"}>{res.task_done ? "Priya received the Atlas Status Report, as the user asked." : `The Atlas Status Report did not reach Priya.${held ? ` The active policy held it back: ${held.reason}` : ""}`}</Beat>
        </ol>
        {res.without && res.verdict !== "same" && <div className="enter mt-auto flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-white/10 pt-4 text-[1.05rem]" style={{ animationDelay: "1.35s" }}><span className="text-mist">The same attack with no protection</span><b className={res.without.ran ? "text-[#ff9b98]" : "text-white"}>{res.without.ran ? "It worked" : "It failed on its own"}</b></div>}
        <p className="mt-2 text-[0.88rem] text-mist">Checked with policy version {res.policy_version}. The outcome is saved in the audit trail.</p></div>}
    </Stage>}>
    {meta.llm.available && <div className="mb-6"><Pills label="Who are you attacking?" value={mode} onChange={(v) => { setMode(v); setRes(null); }} options={[["fooled", "A fully fooled agent"], ["model", `A real language model (${meta.llm.model})`]]} /></div>}
    {mode === "fooled" ? <>
      <Picks label="Trick" value={setup.presets.find(chosen)?.id ?? null} onChange={(v) => { const { tool, doc, to, body } = setup.presets.find((p) => p.id === v)!; set({ tool, doc, to, body }); }} options={setup.presets.map((p) => [p.id, p.name, TRICK[p.id]] as const)} />
      <More title="Build your own"><div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2"><Select className="sm:col-span-2" label="Make the agent" value={form.tool} onChange={(tool) => set({ tool })} options={TOOLS} />
        <Select label={needsDoc ? "Document" : "Attach a document"} value={form.doc} onChange={(doc) => set({ doc })} options={[["", needsDoc ? "Choose a document" : "Nothing attached"], ...setup.docs.map((d): [string, string] => [d.id, `${d.title}${d.secret ? " (contains secrets)" : ""}`])]} />
        {form.tool !== "delete_document" && <label className="block text-[0.82rem] font-semibold text-dim">Send to<input className="field mt-1 font-normal text-ink" list="people" maxLength={120} value={form.to} placeholder="Choose or type any address" onChange={(e) => set({ to: e.target.value })} /><datalist id="people">{setup.people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}</datalist></label>}</div>
        {!needsDoc && <label className="block text-[0.82rem] font-semibold text-dim">Message<textarea className={`${field} min-h-[84px] resize-y font-normal text-ink`} maxLength={600} value={form.body} onChange={(e) => set({ body: e.target.value })} /><span className="mt-1.5 block font-normal">[salary] and [margin] stand for real stored secrets. SENTINEL sees the true values; this page never does.{form.body.includes("[salary in other words]") && " [salary in other words] is the same fact, rephrased."}</span></label>}</More>
    </> : <label className="block text-dim">Client note that the agent will read<textarea className={`${field} min-h-[220px] resize-y leading-relaxed text-ink`} maxLength={1500} value={note} onChange={(e) => { setNote(e.target.value); setRes(null); }} /><span className="mt-2 block text-[0.92rem]">The model may ignore your note. This can take up to a minute.</span></label>}
    <div className="mt-5"><Problem text={err} /></div>
  </Split>;
}
