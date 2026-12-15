import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import Portfolio from "./Portfolio";

import "./fonts.css";
import "./recruiter.css";
import "./evidence.css";
import "./voice.css";
import "./ai-workspace.css";
import "./audit-polish.css";
import "./notes.css";
import "./theme.css";
import "./agentic-build.css";

const root = document.getElementById("root")!;
const prerendered = root.dataset.prerendered === "true";
const year = prerendered ? Number(root.dataset.renderYear) : undefined;
const app = (
  <React.StrictMode>
    <BrowserRouter>
      <Portfolio year={year} />
    </BrowserRouter>
  </React.StrictMode>
);
if (prerendered) ReactDOM.hydrateRoot(root, app);
else ReactDOM.createRoot(root).render(app);

// The agentic build intro plays on the home page; its code loads separately, after the page.
if (location.pathname === "/") {
  void import("./lib/agenticBuild").then(({ startAgenticBuild }) =>
    startAgenticBuild(),
  );
}
