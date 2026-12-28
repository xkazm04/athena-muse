// Whether the walls around a page of hers hold today, tried in this window with a page of our own. The browser belongs to
// Microsoft and changes by itself, a setting from there can come any day, so it is tried at every start, only against two
// ports of this computer that the shell listens on (src-tauri/src/pages.rs, src/athena/pages/frame/walls.js).

import { useSyncExternalStore } from "react";
import { isTauri } from "../../../lib/windows";
import { addressOf } from "./door";
import { lineTo } from "./line";

/** `unsure`: nothing could be tried. A page from somebody else opens only where they `hold`. */
export interface Walls {
  state: "untried" | "trying" | "hold" | "open" | "unsure";
  /** What arrived outside: "net" another program here, "key" Athena's own service. */
  ways: ("net" | "key")[];
}

/** After the start has settled: nobody waits for it. */
const AFTER_MS = 8000;
/** The page tells what it tried within this. */
const SAID_MS = 8000;
/** A packet that got out has arrived by then. */
const ARRIVES_MS = 1500;

let now: Walls = { state: "untried", ways: [] };
let running: Promise<Walls> | null = null;
const listeners = new Set<() => void>();
const become = (w: Walls): Walls => {
  now = w;
  for (const l of listeners) l();
  return w;
};

async function tryThem(): Promise<Walls> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { label } = await invoke<{ label: string }>("page_walls");
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.inert = true;
  // in sight for the browser, which else holds its scripts back, and for nobody else
  Object.assign(frame.style, { position: "fixed", insetBlockEnd: "0", insetInlineEnd: "0", inlineSize: "1px", blockSize: "1px", opacity: "0", border: "0", pointerEvents: "none" });
  let line: ReturnType<typeof lineTo> | null = null;
  try {
    const key = await new Promise<string | null>((done) => {
      line = lineTo(frame, (m) => m.type === "tried" && done(String(m.said.key)));
      setTimeout(() => done(null), SAID_MS);
      frame.src = addressOf(label);
      document.body.append(frame);
    });
    await new Promise((done) => setTimeout(done, ARRIVES_MS));
    const came = await invoke<string[] | null>("page_walls_heard");
    if (key === null || came === null) return { state: "unsure", ways: [] };
    const ways: Walls["ways"] = [...(came.length ? (["net"] as const) : []), ...(key === "answered" ? (["key"] as const) : [])];
    return { state: ways.length ? "open" : "hold", ways };
  } finally {
    (line as ReturnType<typeof lineTo> | null)?.end();
    frame.remove();
  }
}

/** Tries them now, once per start; again only where nothing could be tried. */
export function tryWalls(): Promise<Walls> {
  if (now.state === "hold" || now.state === "open") return Promise.resolve(now);
  if (!isTauri()) return Promise.resolve(become({ state: "unsure", ways: [] }));
  if (!running) {
    become({ state: "trying", ways: [] });
    running = tryThem()
      .catch((): Walls => ({ state: "unsure", ways: [] }))
      .then((w) => {
        running = null;
        return become(w);
      });
  }
  return running;
}

/** At the start of the app, once it has settled. */
export function tryWallsSoon(): () => void {
  if (!isTauri()) return () => {};
  const t = setTimeout(() => void tryWalls(), AFTER_MS);
  return () => clearTimeout(t);
}

export const wallsNow = (): Walls => now;
export function useWalls(): Walls {
  return useSyncExternalStore((on) => (listeners.add(on), () => listeners.delete(on)), wallsNow, wallsNow);
}
