import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startDevModes } from "../lib/dev/devModes";
import { applyTheme } from "../theme";
import { App } from "./App";
import "./main.css";

applyTheme();
startDevModes();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
