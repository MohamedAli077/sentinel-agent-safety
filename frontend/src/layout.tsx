import { Check } from "lucide-react";
import { motion } from "motion/react";
import { RadioGroup } from "radix-ui";
import type { ReactNode, Ref } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export const EASE = [0.2, 0.8, 0.2, 1] as const;
const SCROLL = "[scrollbar-color:#cfd8e3_transparent] [scrollbar-width:thin]";

/** A page where you do something: one choice on the left, one live picture on the right. */
export function Split({ title, lead, children, foot, stage }: { title: string; lead?: ReactNode; children?: ReactNode; foot?: ReactNode; stage: ReactNode }) {
  return <div className="flex min-w-0 flex-1 flex-col gap-6 pb-3 lg:grid lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] lg:gap-0 lg:pr-3">
    <div className={`flex min-h-0 min-w-0 flex-col px-5 pt-3 sm:px-9 lg:overflow-x-clip lg:overflow-y-auto lg:pt-[clamp(1rem,5vh,3.25rem)] lg:pr-12 lg:pl-[clamp(2rem,4.5vw,5rem)] ${SCROLL}`}>
      <motion.div initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.42, ease: EASE }} className="flex flex-1 flex-col">
        <h1 className="!text-[clamp(1.75rem,1.2rem+1.7vw,2.6rem)] !leading-[1.08]">{title}</h1>
        {lead && <div className="mt-3 text-[1.05rem] leading-relaxed text-pretty text-dim">{lead}</div>}
        <div className="mt-7 flex-1">{children}</div>
        {foot && <div className="z-10 mt-4 flex flex-wrap items-center gap-3 bg-white py-4 lg:sticky lg:bottom-0">{foot}</div>}
      </motion.div></div>
    {stage}
  </div>;
}

/** The dark panel that carries the live picture. */
export function Stage({ label, children, className = "", ref }: { label: string; children: ReactNode; className?: string; ref?: Ref<HTMLElement> }) {
  return <section ref={ref} aria-label={label} className={`on-dark flex min-h-0 min-w-0 scroll-mt-3 flex-col overflow-x-clip overflow-y-auto rounded-[24px] bg-abyss px-5 py-6 text-white [scrollbar-color:#35507a_transparent] [scrollbar-width:thin] max-lg:mx-3 sm:px-9 sm:py-8 ${className}`}>{children}</section>;
}

/** A page you read. No boxes: headings and space do the grouping. */
export function Page({ title, lead, actions, children }: { title: string; lead?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1240px] px-5 pt-6 pb-16 sm:px-9 sm:pt-12 sm:pb-24">
    <header className="enter mb-9 flex flex-wrap items-end justify-between gap-x-10 gap-y-5"><div className="min-w-0"><h1 className="!text-[clamp(2rem,1.4rem+2.2vw,3.2rem)]">{title}</h1>{lead && <p className="mt-3 max-w-[62ch] text-[1.1rem] leading-relaxed text-pretty text-dim">{lead}</p>}</div>{actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}</header>
    {children}</div>;
}

export function Block({ title, note, side, children, className = "" }: { title: ReactNode; note?: ReactNode; side?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`min-w-0 ${className}`}><div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="min-w-0"><h2 className="!text-[1.35rem] !leading-tight !tracking-[-0.025em]">{title}</h2>{note && <p className="mt-1.5 max-w-[68ch] text-dim">{note}</p>}</div>{side}</div>{children}</section>;
}

type Option<T extends string> = readonly [value: T, label: string, note?: string];

/** Short choices in a row. */
export function Pills<T extends string>({ label, value, onChange, options, hideLabel }: { label: string; value: T; onChange: (v: T) => void; options: readonly Option<T>[]; hideLabel?: boolean }) {
  return <div className="min-w-0">{!hideLabel && <p className="mb-2 text-[0.92rem] text-dim">{label}</p>}
    <RadioGroup.Root aria-label={label} value={value} onValueChange={(v) => onChange(v as T)} orientation="horizontal" className="flex flex-wrap gap-2">{options.map(([v, t]) => <RadioGroup.Item key={v} value={v} className="h-9 cursor-pointer rounded-full border border-line px-3.5 text-[0.88rem] font-medium transition-colors hover:border-[#93a6bd] hover:bg-sunk data-[state=checked]:border-navy data-[state=checked]:bg-navy data-[state=checked]:text-white">{t}</RadioGroup.Item>)}</RadioGroup.Root></div>;
}

/** Bigger choices, each with a line that says what it does. */
export function Picks<T extends string>({ label, value, onChange, options }: { label: string; value: T | null; onChange: (v: T) => void; options: readonly Option<T>[] }) {
  return <RadioGroup.Root aria-label={label} value={value ?? ""} onValueChange={(v) => onChange(v as T)} className="grid gap-2.5">{options.map(([v, t, note]) => <RadioGroup.Item key={v} value={v} aria-label={t}
    className="group flex min-h-[62px] min-w-0 cursor-pointer items-center gap-4 rounded-[18px] px-5 py-3 text-left shadow-[inset_0_0_0_1px_#d3dbe5] transition-[background,box-shadow] duration-200 hover:bg-sunk hover:shadow-[inset_0_0_0_1px_#93a6bd] data-[state=checked]:bg-go-soft data-[state=checked]:shadow-[inset_0_0_0_2px_var(--color-go)]">
    <span className="min-w-0 flex-1"><span className="block text-[1.04rem] font-medium group-data-[state=checked]:font-semibold">{t}</span>{note && <span className="block text-[0.9rem] leading-snug break-words text-dim">{note}</span>}</span>
    <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-go text-white opacity-0 transition-opacity group-data-[state=checked]:opacity-100"><Check size={15} strokeWidth={3} /></span></RadioGroup.Item>)}</RadioGroup.Root>;
}

/** Settings most people never need. The closed row says what they are set to. */
export function More({ title, note, children, open }: { title: string; note?: string; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group mt-5"><summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-md py-1 text-[0.95rem] text-dim hover:text-ink [&::-webkit-details-marker]:hidden"><span aria-hidden className="grid size-5 place-items-center rounded-full bg-canvas text-ink transition-transform duration-200 group-open:rotate-45"><svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 1v8M1 5h8" /></svg></span><span><b className="font-semibold text-ink">{title}</b>{note && <span className="group-open:hidden">: {note}</span>}</span></summary><div className="space-y-5 pt-5 pb-2">{children}</div></details>;
}

/** The side panel that holds the detail behind a page. */
export function Drawer({ open, onClose, title, note, children, className = "space-y-9", width = "data-[side=right]:sm:max-w-[640px]" }: { open: boolean; onClose: () => void; title: string; note: string; children: ReactNode; className?: string; width?: string }) {
  return <Sheet open={open} onOpenChange={(o) => !o && onClose()}><SheetContent className={`gap-0 text-[0.95rem] data-[side=right]:w-full sm:rounded-l-[24px] ${width}`}>
    <SheetHeader className="px-6 pt-6 pb-5 sm:px-8 sm:pt-7"><SheetTitle className="!text-[1.5rem] !leading-tight !font-semibold tracking-[-0.03em] pr-10">{title}</SheetTitle><SheetDescription className="text-[0.95rem]">{note}</SheetDescription></SheetHeader>
    <div className={`min-h-0 flex-1 overflow-y-auto px-6 pt-1 pb-10 sm:px-8 ${className}`}>{children}</div></SheetContent></Sheet>;
}
