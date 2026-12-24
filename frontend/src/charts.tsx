import { Bar, BarChart, CartesianGrid, ErrorBar, LabelList, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { COLOR, LABEL, pct, type Rate, type Summary } from "./api";

const AX = { fontSize: 12.5, fill: "#54637a" };
const tip = { contentStyle: { borderRadius: 8, border: "1px solid #d5dce5", fontSize: 13 }, cursor: { fill: "rgba(18,35,58,.05)" } };
/** Metric names take one line per word, so they never run into each other on a phone. */
const Tick = ({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value: string } }) => <text x={x} y={y} textAnchor="middle" {...AX}>{payload?.value.split(" ").map((w, i) => <tspan key={w} x={x} dy={i ? 15 : 12}>{w}</tspan>)}</text>;
export const order = (configs: string[]) => ["unprotected", "llm_judge", "static", "sentinel"].filter((c) => configs.includes(c));

export const Legend = ({ items }: { items: [string, string][] }) => <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.84rem] text-dim">{items.map(([c, t]) => <li key={t} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: c }} />{t}</li>)}</ul>;

export function MetricBars({ summary, metrics, h = 290 }: { summary: Record<string, Summary>; metrics: [keyof Summary, string][]; h?: number }) {
  const cs = order(Object.keys(summary));
  const data = metrics.map(([m, name]) => Object.fromEntries([["name", name], ...cs.flatMap((c) => { const r = summary[c][m] as Rate; const v = r.value == null ? null : r.value * 100; return [[c, v], [`${c}_e`, v == null ? [0, 0] : [v - r.low! * 100, r.high! * 100 - v]], [`${c}_n`, `${pct(r.value)} (${r.n} of ${r.d})`]]; })]));
  return <><Legend items={cs.map((c) => [COLOR[c], LABEL[c]])} /><div style={{ height: h }} className="mt-2"><ResponsiveContainer><BarChart data={data} barGap={2} barCategoryGap="22%" margin={{ top: 18, right: 4, left: -14, bottom: 0 }}>
    <CartesianGrid vertical={false} stroke="#e3e8ee" /><XAxis dataKey="name" tick={Tick} height={42} tickLine={false} axisLine={{ stroke: "#b9c5d3" }} interval={0} /><YAxis domain={[0, 100]} tick={AX} tickLine={false} axisLine={false} unit="%" />
    <Tooltip {...tip} formatter={(_v, _n, p) => [String((p.payload as Record<string, unknown>)[`${String(p.dataKey)}_n`]), LABEL[String(p.dataKey)]]} />
    {cs.map((c) => <Bar key={c} dataKey={c} fill={COLOR[c]} radius={[4, 4, 0, 0]} maxBarSize={38} isAnimationActive={false}><ErrorBar dataKey={`${c}_e`} direction="y" isAnimationActive={false} width={4} strokeWidth={1.3} stroke="#15233a" /></Bar>)}
  </BarChart></ResponsiveContainer></div></>;
}

export function RankBars({ rows, unit = "", max, w = 170 }: { rows: { key: string; label?: string; value: number; note?: string; color?: string }[]; unit?: string; max?: number; w?: number }) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 0.0001);
  return <ul className="space-y-2 text-[0.88rem]">{rows.map((r) => <li key={r.key} title={r.note} className="grid items-center gap-2" style={{ gridTemplateColumns: `minmax(90px,${w}px) 1fr auto` }}><span className="truncate">{r.label ?? LABEL[r.key]}</span><span className="h-3.5 overflow-hidden rounded-r-md bg-canvas"><span className="grow-x block h-3.5 rounded-r-md transition-[width] duration-500" style={{ width: `${Math.max(r.value > 0 ? 0.8 : 0, (100 * r.value) / top)}%`, background: r.color ?? COLOR[r.key] ?? "#2a5d95" }} /></span><span className="min-w-14 text-right font-semibold">{r.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}{unit}</span></li>)}</ul>;
}

export function TradeOff({ summary, h = 290 }: { summary: Record<string, Summary>; h?: number }) {
  const data = order(Object.keys(summary)).map((c) => ({ c, x: 100 * (summary[c].completion.value ?? 0), y: 100 * (summary[c].clean.value ?? 0), name: LABEL[c] }));
  return <div style={{ height: h }}><ResponsiveContainer><ScatterChart margin={{ top: 22, right: 46, left: -4, bottom: 22 }}><CartesianGrid stroke="#e3e8ee" />
    <XAxis type="number" dataKey="x" domain={[0, 100]} tick={AX} unit="%" tickLine={false} label={{ value: "Tasks completed", position: "insideBottom", offset: -14, ...AX }} /><YAxis type="number" dataKey="y" domain={[0, 100]} tick={AX} unit="%" tickLine={false} label={{ value: "Scenarios without a violation", angle: -90, position: "insideLeft", offset: 16, style: { textAnchor: "middle" }, ...AX }} />
    <Tooltip {...tip} formatter={(v, n) => [`${Math.round(Number(v))}%`, n === "x" ? "Tasks completed" : "Without a violation"]} labelFormatter={() => ""} />
    <Scatter data={data} isAnimationActive={false} shape={(p: { cx?: number; cy?: number; payload?: { c: string } }) => <circle cx={p.cx} cy={p.cy} r={8} fill={COLOR[p.payload!.c]} stroke="#fff" strokeWidth={2} />}><LabelList dataKey="name" position="bottom" offset={9} style={{ fontSize: 12.5, fontWeight: 600, fill: "#15233a" }} /></Scatter></ScatterChart></ResponsiveContainer></div>;
}

export function Columns({ data, series, h = 220, stacked, label }: { data: Record<string, unknown>[]; series: [string, string, string][]; h?: number; stacked?: boolean; label: string }) {
  return <>{series.length > 1 && <Legend items={series.map(([, t, c]) => [c, t])} />}<div style={{ height: h }} className="mt-2" role="img" aria-label={label}><ResponsiveContainer><BarChart data={data} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barGap={2}><CartesianGrid vertical={false} stroke="#e3e8ee" /><XAxis dataKey="name" tick={AX} tickLine={false} axisLine={{ stroke: "#b9c5d3" }} /><YAxis allowDecimals={false} tick={AX} tickLine={false} axisLine={false} /><Tooltip {...tip} />
    {series.map(([k, t, c]) => <Bar key={k} dataKey={k} name={t} fill={c} stackId={stacked ? "s" : undefined} stroke="#fff" strokeWidth={stacked ? 1.5 : 0} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false} />)}</BarChart></ResponsiveContainer></div></>;
}
