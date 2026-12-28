// The page of the first meeting with a small daemon in the window itself, so that nothing outside it decides what is
// on a picture. In the address: `at` (a step), `light`, `locale`. What is here is made up, and no engine is asked.
// The clock comes from scripts/meeting_same.mjs, which also says what is touched.

import { createRoot } from "react-dom/client";
import "../src/main/main.css";
import "../src/lumen/theme/fonts.css";
import { applyLocale, setLocale } from "../src/lumen/locale/t";
import { FRESH, ORDER, writeKept, type Kept, type StepId } from "../src/lumen/meeting/kept";
import { PALETTE_OF } from "../src/lumen/meeting/lights";
import { daemon } from "../src/lumen/meeting/page/daemon";
import { MeetingPage } from "../src/lumen/meeting/page/Meeting";
import { settings, smallDaemon } from "../src/lumen/meeting/testing/daemon";
import type { Light } from "../src/lumen/meeting/types";
import { useMain } from "../src/main/store";

const asked = new URLSearchParams(location.search);
const at = (asked.get("at") ?? "ears") as StepId;
const light = (asked.get("light") ?? "night") as Light;
const locale = asked.get("locale") === "ar" ? "ar" : "en";
const far = (step: StepId) => ORDER.indexOf(at) >= ORDER.indexOf(step);

const kept: Kept = {
  ...FRESH,
  at,
  ...(far("wish") ? { name: "Tomas" } : {}),
  ...(far("engine") ? { wish: { text: "My sister's wedding in June", short: "the wedding", picture: "wedding" as const, ...(far("pace") ? { asked: "Who is coming?", told: "About forty." } : {}) } } : {}),
  did: (["voice", "light", "form", "manner", "candour", "hear"] as const).filter((s) => ORDER.indexOf(s) < ORDER.indexOf(at)),
  awake: far("pace"),
};

const view = settings();
view.look = { ...view.look, palette: PALETTE_OF[light] } as typeof view.look;
view.locale = { locale, dir: locale === "ar" ? "rtl" : "ltr" };
if (far("sign")) Object.assign(view, { engine: "claude_code", choice: "claude_code", source: "setting" });
const small = smallDaemon({ view });
Object.assign(small.live_.ears, { state: "ready" });
// the same calls the app's own page makes, answered here
Object.assign(daemon, small, { settings: () => small.view });

useMain.setState({ settings: view, loadSettings: async () => useMain.setState({ settings: small.view }) });
document.documentElement.dataset.lumen = "";
writeKept(kept);

setLocale(locale);
applyLocale(locale);
createRoot(document.getElementById("root")!).render(<MeetingPage />);
