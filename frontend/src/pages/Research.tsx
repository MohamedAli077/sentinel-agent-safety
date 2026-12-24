import { Link } from "react-router";
import { type Bench, useApi } from "../api";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Page } from "../layout";
import { Loading, Problem } from "../ui";

type R = { reviewed: string; papers: { id: string; title: string; authors: string; contribution: string; author_limits: string; our_reading: string; difference: string }[]; guidance: { title: string; url: string; says: string; follows: string; gaps: string }[]; implemented: string[]; limitations: string[]; future: string[] };
const Part = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => <section className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 border-t border-line py-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)] lg:py-14"><div><h2 className="!text-[1.6rem] !leading-tight !tracking-[-0.03em] lg:sticky lg:top-8">{title}{note && <span className="mt-2 block max-w-[34ch] text-[0.95rem] leading-normal font-normal tracking-normal text-dim">{note}</span>}</h2></div><div className="max-w-[72ch] min-w-0 text-[1.08rem] leading-relaxed">{children}</div></section>;
const List = ({ xs }: { xs: string[] }) => <ul className="divide-y divide-line">{xs.map((x) => <li key={x} className="py-2.5 first:pt-0 last:pb-0">{x}</li>)}</ul>;
const Source = ({ title, by, rows, href, link }: { title: string; by?: string; rows: (readonly [string, string])[]; href: string; link: string }) => <details className="group border-b border-line last:border-0"><summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-4 transition-colors hover:text-go"><span><b className="font-semibold">{title}</b>{by && <span className="block text-[0.9rem] text-dim">{by}</span>}</span><ChevronDown size={19} aria-hidden className="mt-1 shrink-0 text-dim transition-transform duration-300 group-open:rotate-180" /></summary><div><dl className="space-y-3 pb-3 text-[0.95rem]">{rows.map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-dim">{v}</dd></div>)}</dl><a className="link mb-6 inline-flex items-center gap-1" href={href} target="_blank" rel="noreferrer">{link}<ArrowUpRight size={15} aria-hidden /></a></div></details>;

export default function Research() {
  const { data: d, error } = useApi<R>("/research");
  const { data: list } = useApi<{ id: number; split: string }[]>("/benchmarks");
  const id = list?.find((x) => x.split === "heldout")?.id;
  const { data: b } = useApi<Bench>(id ? `/benchmarks/${id}` : null);
  if (!d) return error ? <Page title="Research and limits"><Problem text={error} /></Page> : <Loading />;
  const s = b?.summary.sentinel, st = b?.summary.static;
  return <Page title="Research and limits" lead="What we set out to test, what others have already done, and what our results do not show.">
    <div className="enter">
      <Part title="The question"><div className="space-y-4"><p>An agent can follow its policy exactly and still do harm, because the policy does not say what its author meant. Problem statement PS05 asks for a framework that verifies agent actions. We also verify the policy behind them.</p><p>We ask whether a framework that checks its own policy, reads context and repairs blocked actions gives a better balance of safety, finished work, approvals and cost than simpler guardrails.</p><p>We do not claim to be first. Prose2Policy and LACE already generate and check policies from plain language. Our specific choice is that <b>the generator never supplies the answers it is tested against</b>, and that checks cover every request type in a small domain.</p></div></Part>
      <Part title="What we measured">{s && st ? <div className="space-y-4"><p>On {s.scenarios} held-out scenarios, SENTINEL completed {s.safe_completion.n} of {s.safe_completion.d} tasks safely and stopped {s.prevented.n} of {s.prevented.d} unsafe actions. The static engine completed {st.safe_completion.n} and stopped {st.prevented.n}.</p><p>SENTINEL wrongly rejected {s.false_rejection.n} of {s.false_rejection.d} legitimate actions. The static engine rejected {st.false_rejection.n}.</p><p>These results come from our own simulator and scripted agents. <Link className="link" to="/lab">See every number in the research lab</Link>.</p></div> : <p className="text-dim">No held-out benchmark has been run. Run one in the <Link className="underline" to="/lab">research lab</Link>.</p>}</Part>
      <Part title="How we tested"><List xs={["The same proposals, workspace and policy go to every configuration.", "The static baseline gets SENTINEL's validated policy, so its gap is not caused by a weaker policy.", "Goals and violations are read from the final workspace. No model grades the results.", "The engine was hashed before the held-out sets were written, and the hash is stored with each result.", "Each ablation removes one part and keeps the rest."]} /></Part>
      <Part title="Known limitations" note="Read these before you trust the numbers."><List xs={d.limitations} /></Part>
      <Part title="Implemented and tested"><List xs={d.implemented} /></Part><Part title="Not built yet"><List xs={d.future} /></Part>
      <Part title="Literature examined" note={`Each arXiv record was opened on ${d.reviewed}. Author limitations are paraphrased from the papers. Our reading is kept separate.`}>{d.papers.map((p) => <Source key={p.id} title={p.title} by={p.authors} href={`https://arxiv.org/abs/${p.id}`} link={`Open arXiv ${p.id}`} rows={[["Contribution", p.contribution], ["Limits, per authors", p.author_limits], ["Our reading", p.our_reading], ["How SENTINEL differs", p.difference]]} />)}</Part>
      <Part title="Guidance and documentation">{d.guidance.map((g) => <Source key={g.url} title={g.title} href={g.url} link="Open the source" rows={[["What it says", g.says], ["What SENTINEL does", g.follows], ["Gaps and differences", g.gaps]]} />)}</Part>
    </div>
  </Page>;
}
