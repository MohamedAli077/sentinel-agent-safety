import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { type AuditEvent, type Decision, sentence, useApi, when } from "../api";
import { useMeta } from "../App";
import { Button } from "@/components/ui/button";
import { Drawer, Page } from "../layout";
import { Empty, Loading, Problem, Select, Status } from "../ui";
import { Evidence } from "./Evidence";

const KINDS = ["proposal", "decision", "recovery", "approval", "recheck", "execution", "clarification", "event", "policy", "attack", "benchmark"];
const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Audit() {
  const [params, setParams] = useSearchParams();
  const { meta } = useMeta();
  const who = (id: string) => meta.users.find((u) => u.id === id)?.name ?? sentence(id.replace("-", " "));
  const ref = params.get("ref") ?? "";
  const [q, setQ] = useState(""), [term, setTerm] = useState(""), [kind, setKind] = useState(""), [limit, setLimit] = useState(60);
  const [open, setOpen] = useState(false), [e, setE] = useState<AuditEvent | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, error } = useApi<{ total: number; events: AuditEvent[] }>(`/audit?limit=${limit}&q=${encodeURIComponent(term)}&kind=${kind}&ref=${ref}`);
  return <Page title="Audit trail" lead="Every proposal, decision and change, in order. Confidential values are removed before anything is recorded.">
    <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)]"><label className="text-[0.82rem] font-semibold text-dim">Search<span className="relative mt-1 block"><Search size={17} className="absolute top-1/2 left-4 -translate-y-1/2" aria-hidden /><input className="field !pl-11 font-normal text-ink" value={q} onChange={(x) => setQ(x.target.value)} placeholder="Title, person or run" /></span></label>
      <Select label="Type" value={kind} onChange={setKind} options={[["", "All types"], ...KINDS.map((k): [string, string] => [k, sentence(k)])]} /></div>
    {ref && <p className="mt-5 flex flex-wrap items-center gap-3">Showing only {ref}.<Button variant="outline" size="lg" onClick={() => setParams({})}>Show everything</Button></p>}
    <div className="mt-8"><Problem text={error} />
      {!data ? !error && <Loading /> : !data.events.length ? <Empty title="No records match">Change the search or the type.</Empty> : <>
        <ol className="border-t border-line">{data.events.map((x) => <li key={x.id} className="border-b border-line"><button onClick={() => { setE(x); setOpen(true); }} className="group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-0.5 py-3.5 text-left sm:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,11rem)_auto]">
          <span className="text-[0.92rem] whitespace-nowrap text-dim tabular-nums max-sm:col-span-2">{when(x.at)}</span><span className="min-w-0 break-words"><span className="font-semibold transition-colors group-hover:text-go">{first(x.title)}</span><span className="block text-[0.9rem] text-dim">{sentence(x.kind)}</span></span><span className="text-dim max-sm:hidden">{who(x.actor)}</span><span className="sm:w-[190px]"><Status of={x.state} /></span></button></li>)}</ol>
        <div className="flex items-center justify-between py-5 text-dim"><span>{data.events.length} of {data.total} records</span>{data.events.length < data.total && limit < 200 && <Button size="md" variant="outline" onClick={() => setLimit(200)}>Show more</Button>}</div></>}</div>
    {e && <Drawer open={open} onClose={() => setOpen(false)} title={first(e.title)} note={`${sentence(e.kind)} by ${who(e.actor)}, ${when(e.at)}`} className="space-y-7">
      {e.data.decision ? <Evidence d={e.data.decision as Decision} run={e.ref} /> : <Status of={e.state} />}
        {ref !== e.ref && <Button size="md" variant="outline" onClick={() => { setParams({ ref: e.ref }); setOpen(false); }}>Show everything for {e.ref}</Button>}
        <details open={!e.data.decision}><summary className="cursor-pointer font-semibold">Full record</summary><pre className="mt-3 overflow-auto rounded-[14px] bg-sunk p-4 font-code text-[0.82rem] whitespace-pre-wrap">{JSON.stringify(e.data, null, 2)}</pre></details></Drawer>}
  </Page>;
}
