import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startDevModes } from "../lib/dev/devModes";
import { applyTheme, watchAway } from "../theme";
import { App } from "./App";

// Her window entry (athena.html sets `her` on body, which keeps the window transparent).
applyTheme();
watchAway();
startDevModes();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
