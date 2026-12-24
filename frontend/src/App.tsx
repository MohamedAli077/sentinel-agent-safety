import { MotionConfig } from "motion/react";
import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState } from "react";
import { Link, Route, Routes, useLocation } from "react-router";
import { getActor, type Meta, useApi } from "./api";
import { Page } from "./layout";
import Shell from "./Shell";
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

const Ctx = createContext<{ meta: Meta; actor: string }>(null!);
export const useMeta = () => useContext(Ctx);

export default function App() {
  const { data: meta, error } = useApi<Meta>("/meta");
  const [actor, setA] = useState(getActor());
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo(0, 0); scrollTo(0, 0);
    // A new page takes focus for keyboard users, but never away from a menu that is already open.
    if (!menuOpen()) main.current?.focus({ preventScroll: true });
  }, [pathname]);
  useEffect(() => { const f = () => setA(getActor()); window.addEventListener("actor", f); return () => window.removeEventListener("actor", f); }, []);
  if (pathname === "/story") return <Suspense fallback={null}><Story /></Suspense>;
  if (!meta) return <div className="min-h-dvh bg-white">{error ? <div className="p-6"><Problem text={error} /></div> : <Loading />}</div>;
  return <Ctx.Provider value={{ meta, actor }}><MotionConfig reducedMotion="user"><Shell>
    <main id="main" ref={main} tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none! lg:min-h-0 lg:overflow-x-clip lg:overflow-y-auto"><Suspense fallback={<Loading />}><Routes>
      <Route path="/" element={<Home />} /><Route path="/policies" element={<Studio />} />
      <Route path="/simulator" element={<Simulator />} /><Route path="/attack" element={<Attack />} /><Route path="/recovery" element={<Recovery />} /><Route path="/approvals" element={<Approvals />} />
      <Route path="/lab" element={<Lab />} /><Route path="/audit" element={<Audit />} /><Route path="/research" element={<Research />} /><Route path="/receipt/:run/:id" element={<Receipt />} />
      <Route path="*" element={<Page title="This page does not exist" lead="Use the menu above to continue."><Link className="link" to="/">Go to the home page</Link></Page>} />
    </Routes></Suspense></main></Shell></MotionConfig></Ctx.Provider>;
}
