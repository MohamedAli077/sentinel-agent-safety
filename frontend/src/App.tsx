import { MotionConfig } from "motion/react";
import { Component, createContext, lazy, type ReactNode, Suspense, useContext, useEffect, useRef, useState } from "react";
import { Link, Route, Routes, useLocation } from "react-router";
import { getActor, type Meta, useApi } from "./api";
import { Page } from "./layout";
import Shell from "./Shell";
import { Button } from "@/components/ui/button";
import { Loading, menuOpen, Problem } from "./ui";

const Home = lazy(() => import("./pages/Home"));
const Studio = lazy(() => import("./pages/Studio"));
const Simulator = lazy(() => import("./pages/Simulator"));
const Attack = lazy(() => import("./pages/Attack"));
const Recovery = lazy(() => import("./pages/Recovery"));
const Approvals = lazy(() => import("./pages/Approvals"));
const Lab = lazy(() => import("./pages/Lab"));
const Audit = lazy(() => import("./pages/Audit"));
const Story = lazy(() => import("./pages/Story"));
const Receipt = lazy(() => import("./pages/Receipt"));
const Research = lazy(() => import("./pages/Research"));

const TITLES: Record<string, string> = { "/policies": "Policy", "/simulator": "Agent simulator", "/attack": "Try to break it", "/recovery": "Safe recovery", "/approvals": "Approvals", "/lab": "Research lab", "/audit": "Audit trail", "/research": "Research and limits", "/story": "Story" };

const Ctx = createContext<{ meta: Meta; actor: string }>(null!);
export const useMeta = () => useContext(Ctx);

/** A page that fails shows this instead of a blank screen. It also catches a page file that a newer build replaced. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert" className="mx-auto w-full max-w-[640px] px-5 py-16"><h1>This page could not be shown</h1><p className="mt-3 mb-7 text-dim">Your saved policies and records are safe on the server. Reloading usually fixes this.</p><Button size="xl" onClick={() => location.reload()}>Reload</Button></div>;
  }
}

export default function App() {
  const { data: meta, error, reload } = useApi<Meta>("/meta");
  const [actor, setA] = useState(getActor());
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo(0, 0); scrollTo(0, 0);
    const t = TITLES[pathname] ?? (pathname.startsWith("/receipt/") ? "Decision receipt" : ""); document.title = t ? `${t} | SENTINEL` : "SENTINEL";
    // A new page takes focus for keyboard users, but never away from a menu that is already open.
    if (!menuOpen()) main.current?.focus({ preventScroll: true });
  }, [pathname]);
  useEffect(() => { const f = () => setA(getActor()); window.addEventListener("actor", f); return () => window.removeEventListener("actor", f); }, []);
  useEffect(() => { if (!error) return; const t = setInterval(() => void reload(), 3000); return () => clearInterval(t); }, [error, reload]);
  if (pathname === "/story") return <Guard key="story"><Suspense fallback={null}><Story /></Suspense></Guard>;
  if (!meta) return <div className="min-h-dvh bg-white">{error ? <div className="mx-auto max-w-[640px] space-y-5 px-5 py-16"><Problem text={error} /><p className="text-dim">Trying again every few seconds. This page opens by itself when the server is back.</p></div> : <Loading />}</div>;
  return <Ctx.Provider value={{ meta, actor }}><MotionConfig reducedMotion="user"><Shell>
    <main id="main" ref={main} tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none! lg:min-h-0 lg:overflow-x-clip lg:overflow-y-auto"><Guard key={pathname}><Suspense fallback={<Loading />}><Routes>
      <Route path="/" element={<Home />} /><Route path="/policies" element={<Studio />} />
      <Route path="/simulator" element={<Simulator />} /><Route path="/attack" element={<Attack />} /><Route path="/recovery" element={<Recovery />} /><Route path="/approvals" element={<Approvals />} />
      <Route path="/lab" element={<Lab />} /><Route path="/audit" element={<Audit />} /><Route path="/research" element={<Research />} /><Route path="/receipt/:run/:id" element={<Receipt />} />
      <Route path="*" element={<Page title="This page does not exist" lead="Use the menu above to continue."><Link className="link" to="/">Go to the home page</Link></Page>} />
    </Routes></Suspense></Guard></main></Shell></MotionConfig></Ctx.Provider>;
}
