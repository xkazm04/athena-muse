// The page of her small window (athena.html sets `her` on the body, which keeps the window see-through around it). It
// takes the main window's parts and never its store (ADR 0225).

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startDevModes } from "../../lib/dev/devModes";
import { watchPresent } from "../../lib/present";
import { applyTheme, watchAway } from "../../theme";
import { watchRing } from "../../ui/ring";
import { watchTier } from "../../ui/tier";
import "../../ui/ring.css";
import { bringCatalog } from "../locale/catalogs";
import { applyLocale, DEFAULT_LOCALE, setLocale } from "../locale/t";
import { readLocalPrefs } from "../prefs";
import { Small } from "./Small";

applyTheme();
watchAway();
watchTier();
watchRing();
watchPresent();
startDevModes();
const root = createRoot(document.getElementById("root")!);
const locale = readLocalPrefs().locale ?? DEFAULT_LOCALE;
const draw = () => {
  setLocale(locale);
  applyLocale(locale);
  root.render(
    <StrictMode>
      <Small />
    </StrictMode>,
  );
};
// the first word is in the language they read
void bringCatalog(locale).then(draw, draw);
