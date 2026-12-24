import { Activity, BookOpen, ChevronDown, FlaskConical, GitCompareArrows, ScrollText, Swords, UserCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { setActor } from "./api";
import { useMeta } from "./App";
import { menuOpen } from "./ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Item = [to: string, label: string, what: string, icon: typeof Activity];
const TEST: Item[] = [["/simulator", "Agent simulator", "Watch an agent work, with and without SENTINEL", Activity], ["/attack", "Try to break it", "Fool the agent and see what gets through", Swords], ["/recovery", "Safe recovery", "How a blocked action becomes a safe one", GitCompareArrows], ["/approvals", "Approvals", "Requests waiting for a person", UserCheck]];
const EVIDENCE: Item[] = [["/lab", "Research lab", "Benchmark results you can reproduce", FlaskConical], ["/audit", "Audit trail", "Every decision, with its reason", ScrollText], ["/research", "Research and limits", "Sources, and what this cannot do", BookOpen]];

/** A menu that is closing normally hands focus back to its button. It must not do that while another menu is open. */
const keep = (e: Event) => { if (menuOpen()) e.preventDefault(); };

const tab = (on: boolean) => `flex h-9 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[0.88rem] transition-colors sm:px-4 sm:text-[0.92rem] ${on ? "bg-navy font-semibold text-white" : "font-medium text-dim hover:bg-canvas hover:text-ink data-[state=open]:bg-canvas data-[state=open]:text-ink"}`;

function Group({ label, items, on }: { label: string; items: Item[]; on: boolean }) {
  return <DropdownMenu modal={false}><DropdownMenuTrigger className={tab(on)}>{label}<ChevronDown size={14} aria-hidden className="opacity-60 max-sm:hidden" /></DropdownMenuTrigger>
    <DropdownMenuContent onCloseAutoFocus={keep} align="center" sideOffset={10} className="w-[min(92vw,340px)] rounded-[18px] p-2">{items.map(([to, name, what, Icon]) => <DropdownMenuItem key={to} asChild className="cursor-pointer items-start gap-3 rounded-[12px] p-2.5"><Link to={to}><Icon className="mt-0.5 !size-[18px] text-go" aria-hidden /><span><b className="block font-semibold">{name}</b><span className="text-dim">{what}</span></span></Link></DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>;
}

export default function Shell({ children }: { children: ReactNode }) {
  const { meta, actor } = useMeta();
  const { pathname } = useLocation();
  const me = meta.users.find((u) => u.id === actor);
  const within = (items: Item[]) => items.some(([to]) => to === pathname);
  return <div className="frame flex min-h-dvh flex-col bg-white lg:h-dvh lg:overflow-hidden">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
    <header className="grid h-[68px] shrink-0 grid-cols-[auto_1fr_auto] items-center gap-2 px-4 sm:px-7 lg:grid-cols-[1fr_auto_1fr]">
      <Link to="/" aria-label="SENTINEL home" className="flex items-center gap-2.5 justify-self-start text-[1.05rem] font-bold tracking-[0.02em]"><svg width="24" height="24" viewBox="0 0 22 22" aria-hidden><path d="M3 4v14M19 4v14" stroke="#8ea1b8" strokeWidth="2.4" strokeLinecap="round" /><path d="M11 1.5v19" stroke="#0b8a78" strokeWidth="2.8" strokeLinecap="round" /></svg><span className="max-md:hidden">SENTINEL</span></Link>
      <nav aria-label="Main" className="flex items-center justify-center sm:gap-1"><Link to="/" aria-current={pathname === "/" ? "page" : undefined} className={tab(pathname === "/")}>Home</Link><Link to="/policies" aria-current={pathname === "/policies" ? "page" : undefined} className={tab(pathname === "/policies")}>Policy</Link><Group label="Test" items={TEST} on={within(TEST)} /><Group label="Evidence" items={EVIDENCE} on={within(EVIDENCE)} /></nav>
      <DropdownMenu modal={false}><DropdownMenuTrigger aria-label={`Acting as ${me?.name}, ${me?.role}. Change person`} className="flex cursor-pointer items-center gap-2.5 justify-self-end rounded-full p-1 transition-colors hover:bg-canvas lg:pr-3"><span aria-hidden className="grid size-9 place-items-center rounded-full bg-beam text-[0.8rem] font-bold text-[#06231f]">{me?.name.split(" ").map((x) => x[0]).join("")}</span><span className="text-left text-[0.88rem] leading-tight font-semibold max-lg:hidden">{me?.name}<span className="block text-[0.8rem] font-normal text-dim">{me?.role}</span></span></DropdownMenuTrigger>
        <DropdownMenuContent onCloseAutoFocus={keep} align="end" sideOffset={10} className="w-[270px] rounded-[18px] p-2"><DropdownMenuLabel className="px-2.5 text-[0.82rem]">Act as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={actor} onValueChange={setActor}>{meta.users.map((u) => <DropdownMenuRadioItem key={u.id} value={u.id} className="cursor-pointer rounded-[10px] py-2 pl-2.5">{u.name}, {u.role}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
          <DropdownMenuSeparator /><p className="px-2.5 py-1.5 text-[0.82rem] text-dim"><i aria-hidden className={`mr-2 inline-block size-2 rounded-full ${meta.llm.available ? "bg-go" : "bg-[#8ea1b8]"}`} />{meta.llm.available ? `Language model ready: ${meta.llm.model}` : "No language model. Everything still works."}</p></DropdownMenuContent></DropdownMenu>
    </header>
    {children}
  </div>;
}
