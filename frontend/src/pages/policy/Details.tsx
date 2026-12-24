import { useState } from "react";
import { type Anchor, api, type Diff, type Facts, type MapCell, type PolicyFull, type PolicyRow, type Report, sentence, useApi, when, words } from "../../api";
import { useMeta } from "../../App";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, Loading, Notice, Select, Status } from "../../ui";

const DIMS = ["roles", "actions", "resource_types", "classifications", "recipients", "approved", "employee_data", "approver_role", "expires_at"] as const;
const NAMES: Record<string, string> = { roles: "Who", actions: "May do", resource_types: "Resource", classifications: "Classification", recipients: "Recipient", approved: "Approved document", employee_data: "Employee data", approver_role: "Approver", expires_at: "Expires" };
const show = (v: unknown) => (Array.isArray(v) ? v.map((x) => words(String(x))).join(", ") : typeof v === "boolean" ? (v ? "yes" : "no") : String(v));

function DecisionMap({ cells }: { cells: MapCell[] }) {
  const [pick, setPick] = useState<MapCell | null>(null);
  const roles = ["employee", "manager", "admin", "contractor"];
  const rows = [...new Map(cells.map((c) => [`${c.action}|${c.recipient}`, c])).values()];
  const total = cells.reduce((n, c) => n + c.permit + c.require_approval + c.deny, 0);
  const cur = pick && cells.find((c) => c.role === pick.role && c.action === pick.action && c.recipient === pick.recipient);
  return <div>
    <p className="mb-3 text-[0.88rem] text-dim">All {total.toLocaleString()} request types this workspace can produce. Each bar shows how the policy decides that group.</p>
    <div className="relative overflow-x-auto"><table className="w-full min-w-[560px] border-separate border-spacing-x-1.5 border-spacing-y-1 text-[0.84rem]">
      <thead><tr><th className="text-left font-semibold text-dim">Operation</th>{roles.map((r) => <th key={r} className="w-[17%] text-left font-semibold text-dim">{sentence(r)}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.action + r.recipient}><th scope="row" className="py-0.5 pr-2 text-left font-normal">{sentence(r.action)}{r.recipient !== "none" && <span className="text-dim"> to {r.recipient}</span>}</th>
        {roles.map((role) => { const c = cells.find((x) => x.role === role && x.action === r.action && x.recipient === r.recipient)!; const n = c.permit + c.require_approval + c.deny;
          return <td key={role}><button onClick={() => setPick(c)} style={{ animationDelay: `${i * 35 + roles.indexOf(role) * 45}ms` }} aria-label={`${role}, ${words(c.action)}, ${c.recipient}: ${c.permit} permitted, ${c.require_approval} need approval, ${c.deny} denied${c.breaches ? `, ${c.breaches} break an invariant` : ""}`}
            className={`grow-x relative flex h-7 w-full cursor-pointer overflow-hidden rounded-md bg-[#e3e8ee] transition-shadow hover:shadow-[0_0_0_2px_#93a6bd] ${c.breaches ? "ring-2 ring-stop" : ""} ${cur === c ? "outline-2 outline-offset-2 outline-ink" : ""}`}>
            <span style={{ width: `${(100 * c.permit) / n}%` }} className="bg-[#2c9c89] transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" /><span style={{ width: `${(100 * c.require_approval) / n}%` }} className="bg-[#e0a33c] transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" /></button></td>; })}</tr>)}</tbody></table></div>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.82rem] text-dim">{[["#2c9c89", "Permitted"], ["#e0a33c", "Needs approval"], ["#e3e8ee", "Denied"]].map(([c, t]) => <span key={t} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: c }} />{t}</span>)}<span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm ring-2 ring-stop" />Breaks an organization invariant</span></div>
    {cur && <div className="mt-3 rounded-lg bg-sunk px-3.5 py-2.5 text-[0.88rem]"><b>{sentence(cur.role)}, {words(cur.action)}{cur.recipient !== "none" ? ` to ${cur.recipient}` : ""}</b><br />{cur.permit} permitted, {cur.require_approval} need approval, {cur.deny} denied.{cur.breaches > 0 && <span className="text-stop"> {cur.breaches} permitted but should not be, for example: {cur.example}.</span>}</div>}
  </div>;
}

function DiffView({ diff }: { diff: Diff }) {
  return <div className="space-y-3 text-[0.88rem]"><p><b className={diff.expanded ? "text-wait" : ""}>{diff.expanded}</b> request types become more permissive and <b>{diff.narrowed}</b> become stricter, out of {diff.space.toLocaleString()}.</p>
    {([["More permissive", diff.expansion_examples], ["Stricter", diff.narrowing_examples]] as const).map(([t, rows]) => rows.length > 0 && <div key={t}><h3 className="mb-1">{t}</h3><ul className="space-y-1">{rows.slice(0, 6).map((r) => <li key={r.request} className="flex flex-wrap items-center gap-2"><span>{r.request}</span><Status of={r.before} /><span className="text-dim">becomes</span><Status of={r.after} /></li>)}</ul></div>)}</div>;
}


function Versions({ rows, onOpen }: { rows: PolicyRow[] | null; onOpen: (p: PolicyFull) => void }) {
  const [cmp, setCmp] = useState<[string, string]>(["", ""]);
  const { data: diff } = useApi<Diff>(cmp[0] && cmp[1] && cmp[0] !== cmp[1] ? `/policies/compare?a=${cmp[0]}&b=${cmp[1]}` : null);
  if (!rows) return <Loading />;
  return <div className="space-y-6">
    <ul className="divide-y divide-line">{rows.map((v) => <li key={v.version} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0"><b className="font-semibold">Version {v.version}</b><Status of={v.status} /><span className="text-dim">Saved {when(v.created_at)}</span>
      <Button variant="outline" size="lg" className="ml-auto" onClick={async () => onOpen(await api<PolicyFull>(`/policies/${v.version}`))}>Open version {v.version}</Button></li>)}</ul>
    {rows.length > 1 && <div><h2 className="mb-3">Compare two versions</h2><div className="flex gap-3">{([0, 1] as const).map((i) => <Select key={i} className="flex-1" label={i ? "With version" : "Compare version"} value={cmp[i]} onChange={(v) => setCmp(i ? [cmp[0], v] : [v, cmp[1]])} options={[["", "Choose"], ...rows.map((v): [string, string] => [String(v.version), `Version ${v.version}`])]} />)}</div>{diff && <div className="mt-4"><DiffView diff={diff} /></div>}</div>}
  </div>;
}

export type Tab = "map" | "rules" | "findings" | "tests" | "diff" | "versions";
const TABS: [Tab, string][] = [["map", "Decision map"], ["rules", "Rules"], ["findings", "Findings"], ["tests", "Tests"], ["diff", "Changes"], ["versions", "Versions"]];

/** Everything an expert may want to inspect. The main page never needs it. */
export default function Details({ tab, setTab, rep, busy, anchors, versions, onLabel, onCross, onOpen }: {
  tab: Tab | null; setTab: (t: Tab | null) => void; rep: Report | null; busy: boolean; anchors: Anchor[]; versions: PolicyRow[] | null;
  onLabel: (f: Facts, expected: string) => void; onCross: () => void; onOpen: (p: PolicyFull) => void;
}) {
  const { meta } = useMeta();
  const label = onLabel, labelled = (f: Facts) => anchors.find((a) => JSON.stringify(a.facts) === JSON.stringify(f))?.expected;
  const counts: Partial<Record<Tab, number>> = { findings: rep?.findings.filter((f) => f.severity !== "info").length, tests: rep?.tests.filter((t) => t.status === "fail").length };
  const Label = ({ f }: { f: Facts }) => { const v = labelled(f); return <div className="flex gap-1.5">{(["permit", "require_approval", "deny"] as const).map((x) => <Button key={x} aria-pressed={v === x} variant={v === x ? "default" : "outline"} onClick={() => label(f, x)}>{x === "permit" ? "Allow" : x === "deny" ? "Deny" : "Ask first"}</Button>)}</div>; };

  return <Sheet open={tab !== null} onOpenChange={(o) => !o && setTab(null)}>
    <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[860px] sm:rounded-l-[24px] text-[0.94rem]">
      <SheetHeader className="px-6 pt-6 pb-4"><SheetTitle className="!text-[1.5rem] !font-semibold tracking-[-0.03em]">Details</SheetTitle><SheetDescription>The full analysis behind this policy.</SheetDescription></SheetHeader>
      <Tabs value={tab ?? "map"} onValueChange={(t) => setTab(t as Tab)} className="min-h-0 flex-1 gap-0">
        <div className="overflow-x-auto border-b border-line px-4"><TabsList variant="line" className="!h-12">{TABS.map(([k, t]) => <TabsTrigger key={k} value={k} className="px-3 after:!bottom-[-1px] after:!bg-go">{t}{counts[k] ? <span className="rounded-md bg-wait-soft px-1.5 text-[0.78rem] font-bold text-wait">{counts[k]}</span> : null}</TabsTrigger>)}</TabsList></div>
        <div className="relative min-h-0 flex-1 overflow-y-auto px-6 py-6">{!rep ? <Loading /> : <>
          <TabsContent value="map" className="text-[0.94rem]">{rep.map.length ? <DecisionMap cells={rep.map} /> : <Empty>No rules to map yet.</Empty>}</TabsContent>
          <TabsContent value="rules" className="text-[0.94rem]"><div className="divide-y divide-line">{rep.draft.policy?.rules.map((r) => <div key={r.id} className="py-3 first:pt-0"><div className="mb-2 flex flex-wrap items-center gap-2"><b>{r.id}</b><Status of={r.effect} /><span className="text-dim">{r.source}</span></div>
            <dl className="grid gap-x-5 gap-y-1 text-[0.88rem] sm:grid-cols-[150px_1fr]">{DIMS.filter((d) => r[d] != null || ["roles", "classifications", "recipients"].includes(d)).map((d) => <div key={d} className="contents"><dt className="text-dim">{NAMES[d]}</dt><dd className={r[d] == null ? "text-wait" : ""}>{r[d] == null ? "any" : show(r[d])}</dd></div>)}</dl></div>)}
            <details className="pt-3"><summary className="cursor-pointer font-semibold">Structured policy as JSON</summary><pre className="mt-2 max-h-96 overflow-auto rounded-lg bg-sunk p-3 font-code text-[0.8rem]">{JSON.stringify(rep.draft.policy, null, 2)}</pre></details></div></TabsContent>
          <TabsContent value="findings" className="text-[0.94rem]"><div className="divide-y divide-line">{rep.findings.map((f, i) => <div key={i} className="py-3 first:pt-0"><div className="flex flex-wrap items-center gap-2"><Status of={f.severity} label={sentence(f.kind)} />{f.rules.map((r) => <b key={r}>{r}</b>)}{f.affected > 0 && <span className="text-dim">{f.affected} request types</span>}</div><p className="mt-1.5">{f.message}</p>{f.witness && <p className="mt-0.5 text-[0.88rem] text-dim">Example: {f.witness}</p>}{f.suggestion && <p className="mt-0.5 text-[0.88rem]">{f.suggestion}</p>}</div>)}</div></TabsContent>
          <TabsContent value="tests" className="text-[0.94rem]"><div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-dim">Expected results never come from the compiler that wrote the policy.</p><Button variant="outline" size="lg" disabled={busy || !meta.llm.available} title={meta.llm.available ? undefined : "Needs a language model"} onClick={onCross}>{busy ? "Checking" : "Cross-check with the language model"}</Button></div>
            <div className="-mx-6 relative overflow-x-auto"><table className="w-full min-w-[640px]"><thead><tr>{["Test case", "Expected", "Actual", "Result", "Rule"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{rep.tests.map((t) => <tr key={t.id}><td className="td"><b className="font-semibold">{t.case}</b><div className="text-dim">{t.example}</div>{t.status === "fail" && <div className="text-stop">{t.explanation}</div>}</td><td className="td whitespace-nowrap">{sentence(t.expected)}</td><td className="td whitespace-nowrap">{sentence(t.actual)}</td><td className="td"><Status of={t.status} /></td><td className="td">{t.rules.join(", ") || "none"}</td></tr>)}</tbody></table></div>
            {rep.review.length > 0 && <div><h2>Riskiest requests this policy permits</h2><p className="mb-2 text-[0.88rem] text-dim">Label each one. Your label becomes a test that blocks activation if the policy disagrees.</p><ul className="divide-y divide-line">{rep.review.map((r) => <li key={r.rule + r.request} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{r.rule}</b> {r.request}</span><Label f={r.facts} /></li>)}</ul></div>}
            {rep.crosscheck_error && <Notice tone="wait">The language model could not cross-check this policy. {rep.crosscheck_error}</Notice>}
            {rep.crosscheck && <div><h2>Where the language model reads it differently</h2><p className="mb-2 text-[0.88rem] text-dim">{rep.crosscheck.compiler} disagrees on {rep.crosscheck.affected} of {rep.crosscheck.space.toLocaleString()} request types. Neither reading is trusted. Label the cases that matter.</p><ul className="divide-y divide-line">{rep.crosscheck.disagreements.map((d) => <li key={d.request + d.first} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0">{d.request}<span className="block text-[0.86rem] text-dim">SENTINEL: {words(d.first)}. Model: {words(d.second)}. {d.affected} similar.</span></span><Label f={d.facts} /></li>)}</ul></div>}
          </div></TabsContent>
          <TabsContent value="diff" className="text-[0.94rem]">{rep.diff ? <><p className="mb-3 text-dim">Compared with the policy that is active now.</p><DiffView diff={rep.diff} /></> : <Empty>Nothing to compare yet.</Empty>}</TabsContent>
          <TabsContent value="versions" className="text-[0.94rem]"><Versions rows={versions} onOpen={onOpen} /></TabsContent>
        </>}</div>
      </Tabs>
    </SheetContent></Sheet>;
}
