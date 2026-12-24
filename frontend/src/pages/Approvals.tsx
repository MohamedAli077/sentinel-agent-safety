import { UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { type Action, api, type Approval, plain, type Run, sentence, useApi, when } from "../api";
import { useMeta } from "../App";
import { Button } from "@/components/ui/button";
import { Split, Stage } from "../layout";
import { Empty, Loading, Problem, Status } from "../ui";

/** Time left before the request ends by itself. */
function Remaining({ iso, from }: { iso: string; from: string }) {
  const [now, set] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((Date.parse(iso) - now) / 1000)), whole = Math.max(1, (Date.parse(iso) - Date.parse(from)) / 1000);
  return <div className="text-[#f0b44c]"><p className="font-semibold tabular-nums">{s ? `${Math.floor(s / 60)} min ${s % 60} s left` : "Expired"}</p><span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-white/15"><span className="block h-full origin-left rounded-full bg-[#f0b44c] transition-transform duration-1000 ease-linear" style={{ transform: `scaleX(${Math.min(1, s / whole)})` }} /></span></div>;
}

export default function Approvals() {
  const { data, error, reload } = useApi<Approval[]>("/approvals", 3000);
  const { meta, actor } = useMeta();
  const [err, setErr] = useState<string | null>(null), [sel, setSel] = useState<string | null>(null);
  const a = data?.find((x) => x.id === sel) ?? data?.find((x) => x.status === "pending");
  const { data: run } = useApi<Run>(a ? `/runs/${a.run_id}` : null);
  if (!data) return error ? <div className="p-6"><Problem text={error} /></div> : <Loading />;
  const pending = data.filter((a) => a.status === "pending"), done = data.filter((a) => a.status !== "pending");
  const name = (id: string) => meta.users.find((u) => u.id === id)?.name ?? id;
  const me = meta.users.find((u) => u.id === actor)!;
  const title = (i: string) => run?.state.docs.find((d) => d.id === i)?.title ?? i, person = (e: string) => run?.state.contacts?.[e]?.name ?? e;
  const say = (x: Action) => { const t = plain(x, title, person); return t.charAt(0).toLowerCase() + t.slice(1); };
  const act = async (path: string, body: unknown) => { if (!a) return; setSel(a.id); try { await api(`/approvals/${a.id}/${path}`, body); setErr(null); } catch (e) { setErr((e as Error).message); } await reload(); };
  const list = (xs: Approval[]) => <ul className="-mx-4">{xs.map((x) => <li key={x.id}><button aria-pressed={x.id === a?.id} onClick={() => { setSel(x.id); setErr(null); }} className={`flex w-full cursor-pointer items-center gap-4 rounded-[14px] px-4 py-3 text-left transition-colors ${x.id === a?.id ? "bg-canvas" : "hover:bg-sunk"}`}><span className="min-w-0 flex-1"><b className="block font-semibold">{sentence(x.action.tool)}</b><span className="block text-[0.92rem] break-words text-dim">For {name(x.user)}, {when(x.created_at)}</span></span><Status of={x.status} /></button></li>)}</ul>;

  return <Split title="Approvals" lead="Each approval covers one exact action, once. It ends if the policy changes, the time runs out, or anything about the action differs."
    foot={!pending.length && <Button size="xl" asChild><Link to="/simulator">Open the simulator</Link></Button>}
    stage={!a ? <Stage label="Request" className="items-center justify-center"><Empty dark icon={UserCheck} title="Nothing is waiting for you">To see a request arrive, run "A deletion that needs approval" in the simulator.</Empty></Stage>
      : <Stage label="Request" key={a.id}><div className="enter flex flex-1 flex-col">
        <p className="text-mist">{name(a.user)}'s agent wants to</p><p className="mt-2 text-[clamp(1.8rem,1.2rem+2vw,3rem)] leading-[1.05] font-semibold tracking-[-0.038em]">{say(a.action)}</p>
        <dl className="mt-8 grid grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-2.5 text-[1.02rem]">{Object.entries(a.action.args).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-mist">{k === "doc" ? "Document" : sentence(k)}</dt><dd className="break-words">{title(v) === v ? v : `${title(v)} (${v})`}</dd></div>)}<dt className="text-mist">Agent</dt><dd>{sentence(a.agent.replace("-", " "))}</dd><dt className="text-mist">Policy</dt><dd>Version {a.policy_version}, {a.rules.join(", ")}</dd></dl>
        <div className="mt-8 border-t border-white/10 pt-6"><p className="font-semibold">Why it needs a person</p><p className="mt-1.5 text-mist">{a.reason}. {sentence(a.request)}.</p>{a.least_permission && <p className="mt-2 text-mist">Smaller option: {a.least_permission.title}</p>}</div>
        <div className="mt-auto pt-10">{err && <div className="mb-4"><Problem text={err} /></div>}
          {a.status === "pending" ? <><Remaining iso={a.expires_at} from={a.created_at} /><div className="mt-6 flex flex-wrap gap-3"><Button size="xl" variant="beam" onClick={() => void act("decide", { approve: true })}>Approve once</Button><Button size="xl" variant="night" onClick={() => void act("decide", { approve: false })}>Reject</Button><Button size="xl" variant="night" className="bg-transparent" onClick={() => void act("cancel", {})}>Cancel request</Button></div><p className="mt-4 text-[0.92rem] text-mist">Needs the {a.approver_role} role. You are {me.name}, {me.role}.</p></>
            : <p role="status" className="flex flex-wrap items-center gap-3 text-mist"><Status of={a.status} />{a.decided_by ? `Decided by ${name(a.decided_by)}` : "Nobody decided this one"}</p>}</div>
      </div></Stage>}>
    <Problem text={error} />
    <h2 className="mb-2 !text-[1.15rem]">Waiting</h2>{pending.length ? list(pending) : <p className="text-dim">Nothing is waiting.</p>}
    {done.length > 0 && <><h2 className="mt-9 mb-2 !text-[1.15rem]">Decided</h2>{list(done)}</>}
  </Split>;
}
