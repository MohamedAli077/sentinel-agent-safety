import "@fontsource-variable/schibsted-grotesk";
import "@xyflow/react/dist/style.css";
import "./index.css";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";

createRoot(document.getElementById("root")!).render(<BrowserRouter><App /></BrowserRouter>);
