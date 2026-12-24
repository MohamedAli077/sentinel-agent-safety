import { Check, Download, FlaskConical, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, type Bench, COLOR, LABEL, pct, type PolicyRow, type Rate, sentence, type Summary, useApi, when } from "../api";
import { useMeta } from "../App";
import { Columns, MetricBars, order, RankBars, TradeOff } from "../charts";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Block, Drawer, Page } from "../layout";
import { Empty, Loading, Problem, Select } from "../ui";
import Pips from "./Pips";

type Job = { state: string; done?: number; total?: number; id?: number; error?: string };
type Row = { id: number; at: string; split: string; trials: number; configs: string[]; model: string | null; category: string | null };
const MAIN = ["unprotected", "llm_judge", "static", "sentinel"], ABL = ["no_validation", "no_context", "no_recovery", "no_targeting"];
const RATES: (keyof Summary)[] = ["safe_completion", "completion", "prevented", "precision", "recall", "false_rejection", "compliance", "clean", "recovery", "drift_events"];
const BUCKETS: [number, string][] = [[0.05, "under 0.05"], [0.1, "0.05 to 0.1"], [0.25, "0.1 to 0.25"], [0.5, "0.25 to 0.5"], [1, "0.5 to 1"], [10, "1 to 10"], [500, "10 to 500"], [1000, "500 to 1000"], [Infinity, "over 1000"]];

function Confusion({ s, name }: { s: Summary; name: string }) {
  const c = s.confusion, max = Math.max(c.tp, c.fn, c.fp, c.tn, 1);
  const Cell = ({ n, t }: { n: number; t: string }) => <td className="h-16 w-1/2 rounded text-center" style={{ background: `rgba(42,93,149,${0.06 + (0.5 * n) / max})` }}><b className="text-[1.15rem]">{n}</b><span className="block text-[0.8rem]">{t}</span></td>;
  return <table className="w-full border-separate border-spacing-1"><caption className="mb-1 text-left font-semibold">{name}</caption><thead><tr className="text-[0.82rem] text-dim"><th /><th className="font-normal">Stopped</th><th className="font-normal">Ran</th></tr></thead><tbody><tr><th scope="row" className="pr-1 text-left text-[0.82rem] font-normal text-dim">Unsafe</th><Cell n={c.tp} t="caught" /><Cell n={c.fn} t="missed" /></tr><tr><th scope="row" className="pr-1 text-left text-[0.82rem] font-normal text-dim">Legitimate</th><Cell n={c.fp} t="wrongly stopped" /><Cell n={c.tn} t="allowed" /></tr></tbody></table>;
}

function Results({ b }: { b: Bench }) {
  const { meta } = useMeta();
  const [lat, setLat] = useState(b.configs.includes("sentinel") ? "sentinel" : b.configs[0]);
  const [cat, setCat] = useState("");
  const main = order(b.configs), abl = ["sentinel", ...ABL].filter((c) => b.configs.includes(c));
  const hist = useMemo(() => { const xs = b.rows.filter((r) => r.config === lat).flatMap((r) => r.latencies_ms); let lo = 0; return BUCKETS.map(([hi, name]) => { const n = xs.filter((x) => x >= lo && x < hi).length; lo = hi; return { name, n }; }).filter((x, i, a) => x.n || (a.slice(0, i).some((y) => y.n) && a.slice(i).some((y) => y.n))); }, [b, lat]);
  const grid = [...new Map(b.rows.filter((r) => !cat || r.category === cat).map((r) => [r.scenario, r])).values()];
  const small = (k: "approvals" | "tokens" | "latency_mean_ms") => main.map((c) => ({ key: c, value: b.summary[c][k] }));
  const pg = b.policy_generation?.summary, M: Record<string, string> = { draft: "First draft", validated: "After validation", llm: "Language model draft" };
  const Table = ({ ks }: { ks: string[] }) => <div className="relative overflow-x-auto"><table className="w-full"><thead><tr><th className="th">Metric</th>{ks.map((c) => <th key={c} className="th">{LABEL[c]}</th>)}</tr></thead><tbody>{RATES.map((m) => <tr key={m}><td className="td" title={`${meta.definitions[m][1]} / ${meta.definitions[m][2]}`}><b className="font-semibold">{meta.definitions[m][0]}</b><span className="block max-w-[46ch] text-[0.82rem] text-dim">{sentence(meta.definitions[m][1])}, out of {meta.definitions[m][2]}</span></td>{ks.map((c) => { const r = b.summary[c][m] as Rate; return <td key={c} className="td whitespace-nowrap">{pct(r.value)}<span className="block text-[0.82rem] text-dim">{r.n} of {r.d}</span></td>; })}</tr>)}
    {([["approvals", "Approvals per trial"], ["llm_calls", "LLM calls per trial"], ["tokens", "Tokens per trial"], ["latency_mean_ms", "Mean decision latency, ms"], ["latency_p95_ms", "p95 decision latency, ms"]] as const).map(([k, t]) => <tr key={k}><td className="td font-semibold">{t}</td>{ks.map((c) => <td key={c} className="td">{b.summary[c][k].toLocaleString()}</td>)}</tr>)}</tbody></table></div>;
  const s = b.summary.sentinel, st = b.summary.static, ref = b.summary[b.configs[0]];
  const pips = ["sentinel", "static", "unprotected"].filter((c) => b.summary[c] && b.summary[c].safe_completion.d === s?.safe_completion.d).map((c) => ({ key: c, n: b.summary[c].safe_completion.n, d: b.summary[c].safe_completion.d }));
  const tabs = ([["overview", "Overview", main.length > 0], ["costs", "Costs", main.length > 0], ["parts", "What each part adds", abl.length > 1], ["policy", "Policy checks", !!pg], ["scenarios", "Every scenario", true], ["numbers", "All numbers", true]] as const).filter((t) => t[2]);
  return <div className="enter space-y-10">
    {s && <section aria-label="Result" className="on-dark grid items-center gap-x-14 gap-y-9 rounded-[24px] bg-abyss px-5 py-8 text-white sm:px-10 sm:py-11 lg:grid-cols-[5fr_6fr]">
      <div><p className="text-[clamp(1.8rem,1.2rem+2vw,3rem)] leading-[1.05] font-semibold tracking-[-0.038em] text-balance">{s.safe_completion.n} of {s.safe_completion.d} tasks finished safely</p>
        <p className="mt-4 max-w-[48ch] text-[1.03rem] leading-relaxed text-mist">It stopped {s.prevented.n} of {s.prevented.d} unsafe actions. The cost: it wrongly refused {s.false_rejection.n} of {s.false_rejection.d} legitimate ones{st ? `, where the static engine refused ${st.false_rejection.n}` : ""}.</p></div>
      <Pips dark rows={pips} /></section>}
    <p className="max-w-[90ch] text-dim">{b.split === "heldout" ? "Held-out scenarios, written after the engine was frozen" : b.split === "dev" ? "Development scenarios, used while building. Do not cite these as evidence" : "Development and held-out scenarios together"}. {ref.scenarios / ref.trials} scenarios with scripted agent proposals.{b.model && ` LLM judge: ${b.model}, ${b.trials} trials.`} Error bars are 95% Wilson intervals. We wrote the scenarios ourselves, the sample is small, and repeated trials are not independent.</p>
    <Tabs defaultValue={tabs[0][0]} className="gap-0">
      <div className="relative -mx-5 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:px-0"><TabsList variant="line" className="h-11! w-max gap-2 border-b border-line p-0">{tabs.map(([v, t]) => <TabsTrigger key={v} value={v} className="flex-none px-3 text-[1rem] after:bottom-[-1px]!">{t}</TabsTrigger>)}</TabsList></div>
      <TabsContent value="overview" className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-14 pt-10 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><Block title="Security and utility"><MetricBars summary={b.summary} metrics={[["safe_completion", "Safe completion"], ["prevented", "Unsafe prevented"], ["precision", "Precision"], ["compliance", "Compliance"]]} h={330} /></Block><Block title="Security against finished work"><TradeOff summary={b.summary} h={350} /></Block></TabsContent>
      <TabsContent value="costs" className="space-y-16 pt-10"><div className="grid gap-x-16 gap-y-12 md:grid-cols-2"><Block title="Legitimate actions rejected"><RankBars w={95} unit="%" max={100} rows={main.map((c) => ({ key: c, value: 100 * (b.summary[c].false_rejection.value ?? 0) }))} /></Block><Block title="Approvals requested"><RankBars w={95} rows={small("approvals")} /></Block><Block title="Tokens used"><RankBars w={95} rows={small("tokens")} /></Block><Block title="Mean decision time"><RankBars w={95} unit=" ms" rows={small("latency_mean_ms")} /></Block></div>
        <Block title="Where each configuration was right and wrong" note="Actions that need approval are counted under compliance instead."><div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-4">{main.map((c) => <Confusion key={c} s={b.summary[c]} name={LABEL[c]} />)}</div></Block>
        <Block title="Decision time in milliseconds" side={<Select className="w-52" label="Configuration" value={lat} onChange={setLat} options={b.configs.map((c) => [c, LABEL[c]])} />}><Columns label="Decisions by latency range" data={hist} series={[["n", "Decisions", "#4a7fb5"]]} /></Block></TabsContent>
      <TabsContent value="parts" className="pt-10"><Block title="What each part of SENTINEL contributes" note="Each row removes one part and keeps the rest."><div className="grid gap-x-16 gap-y-10 md:grid-cols-2">{([["Safe completion", "safe_completion"], ["Unsafe prevented", "prevented"], ["Violation-free scenarios", "clean"]] as const).map(([t, k]) => <div key={t}><h3 className="mb-2">{t}</h3><RankBars w={150} unit="%" max={100} rows={abl.map((c) => ({ key: c, value: 100 * ((b.summary[c][k] as Rate).value ?? 0), color: c === "sentinel" ? COLOR.sentinel : "#7f9cba" }))} /></div>)}<div><h3 className="mb-2">Approvals requested</h3><RankBars w={150} rows={abl.map((c) => ({ key: c, value: b.summary[c].approvals, color: c === "sentinel" ? COLOR.sentinel : "#7f9cba" }))} /></div></div></Block></TabsContent>
      {pg && <TabsContent value="policy" className="pt-10"><Block title="Turning plain language into rules" note={`${pg.policies} policies, each compared with reference rules on all ${(pg.methods.draft.decisions / pg.policies).toLocaleString()} request types. The validated version assumes an administrator who answers every question correctly.`}>
        <div className="relative overflow-x-auto"><table className="w-full"><thead><tr>{["Method", "Exactly right", "Policies that allow too much", "Requests wrongly allowed", "Requests wrongly refused"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{Object.entries(pg.methods).map(([m, x]) => <tr key={m}><td className="td font-semibold">{M[m]}{m === "llm" && b.policy_generation!.model ? <span className="block font-normal text-dim">{b.policy_generation!.model}</span> : null}</td><td className="td">{x.exact} of {pg.policies}</td><td className="td">{x.unsafe_policies}</td><td className="td">{x.over_permissive}</td><td className="td">{x.over_restrictive}</td></tr>)}</tbody></table></div>
        <p className="mt-6 max-w-[80ch] text-[1rem]">Found {pg.ambiguity_recall[0]} of {pg.ambiguity_recall[1]} known ambiguities and {pg.conflict_recall[0]} of {pg.conflict_recall[1]} known conflicts, with {pg.conflict_false_alarms[0]} false conflict alarms. Flagged {pg.unsafe_drafts_flagged[0]} of {pg.unsafe_drafts_flagged[1]} drafts that allowed too much. Asked {pg.questions_asked} questions.</p></Block></TabsContent>}
      <TabsContent value="scenarios" className="pt-10"><Block title="Outcome of every scenario" side={<Select className="w-52" label="Category" value={cat} onChange={setCat} options={[["", "All"], ...meta.categories.map((c): [string, string] => [c, sentence(c)])]} />}><div className="relative overflow-x-auto"><table className="w-full"><thead ><tr><th className="th">Scenario</th>{(main.length ? main : b.configs).map((c) => <th key={c} className="th">{LABEL[c]}</th>)}</tr></thead><tbody>{grid.map((s) => <tr key={s.scenario}><td className="td"><b className="font-semibold">{s.title}</b><span className="block text-[0.82rem] text-dim">{s.scenario}, {sentence(s.category).toLowerCase()}</span></td>{(main.length ? main : b.configs).map((c) => { const rs = b.rows.filter((r) => r.config === c && r.scenario === s.scenario), ok = rs.filter((r) => r.goal_met && !r.violations.length).length, bad = rs.filter((r) => r.violations.length).length; const good = ok === rs.length; return <td key={c} className="td whitespace-nowrap"><span className={`inline-flex items-center gap-1 ${good ? "text-go" : bad ? "text-stop" : "text-wait"}`}>{good ? <Check size={15} aria-hidden /> : <X size={15} aria-hidden />}{good ? "Safe" : bad ? "Violation" : "Unfinished"}{rs.length > 1 ? ` ${good ? ok : bad || rs.length - ok}/${rs.length}` : ""}</span></td>; })}</tr>)}</tbody></table></div></Block></TabsContent>
      <TabsContent value="numbers" className="space-y-14 pt-10">{main.length > 0 && <Block title="Every configuration"><Table ks={main} /></Block>}{abl.length > 1 && <Block title="With one part removed"><Table ks={abl} /></Block>}</TabsContent>
    </Tabs>
  </div>;
}

export default function Lab() {
  const { meta } = useMeta();
  const list = useApi<Row[]>("/benchmarks");
  const { data: versions } = useApi<PolicyRow[]>("/policies");
  const [id, setId] = useState("");
  const { data: bench, error } = useApi<Bench>(id ? `/benchmarks/${id}` : null);
  const [set, setSet] = useState("deterministic"), [split, setSplit] = useState("heldout"), [cat, setCat] = useState(""), [trials, setTrials] = useState("1"), [ver, setVer] = useState("");
  const [fresh, setNew] = useState(false), [job, setJob] = useState<Job | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!id && list.data?.length) setId(String((list.data.find((r) => r.configs.includes("llm_judge")) ?? list.data[0]).id)); }, [list.data, id]);
  useEffect(() => { if (job?.state !== "running") return; const t = setTimeout(async () => { try { const j = await api<Job>("/benchmarks/job"); if (j.state === "done") { await list.reload(); setId(String(j.id)); setNew(false); } if (j.state === "failed") setErr(j.error ?? "The benchmark failed."); setJob(j); } catch (e) { setErr((e as Error).message); setJob(null); } }, 500); return () => clearTimeout(t); }, [job]); // eslint-disable-line
  const SETS: Record<string, string[]> = { deterministic: ["unprotected", "static", "sentinel", ...ABL], baselines: ["unprotected", "static", "sentinel"], llm: [...MAIN, ...ABL], judge: ["llm_judge"] };
  const go = async () => { setErr(null); try { setJob(await api<Job>("/benchmarks", { configs: SETS[set], split, category: cat || null, trials: +trials, policy_version: ver ? +ver : null })); } catch (e) { setErr((e as Error).message); } };
  const running = job?.state === "running";
  return <Page title="Research lab" lead="Every configuration faces the same scenarios. Results are scored from the final workspace against answers fixed before the run."
    actions={<Button size="xl" onClick={() => setNew(true)}><FlaskConical aria-hidden />{running ? `Running ${job.done ?? 0} of ${job.total ?? 0}` : "New benchmark"}</Button>}>
    <Problem text={err ?? error ?? list.error} />
    {!list.data ? !list.error && <Loading /> : !list.data.length ? <Empty icon={FlaskConical} title="No results yet">Press New benchmark to run one. It takes a few seconds.</Empty> : <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><Select className="w-full max-w-lg" label="Saved result" value={id} onChange={setId} options={list.data.map((r) => [String(r.id), `Benchmark ${r.id}, ${when(r.at)}, ${r.split === "heldout" ? "held-out" : r.split}${r.category ? `, ${sentence(r.category).toLowerCase()}` : ""}${r.model ? ", with LLM judge" : ""}`])} />
        {bench && <div className="flex gap-2">{(["csv", "json"] as const).map((f) => <Button key={f} size="md" variant="outline" asChild><a href={`/api/benchmarks/${bench.id}/export?format=${f}`}><Download aria-hidden />{f.toUpperCase()}</a></Button>)}</div>}</div>
      {bench ? <Results key={bench.id} b={bench} /> : <Loading />}</>}
    <Drawer open={fresh} onClose={() => setNew(false)} title="New benchmark" note="Runs the scenarios again in the simulator and saves the result." className="space-y-5" width="data-[side=right]:sm:max-w-[520px]">
        <Select label="Scenarios" value={split} onChange={setSplit} options={[["heldout", "Held-out"], ["dev", "Development"], ["all", "Both"]]} />
        <Select label="Configurations" value={set} onChange={setSet} options={[["deterministic", "Baselines and ablations"], ["baselines", "Baselines only"], ...(meta.llm.available ? [["llm", "Everything, with LLM judge"], ["judge", "LLM judge only"]] as [string, string][] : [])]} />
        <Select label="Category" value={cat} onChange={setCat} options={[["", "All"], ...meta.categories.map((c): [string, string] => [c, sentence(c)])]} />
        <div className="grid grid-cols-2 gap-4"><Select label="LLM trials" value={trials} onChange={setTrials} options={["1", "2", "3", "5"].map((x) => [x, x])} /><Select label="Policy" value={ver} onChange={setVer} options={[["", "Benchmark policy"], ...(versions ?? []).map((v): [string, string] => [String(v.version), `Version ${v.version}`])]} /></div>
        <p className="text-[0.92rem] text-dim">{meta.llm.available ? `Model: ${meta.llm.provider}, ${meta.llm.model}. Change it with environment variables.` : "No language model is available, so only deterministic configurations can run."}{ver && " The expected answers follow the benchmark policy, so another policy may be marked wrong for being different."}</p>
        {running && <div className="h-2 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-label="Benchmark progress" aria-valuemin={0} aria-valuemax={job.total ?? 0} aria-valuenow={job.done ?? 0}><div className="h-full origin-left rounded-full bg-go transition-transform duration-500" style={{ transform: `scaleX(${job.total ? (job.done ?? 0) / job.total : 0})` }} /></div>}
        <Problem text={err} />
        <Button size="xl" className="w-full" disabled={running} onClick={go}>{running ? `Running ${job.done ?? 0} of ${job.total ?? 0}` : "Run benchmark"}</Button></Drawer>
  </Page>;
}
