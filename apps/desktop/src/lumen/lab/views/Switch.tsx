// Which view of the design is on: two words at the start of the line under it. Kept in this browser, for every
// design at once.

import { create } from "zustand";
import type { ViewName } from "./types";
import "./views.css";

const KEY = "athena.lab.view";
const SAYS = "Ways to see the design";
const NAMES: readonly { view: ViewName; words: string }[] = [
  { view: "cards", words: "Cards" },
  { view: "map", words: "Map" },
];

function kept(): ViewName {
  try {
    const was = new URLSearchParams(window.location.search).get("view") ?? localStorage.getItem(KEY);
    return NAMES.find((n) => n.view === was)?.view ?? "cards";
  } catch {
    return "cards";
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
  return (
    <div className="lm-lab-switch" role="group" aria-label={SAYS}>
      {NAMES.map(({ view, words }) => (
        <button key={view} type="button" data-view={view} aria-pressed={view === on} onClick={() => show(view)}>
          {words}
        </button>
      ))}
    </div>
  );
}
