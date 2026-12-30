// Which view of the design is on: three words at the start of the line under it. Kept in this browser, for every
// design at once.

import { create } from "zustand";
import { t, type MessageKey } from "../../locale/t";
import type { ViewName } from "./types";
import "./views.css";

const KEY = "athena.lab.view";
const NAMES: readonly { view: ViewName; words: MessageKey }[] = [
  { view: "canvas", words: "lab.map.view.canvas" },
  { view: "above", words: "lab.map.view.above" },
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
  // one looks from above for a moment: a design opens where one works on it
  if (view === "above") return;
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // it holds while the window is open
  }
}

export function Switch() {
  const on = useView((s) => s.view);
  return (
    <div className="lm-lab-switch" role="group" aria-label={t("lab.map.views")}>
      {NAMES.map(({ view, words }) => (
        <button key={view} type="button" data-view={view} aria-pressed={view === on} onClick={() => show(view)}>
          {t(words)}
        </button>
      ))}
    </div>
  );
}
