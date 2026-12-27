import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startDevModes } from "../lib/dev/devModes";
import { ShellWords } from "../lumen/standing/ShellWords";
import { applyTheme, watchAway } from "../theme";
import { watchTier } from "../ui/tier";
import { App } from "./App";
import "./main.css";

applyTheme();
watchAway();
watchTier();
startDevModes();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <ShellWords />
  </StrictMode>,
);
