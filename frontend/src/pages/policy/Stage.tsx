import { Check, ShieldAlert, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { sentence } from "../../api";
import type { Dots } from "../../api";
import { Loading, still } from "../../ui";
import { DotMap } from "../LeakDots";

/** "employee: share document (approved report) to client recipient" becomes a title and who sends it to whom. */
function read(request: string): [what: string, who: string] {
  const m = /^(\w+): (.+?) \((.+)\)(?: to (\w+) recipient)?$/.exec(request);
  return m ? [sentence(m[3]), m[4] ? `${sentence(m[1])} to ${m[4]}` : `${sentence(m[1])}, ${m[2]}`] : [sentence(request), ""];
}
const KEY = [["x", "#ff7a76", "dangerous"], ["p", "#3fd0b8", "allowed"], ["a", "#f0b44c", "ask first"], ["d", "#4a6a93", "refused"]] as const;
const SHOWN = 3;

/** The live picture of the policy: one dot for every kind of request an agent can make. */
export default function Stage({ dots, scan, stale, onDetails, onMap }: { dots: Dots | null; scan: number; stale: boolean; onDetails: () => void; onMap: () => void }) {
  if (!dots) return <section aria-label="Live leak check" className="rounded-[24px] bg-abyss max-lg:mx-3"><Loading /></section>;
  const { codes, dangerous } = dots, count = (k: string) => codes.split(k).length - 1, x = count("x");
  return <section aria-label="Live leak check" className="on-dark flex min-h-0 min-w-0 flex-col overflow-y-auto [scrollbar-color:#35507a_transparent] [scrollbar-width:thin] rounded-[24px] bg-abyss px-5 py-5 text-white max-lg:mx-3 sm:px-9 sm:py-8">
    <div className="flex items-start justify-between gap-4">
      <div role="status" className="min-w-0"><motion.p key={x} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }} className="flex max-w-[13em] items-start gap-3 text-[clamp(1.35rem,1rem+1.3vw,2.1rem)] leading-[1.08] font-semibold tracking-[-0.034em] text-balance">
        {x ? <ShieldAlert aria-hidden className="mt-[0.08em] size-[1em] shrink-0 text-[#ff7a76]" /> : <ShieldCheck aria-hidden className="mt-[0.08em] size-[1em] shrink-0 text-beam" />}{x ? `${x} dangerous request${x > 1 ? "s" : ""} would be allowed` : "No dangerous request is allowed"}</motion.p></div>
      <button onClick={onDetails} className="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-white/[.09] px-4 text-[0.9rem] font-semibold transition-colors hover:bg-white/[.17]"><SlidersHorizontal size={16} aria-hidden />Details</button></div>
    <p className="mt-2 text-[0.95rem] text-mist">{stale ? "You changed the rules. Check them to update this picture." : `Each dot is one kind of request your agent could make. All ${codes.length.toLocaleString()} were checked.`}</p>

    <div className={`relative my-4 min-h-0 flex-1 overflow-hidden transition-opacity duration-300 sm:my-6 lg:min-h-[180px] ${stale ? "opacity-35" : ""}`}>
      <DotMap codes={codes} cols={50} className="h-full w-full" />
      {scan > 0 && !still() && <motion.span key={scan} aria-hidden initial={{ x: "-100%", opacity: 1 }} animate={{ x: "0%", opacity: [1, 1, 0] }} transition={{ duration: 1.1, ease: "easeInOut" }} className="pointer-events-none absolute inset-0 border-r-2 border-beam bg-gradient-to-l from-beam/25 to-transparent to-30%" />}</div>

    <div className="max-lg:hidden lg:min-h-[139px]"><ul><AnimatePresence initial={false}>{dangerous.slice(0, SHOWN).map((d) => { const [what, who] = read(d); return <motion.li key={d} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, x: 24 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }} className="overflow-hidden"><div className="flex items-baseline gap-3 border-t border-white/10 py-2.5"><i aria-hidden className="size-2 shrink-0 translate-y-[-1px] rounded-full bg-[#ff7a76]" /><span className="min-w-0 flex-1">{what}</span><span className="text-right text-[0.88rem] text-mist">{who}</span></div></motion.li>; })}</AnimatePresence></ul>
      {!x && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45, duration: 0.5 }} className="flex items-center gap-3 border-t border-white/10 py-2.5"><Check size={18} aria-hidden className="shrink-0 text-beam" />Every organization safety rule holds for every kind of request.</motion.p>}</div>
    {x > SHOWN && <button onClick={onMap} className="self-start pb-3 text-[0.9rem] font-semibold text-beam hover:underline max-lg:hidden">{(x - SHOWN).toLocaleString()} more like these</button>}
    <ul className="flex flex-wrap gap-x-5 gap-y-1 border-t border-white/10 pt-3.5 text-[0.88rem] text-mist">{KEY.map(([k, c, t]) => <li key={k} className="flex items-center gap-2"><i aria-hidden className="size-2.5 rounded-full" style={{ background: c }} /><span><b className="font-semibold text-white">{count(k).toLocaleString()}</b> {t}</span></li>)}</ul>
  </section>;
}
