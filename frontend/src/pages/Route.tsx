import { Bot, Building2, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

/** The way a request travels: straight to the tools, or through the gateway. */
export default function Route({ label, gate, end = "Company tools", from = "Agent", fooled }: { label?: string; gate: boolean; end?: string; from?: string; fooled?: boolean }) {
  const Dot = ({ children, tone = "bg-steel text-white" }: { children: ReactNode; tone?: string }) => <span className={`relative grid size-12 shrink-0 place-items-center rounded-full sm:size-14 ${tone}`}>{children}</span>;
  return <div>{label && <p className="mb-4 font-semibold">{label}</p>}<div aria-hidden className="flex items-center"><Dot tone={fooled ? "bg-[#f0b44c] text-[#0a1728]" : undefined}><Bot size={23} /></Dot><span className="h-0.5 flex-1 bg-steel" />{gate ? <Dot tone="bg-beam text-[#06231f]"><ShieldCheck size={25} /></Dot> : <span className="h-0.5 w-12 bg-steel sm:w-14" />}<span className="h-0.5 flex-1 bg-steel" /><Dot><Building2 size={22} /></Dot></div>
    <div className="mt-2.5 flex justify-between text-[0.88rem] text-mist"><span>{from}</span>{gate && <span>Gateway checks it</span>}<span>{end}</span></div></div>;
}
