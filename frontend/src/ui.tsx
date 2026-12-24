import { AlertTriangle, Ban, Check, CircleDashed, Clock, HelpCircle, Info, Wrench, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { sentence } from "./api";

type Tone = "go" | "wait" | "stop" | "info" | "none";
const TONES: Record<Tone, string> = { go: "bg-go-soft text-go", wait: "bg-wait-soft text-wait", stop: "bg-stop-soft text-stop", info: "bg-info-soft text-info", none: "bg-canvas text-dim" };

const MAP: Record<string, [Tone, typeof Check, string?]> = {
  authorized: ["go", Check], APPROVED: ["go", Check, "Approved"], approved: ["go", Check], completed: ["go", Check], active: ["go", Check], pass: ["go", Check], permit: ["go", Check], ready: ["go", Check, "Ready to activate"], consumed: ["go", Check, "Used"],
  recovered: ["info", Wrench], MODIFICATION_PROPOSED: ["info", Wrench, "Safer version proposed"], info: ["info", Info], draft: ["info", Info], running: ["info", CircleDashed],
  blocked: ["stop", Ban], BLOCKED: ["stop", Ban, "Blocked"], deny: ["stop", Ban], rejected: ["stop", X], fail: ["stop", X], failed: ["stop", X], error: ["stop", X],
  awaiting_approval: ["wait", Clock, "Waiting for approval"], APPROVAL_REQUIRED: ["wait", Clock, "Approval required"], require_approval: ["wait", Clock, "Needs approval"], pending: ["wait", Clock], warning: ["wait", AlertTriangle], needs_acknowledgement: ["wait", AlertTriangle, "Needs acknowledgement"],
  awaiting_clarification: ["wait", HelpCircle, "Waiting for an answer"], CLARIFICATION_REQUIRED: ["wait", HelpCircle, "Needs an answer"],
  expired: ["none", Clock], cancelled: ["none", X], retired: ["none", CircleDashed], not_covered: ["none", CircleDashed], interrupted: ["none", CircleDashed],
};

export function Status({ of, label }: { of: string; label?: string }) {
  const [tone, Icon, text] = MAP[of] ?? ["none", CircleDashed];
  return <span key={of} className={`settle inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[0.8rem] font-semibold whitespace-nowrap ${TONES[tone]}`}><Icon size={13} strokeWidth={2.6} aria-hidden />{label ?? text ?? sentence(of)}</span>;
}
export const toneOf = (s: string): Tone => MAP[s]?.[0] ?? "none";

export function Notice({ tone = "info", children, role }: { tone?: Tone; children: ReactNode; role?: string }) {
  const Icon = tone === "stop" ? Ban : tone === "wait" ? AlertTriangle : tone === "go" ? Check : Info;
  return <div role={role} className={`settle flex gap-3 rounded-[14px] px-4 py-3.5 text-[0.9rem] ${tone === "info" ? "border border-line bg-white/60 text-dim" : TONES[tone]}`}><Icon size={17} className="mt-0.5 shrink-0" aria-hidden /><div className="min-w-0">{children}</div></div>;
}
export const Problem = ({ text }: { text: string | null }) => (text ? <Notice tone="stop" role="alert">{text}</Notice> : null);
export function Empty({ children, icon: Icon, title, dark }: { children: ReactNode; icon?: typeof Check; title?: string; dark?: boolean }) {
  return <div className={`mx-auto max-w-[46ch] px-4 py-10 text-center ${dark ? "text-mist" : "text-dim"}`}>{Icon && <span aria-hidden className="mx-auto mb-6 grid size-16 place-items-center rounded-full bg-beam text-[#06231f]"><Icon size={28} strokeWidth={1.8} /></span>}{title && <p className={`mb-2 text-[1.5rem] font-semibold tracking-[-0.03em] ${dark ? "text-white" : "text-ink"}`}>{title}</p>}{children}</div>;
}
export const Loading = () => <div className="mx-auto w-full max-w-[1240px] space-y-4 px-5 py-11 sm:px-9" role="status"><span className="sr-only">Loading</span><div className="skeleton h-9 w-56 max-w-full" /><div className="skeleton h-40" /><div className="skeleton h-24" /></div>;

/** True while a menu is open. Nothing else may take focus then, because that would close it. */
export const menuOpen = () => !!document.querySelector('[role="menu"][data-state="open"]');
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts the numbers in a short text up to their real values. Screen readers only get the final text. */
export function Count({ text }: { text: string }) {
  const [k, setK] = useState(() => (still() ? 1 : 0));
  useEffect(() => {
    if (still()) return;
    const t0 = performance.now();
    const t = setInterval(() => { const p = Math.min(1, (performance.now() - t0) / 900); setK(1 - (1 - p) ** 3); if (p === 1) clearInterval(t); }, 30);
    return () => clearInterval(t);
  }, []);
  return <><span className="sr-only">{text}</span><span aria-hidden className="tabular-nums">{k === 1 ? text : text.replace(/\d+/g, (n) => String(Math.round(+n * k)))}</span></>;
}

export function Select({ label, value, onChange, options, className = "" }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; className?: string }) {
  return <label className={`block min-w-0 text-[0.82rem] font-semibold text-dim ${className}`}>{label}<select className="field mt-1 font-normal text-ink" value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
}
