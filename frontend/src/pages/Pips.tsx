import { COLOR, LABEL } from "../api";

/** One mark per benchmark task, filled when the task finished safely. */
export default function Pips({ rows, dark }: { rows: { key: string; n: number; d: number }[]; dark?: boolean }) {
  return <ul className="space-y-5">{rows.map((r, k) => <li key={r.key}><p className="mb-2 flex items-baseline justify-between gap-3"><span className={k ? (dark ? "text-mist" : "text-dim") : "font-semibold"}>{LABEL[r.key]}</span><span className={k ? (dark ? "text-mist" : "text-dim") : "font-semibold"}>{r.n} of {r.d}</span></p>
    <span aria-hidden className="flex gap-[3px] sm:gap-1.5">{Array.from({ length: r.d }, (_, i) => <i key={i} className="settle h-6 min-w-0 flex-1 rounded-[4px] [animation-fill-mode:backwards] sm:h-8 sm:rounded-md" style={{ animationDelay: `${0.25 + k * 0.12 + i * 0.022}s`, background: i < r.n ? (dark && r.key === "sentinel" ? "#3fd0b8" : COLOR[r.key]) : "transparent", boxShadow: i < r.n ? "inset 0 1px 0 rgb(255 255 255 / .25)" : `inset 0 0 0 1.5px ${dark ? "#35507a" : "#c9d3df"}` }} />)}</span></li>)}</ul>;
}
