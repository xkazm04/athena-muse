// Which view of the design is on: two words at the start of the line under it. Kept in this browser, for every
// design at once.

import { create } from "zustand";
import { t, type MessageKey } from "../../locale/t";
import { LOOKS } from "../map/looks";
import { TRYING, useLook, wear } from "./look";
import type { ViewName } from "./types";
import "./views.css";

const KEY = "athena.lab.view";
const NAMES: readonly { view: ViewName; words: MessageKey }[] = [
  { view: "canvas", words: "lab.map.view.canvas" },
  // the cards of before, for reading one after another
  { view: "cards", words: "lab.map.view.list" },
];

function kept(): ViewName {
  try {
    const was = new URLSearchParams(window.location.search).get("view") ?? localStorage.getItem(KEY);
    return NAMES.find((n) => n.view === was)?.view ?? "canvas";
  } catch {
    return "canvas";
  }
}

export const useView = create<{ view: ViewName }>()(() => ({ view: kept() }));

export function show(view: ViewName): void {
  useView.setState({ view });
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // it holds while the window is open
  }
}

export function Switch() {
  const on = useView((s) => s.view);
  const look = useLook((s) => s.look);
  return (
    <>
      <div className="lm-lab-switch" role="group" aria-label={t("lab.map.views")}>
        {NAMES.map(({ view, words }) => (
          <button key={view} type="button" data-view={view} aria-pressed={view === on} onClick={() => show(view)}>
            {t(words)}
          </button>
        ))}
      </div>
      {TRYING && on === "canvas" ? (
        <div className="lm-lab-switch" role="group" aria-label={LOOKS.map((l) => l.name).join(", ")}>
          {LOOKS.map(({ id, name }) => (
            <button key={id} type="button" data-look-to={id} aria-pressed={id === look} onClick={() => wear(id)}>
              {name}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
