import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startDevModes } from "../lib/dev/devModes";
import { bringCatalog } from "../lumen/locale/catalogs";
import { DEFAULT_LOCALE } from "../lumen/locale/t";
import { readLocalPrefs } from "../lumen/prefs";
import { ShellWords } from "../lumen/standing/ShellWords";
import { applyTheme, watchAway } from "../theme";
import { watchTier } from "../ui/tier";
import { App } from "./App";
import "./main.css";

applyTheme();
watchAway();
watchTier();
startDevModes();
const root = createRoot(document.getElementById("root")!);
const draw = () =>
  root.render(
    <StrictMode>
      <App />
      <ShellWords />
    </StrictMode>,
  );
// the first word is in the language they read
void bringCatalog(readLocalPrefs().locale ?? DEFAULT_LOCALE).then(draw, draw);
