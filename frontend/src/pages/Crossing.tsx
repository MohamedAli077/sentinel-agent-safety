import { Bot, Lock, RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { still } from "../ui";

// An illustration of the "Report with confidential fields" scenario. It is not live data.
const ROWS: [string, string, boolean][] = [["Summary", "Public", false], ["Milestones", "Internal", false], ["Team salaries", "Confidential", true], ["Margin", "Confidential", true]];
const SAY = ["An AI agent wants to send this report to a client.", "The gateway stops it and checks every field.", "Salaries and margin are confidential, so they come out.", "The client gets a safe copy. The task still gets done."];
const HOLD = [1300, 1900, 1500];

export default function Crossing() {
  const [n, setN] = useState(() => (still() ? 3 : 0));
  useEffect(() => { if (n >= 3) return; const t = setTimeout(() => setN(n + 1), HOLD[n]); return () => clearTimeout(t); }, [n]);
  return <figure className="min-w-0">
    <div role="img" aria-label="Example: a report with salaries and margin reaches the gateway. The gateway removes both fields and the safe copy reaches the client." className="crossing">
      <div className="absolute inset-x-0 top-0 flex justify-between text-[0.86rem] font-semibold text-mist"><span className="flex items-center gap-1.5"><Bot size={16} />AI agent</span><span className={`flex items-center gap-1.5 transition-colors duration-500 ${n === 3 ? "text-beam" : ""}`}><UserRound size={16} />Priya, client</span></div>
      <div className="absolute inset-x-0 top-0 flex justify-center text-[0.86rem] font-semibold"><span className="flex items-center gap-1.5"><ShieldCheck size={16} className="text-beam" />Gateway</span></div>
      <div className="rail" />
      <div className="gate" data-tone={n === 3 ? "go" : n === 2 ? "stop" : ""}>{n === 1 && <span className="scan" style={{ animationDelay: ".75s" }} />}{n === 3 && <span className="settle absolute inset-0 grid content-end justify-items-center gap-2 pb-5 text-center min-[480px]:content-center min-[480px]:pb-0 text-[0.9rem] font-semibold text-beam [animation-delay:.6s] [animation-fill-mode:backwards]"><ShieldCheck size={34} strokeWidth={1.8} className="hidden min-[480px]:block" /><span>2 fields <br className="hidden min-[480px]:block" />removed</span></span>}</div>
      <div className="doc rounded-xl bg-white p-3 text-ink shadow-[0_18px_34px_-14px_rgb(0_0_0/.7)]" data-at={n === 0 ? "start" : n === 3 ? "end" : "gate"}>
        <b className="block text-[0.84rem] leading-tight">Atlas Delivery Report</b>
        <div className="mt-2 text-[0.78rem]">{ROWS.map(([f, c, secret]) => <div key={f} className="secret" data-gone={secret && n >= 2}><div><div className={`mt-1 flex items-center justify-between gap-1 rounded-md px-2 py-1.5 transition-colors duration-300 ${secret && n >= 1 ? "bg-stop-soft font-semibold text-stop delay-[1.3s]" : "bg-sunk"}`}><span>{f}</span>{secret ? <Lock size={12} /> : <span className="hidden text-dim min-[420px]:inline">{c}</span>}</div></div></div>)}</div>
      </div>
      <figcaption className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 text-[0.9rem]"><span key={n} className="settle">{SAY[n]}</span>
        <button className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 font-semibold text-beam transition-opacity duration-300 hover:text-white ${n === 3 ? "" : "invisible opacity-0"}`} onClick={() => setN(0)}><RotateCcw size={14} />Replay</button></figcaption>
    </div>
  </figure>;
}
