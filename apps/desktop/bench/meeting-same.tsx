// The page of the first meeting with a small daemon in the window itself, so that nothing outside it decides what is
// on a picture. In the address: `at` (a step), `light`, `locale`, `letters`,
// and `sign` (one of the ways to sign that are being tried). What is here is made up, and no engine is asked.
// The clock comes from scripts/meeting_same.mjs, which also says what is touched.

import { createRoot } from "react-dom/client";
import "../src/main/main.css";
import "../src/lumen/theme/fonts.css";
import type { TypeScale } from "../src/lib/contract";
import { applyLocale, setLocale } from "../src/lumen/locale/t";
import { FRESH, ORDER, writeKept, type Kept, type StepId } from "../src/lumen/meeting/kept";
import { PALETTE_OF } from "../src/lumen/meeting/lights";
import { daemon } from "../src/lumen/meeting/page/daemon";
import { MeetingPage } from "../src/lumen/meeting/page/Meeting";
import { engines, settings, smallDaemon } from "../src/lumen/meeting/testing/daemon";
import type { Light } from "../src/lumen/meeting/types";
import { choose } from "../src/lumen/meeting/page/sign/pick";
import type { Variant } from "../src/lumen/meeting/page/sign/registry";
import { useMain } from "../src/main/store";
/** What stands in for a picture she drew: one of her forms, as it was tried out. */
import drawn from "../../../docs/concepts/athenas/emirates/pictures/battoulah.webp?url";

const asked = new URLSearchParams(location.search);
const at = (asked.get("at") ?? "ears") as StepId;
const light = (asked.get("light") ?? "night") as Light;
const locale = asked.get("locale") === "ar" ? "ar" : "en";
const far = (step: StepId) => ORDER.indexOf(at) >= ORDER.indexOf(step);

const kept: Kept = {
  ...FRESH,
  at,
  ...(far("engine") ? { name: "Tomas" } : {}),
  did: (["voice", "light", "form", "manner", "candour", "hear"] as const).filter((s) => ORDER.indexOf(s) < ORDER.indexOf(at)),
  awake: far("draw"),
};

const letters = (asked.get("letters") ?? "standard") as TypeScale;
const view = settings(engines({ codex: { readiness: "ready", sign_in: "signed_in", reason: undefined } }));
view.look = { ...view.look, palette: PALETTE_OF[light], type_scale: letters } as typeof view.look;
view.locale = { locale, dir: locale === "ar" ? "rtl" : "ltr" };
if (far("sign")) Object.assign(view, { engine: "claude_code", choice: "claude_code", source: "setting" });
const small = smallDaemon({ view, key: { check: "refused", kept: false } });
const { tryKey } = small;
small.tryKey = (provider, key) =>
  tryKey(provider, key).finally(() => {
    small.key = { check: "works", kept: true };
  });
small.drawn = { ...small.drawn, ms: 12_000 };
const { draw } = small.drawing;
Object.assign(small.drawing, { draw: async (signal: AbortSignal) => ({ ...(await draw(signal)), image: await (await fetch(drawn)).blob() }) });
Object.assign(small.live_.ears, { state: "ready" });
// the same calls the app's own page makes, answered here
Object.assign(daemon, small, { settings: () => small.view });

useMain.setState({ settings: view, loadSettings: async () => useMain.setState({ settings: small.view }) });
document.documentElement.dataset.lumen = "";
document.documentElement.dataset.typeScale = letters;
writeKept(kept);
choose((asked.get("sign") ?? "button") as Variant["id"]);
// its tabs are for whoever decides, and not a part of the page
document.head.append(Object.assign(document.createElement("style"), { textContent: "[role=tablist]:has([data-try]) { display: none !important }" }));

setLocale(locale);
applyLocale(locale);
createRoot(document.getElementById("root")!).render(<MeetingPage />);
