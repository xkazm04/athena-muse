import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startDevModes } from "../lib/dev/devModes";
import { watchPresent } from "../lib/present";
import { applyTheme, watchAway } from "../theme";
import { App } from "./App";

// Her window entry (athena.html sets `her` on body, which keeps the window transparent).
applyTheme();
watchAway();
watchPresent();
startDevModes();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
