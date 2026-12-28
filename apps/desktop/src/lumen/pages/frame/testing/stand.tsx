// The frame alone, in the room a page of her own has in the window, for the scripts that try it (scripts/frame.mjs). The
// app never loads this: a script asks the dev server for it, in a browser or in the running app.

import { createRoot, type Root } from "react-dom/client";
import * as api from "../../../../lib/api";
import type { PageActBody, PageShowBody, PageTakeBody, PageView } from "../../../../lib/contract";
import { applyLocale, setLocale, type Locale } from "../../../locale/t";
import "../../../theme/palette";
import "../../../../ui/look.css";
import "../../../shell/frame.css";
import "../frame.css";
import { Frame, type FrameProps, type Proposal } from "../Frame";
import { keepWindow } from "../guard";

export interface Stood {
  acts: PageActBody[];
  undone: number;
  asked: string[];
  proposed: Proposal[];
  files: PageTakeBody[];
  stuck: number;
}

let root: Root | null = null;
let given: FrameProps | null = null;
let palette = "lumen";
const place = () => {
  const at = document.createElement("div");
  at.id = "stand";
  Object.assign(at.style, { position: "fixed", inset: "0", zIndex: "2147483000" });
  document.body.append(at);
  return at;
};

function draw(): void {
  root ??= createRoot(place());
  root.render(
    <div data-lumen data-palette={palette} style={{ gridTemplateRows: "64px minmax(0, 1fr) 68px" }}>
      <header />
      <main style={{ minBlockSize: 0, display: "grid" }}>{given ? <Frame {...given} /> : null}</main>
      <footer style={{ display: "grid", placeItems: "center" }}>
        <input id="question" defaultValue="" style={{ inlineSize: 600, blockSize: 40 }} />
      </footer>
    </div>,
  );
}

/** Shows the project's page as the service has it now. `more` lays anything over what the frame is given. */
export async function show(space: string, body: PageShowBody, more: Partial<FrameProps> = {}): Promise<Stood> {
  const view: PageView = await api.spacePage(space);
  const stood: Stood = { acts: [], undone: 0, asked: [], proposed: [], files: [], stuck: 0 };
  given = {
    space, version: view.version!, own: view.own, show: body,
    onAct: (act) => (stood.acts.push(act), api.actOnPage(space, act)),
    onUndo: () => void stood.undone++,
    onAsk: (words) => void stood.asked.push(words),
    onPropose: async (p) => (stood.proposed.push(p), "kept"),
    onOut: async (file) => void stood.files.push(file),
    onStuck: () => {
      stood.stuck++;
      given = null;
      draw();
    },
    ...more,
  };
  (window as unknown as { stood: Stood }).stood = stood;
  draw();
  return stood;
}

export function also(more: Partial<FrameProps>): void {
  if (given) given = { ...given, ...more };
  draw();
}

/** The person's language, light, palette and size of letters. */
export function dress({ locale, scale = "standard", motion = "system", ...worn }: { locale: Locale; palette: string; scale?: string; motion?: string }): void {
  palette = worn.palette;
  setLocale(locale);
  applyLocale(locale);
  Object.assign(document.documentElement.dataset, { palette, typeScale: scale, motion });
}

export function close(): void {
  root?.unmount();
  root = null;
  given = null;
  document.getElementById("stand")?.remove();
}

export { keepWindow };
