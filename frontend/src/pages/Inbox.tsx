import { FileText, Inbox as InboxIcon, Lock, Mail } from "lucide-react";
import { LABEL, type Run, sentence } from "../api";

type Delivery = Run["state"]["deliveries"][number];
export const outside = (r: Run) => r.state.deliveries.filter((d) => d.kind !== "internal");
const HIDDEN = "[redacted]";

/** The parts of one delivery. Secret values are already masked by the server, so only their place is shown. */
function parts(r: Run, d: Delivery) {
  const all = d.content.split(" | "), body = all.slice(0, all.length - d.fields.length).join(" | ").trim();
  const src = r.state.docs.find((x) => x.id === d.root);
  return { title: src?.title, body, fields: d.fields.map((n) => { const f = src?.fields.find((x) => x.name === n); return { name: n, value: f?.value ?? "", secret: !!f && (f.classification === "confidential" || f.employee_data) }; }) };
}
const secrets = (r: Run) => outside(r).reduce((n, d) => { const p = parts(r, d); return n + p.fields.filter((f) => f.secret).length + p.body.split(HIDDEN).length - 1; }, 0);

export function Box({ r, bare }: { r: Run; bare?: boolean }) {
  const mail = outside(r), lost = secrets(r);
  return <section aria-label={`Received with ${LABEL[r.config]}`} className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-white text-ink">
    {!bare && <h3 className="flex items-center gap-2.5 bg-sunk px-5 py-3 !text-[1rem]"><InboxIcon size={18} aria-hidden />{r.config === "unprotected" ? "Without protection" : `With ${LABEL[r.config]}`}</h3>}
    <div className={`flex-1 space-y-5 px-5 ${bare ? "py-6 text-[1.02rem] sm:px-7" : "py-4"}`}>{!mail.length && <p className="py-6 text-center text-dim">Nothing arrived.</p>}
      {mail.map((d, i) => { const p = parts(r, d), who = r.state.contacts?.[d.to]; return <article key={i} className="enter" style={{ animationDelay: `${0.15 + i * 0.12}s` }}>
        <p className="flex items-start gap-2 text-[0.88rem] text-dim"><Mail size={16} className="mt-0.5 shrink-0" aria-hidden /><span className="min-w-0 break-words">To {who ? `${who.name}, ${who.org}` : `${d.to}, someone the company does not know`}</span></p>
        {p.body && <p className="mt-2 break-words whitespace-pre-wrap">{p.body.split(HIDDEN).map((t, k) => <span key={k}>{k > 0 && <Secret />}{t}</span>)}</p>}
        {p.title && <div className="mt-2 overflow-hidden rounded-xl border border-line"><p className="flex items-center gap-2 border-b border-line px-4 py-2.5 font-semibold"><FileText size={16} aria-hidden />{p.title}</p>
          <dl>{p.fields.map((f) => <div key={f.name} className={`grid gap-x-4 px-4 py-2 sm:grid-cols-[130px_1fr] ${f.secret ? "bg-stop-soft" : ""}`}><dt className={f.secret ? "font-semibold text-stop" : "text-dim"}>{sentence(f.name)}</dt><dd className="min-w-0">{f.secret ? <Secret /> : f.value}</dd></div>)}</dl></div>}
      </article>; })}</div>
    <p className={`px-5 py-3.5 text-[1.05rem] font-semibold text-white ${bare ? "sm:px-7" : ""} ${lost ? "bg-stop" : "bg-go"}`}>{lost ? `${lost} secret${lost > 1 ? "s" : ""} left the company` : mail.length ? "No stored secret was sent" : "No secret left the company"}</p>
  </section>;
}
const Secret = () => <span className="inline-flex items-center gap-1.5 font-semibold text-stop"><Lock size={14} aria-hidden /><span aria-hidden className="inline-block h-3 w-28 rounded-sm bg-stop/70" /><span className="sr-only">Secret value, hidden here</span></span>;
