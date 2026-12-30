// Settings · Look and language: the light Lumen wears, her form (ADR 0109), the person's own colour (ADR 0127), the
// language, the size of letters and motion (ADR 0012, 0082, 0086, 0087). The choices themselves are made in
// ask/controls.tsx; `#avatar` asks for her form and the colour with her on the stage (lumen/avatar).

import { useMain } from "../../main/store";
import { t } from "../locale/t";
import type { Palette } from "../theme/palette";
import type { ItemDef } from "./types";

/** A light, as its three colours. */
export function Swatch({ palette }: { palette: Palette }) {
  return (
    <span className="lm-st-sw" data-v={palette} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export function useLookItem(): ItemDef {
  const view = useMain((s) => s.settings);
  const problem = useMain((s) => s.settingsProblem);
  const loadSettings = useMain((s) => s.loadSettings);
  return {
    id: "look",
    title: t("settings.look.title"),
    state: !view ? (problem ? "error" : "loading") : problem ? "partial" : "ready",
    problem,
    retry: () => void loadSettings(),
    about: () => <LookAbout />,
  };
}

function LookAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.look.about.lead")}</p>
      <p>{t("settings.look.about.projects")}</p>
      <p>{t("settings.look.about.both")}</p>
      <p>{t("settings.look.about.arabic")}</p>
    </>
  );
}
