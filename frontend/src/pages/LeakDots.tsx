import { useMemo, useRef } from "react";

const S = 10;
const KIND: Record<string, [string, number]> = { x: ["#ff7a76", 5.6], p: ["#3fd0b8", 4], a: ["#f0b44c", 3.4], d: ["#2f4a6d", 2.2] };

/** One dot per request type, always in the same place, so a change to the policy visibly changes the dots it affects. */
export function DotMap({ codes, cols = 48, className = "w-full" }: { codes: string; cols?: number; className?: string }) {
  const at = (i: number) => [(i % cols) * S + S, Math.floor(i / cols) * S + S] as const;
  const total = codes.length, count = (k: string) => codes.split(k).length - 1;
  // Dots that were ever allowed stay mounted, so they can fade to "refused" instead of vanishing.
  const seen = useRef(new Set<number>());
  [...codes].forEach((c, i) => { if (c !== "d") seen.current.add(i); });
  const base = useMemo(() => Array.from({ length: total }, (_, i) => `M${at(i).join(" ")}h0`).join(""), [total, cols]); // eslint-disable-line
  const live = [...seen.current].filter((i) => i < total).sort((a, b) => Number(codes[a] === "x") - Number(codes[b] === "x") || a - b);
  return <svg viewBox={`0 0 ${cols * S + S} ${Math.ceil(total / cols) * S + S}`} className={className} role="img" aria-label={`${total} request types: ${count("x")} dangerous and allowed, ${count("p")} allowed, ${count("a")} need approval, ${count("d")} refused`}>
        <path d={base} stroke={KIND.d[0]} strokeWidth={KIND.d[1] * 2} strokeLinecap="round" />
        {live.map((i) => { const [cx, cy] = at(i), [fill, r] = KIND[codes[i]]; return <g key={i}>{codes[i] === "x" && <circle cx={cx} cy={cy} r={9.5} fill="none" stroke="#ff7a76" strokeOpacity={0.55} strokeWidth={1.5} className="settle [transform-box:fill-box] [transform-origin:center]" />}<circle cx={cx} cy={cy} style={{ fill, r: `${r}px`, transition: "fill .7s, r .7s cubic-bezier(.2,.8,.2,1)" }} /></g>; })}
      </svg>;
}
