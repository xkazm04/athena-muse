// Who draws each stage: each stage's owner registers it here (setup, build-up, use with its block
// renderers, develop, settings, a project's twin, and the places: home, projects, a project's page,
// Athena's, the page where she is chosen, and the one where an
// Athena of one's own is made). See shell/README.md. A stage comes when it is first shown, and the others while
// the window has nothing else to do; how a card reads on the sheet comes with the window, since a card can be opened
// anywhere.

import "./sheets"; // first: before anything here brings a sheet of its own
import { useLayoutEffect, useState } from "react";
import { create } from "zustand";
import { bringAvatar, registerAvatar } from "./avatar/register";
import { registerMaking } from "./making/register";
import { PAGES } from "./shell/pages";
import { registerCard, registerStage, useRegistry } from "./shell/registry";
import type { StageKey } from "./shell/types";
import { registerRuns } from "./runs/register";
import { registerStanding } from "./standing/register";
import { describeTwinCard } from "./twins/card";

interface Later {
  /** The stages that come together. What the window knows of them before they are there: shell/pages.ts. */
  stages: readonly StageKey[];
  /** Brings them, and registers each in the place of its stand-in. */
  bring: () => Promise<unknown>;
}

const LATER: readonly Later[] = [
  {
    stages: ["home", "projects", "many", "project", "athena", "lab", "devices", "monitoring"],
    bring: () => import("./places/register").then((m) => m.registerPlaces()),
  },
  { stages: ["use"], bring: () => import("./use/register").then((m) => m.registerUse()) },
  { stages: ["settings"], bring: () => import("./settings/ask/Ask").then((m) => registerStage({ key: "settings", ...PAGES.settings, Component: m.Ask })) },
  { stages: ["avatar"], bring: bringAvatar },
  { stages: ["build"], bring: () => import("./journey/register").then((m) => m.registerBuildStage()) },
  { stages: ["develop"], bring: () => import("./develop/DevelopStage").then((m) => registerStage({ key: "develop", ...PAGES.develop, Component: m.DevelopStage })) },
  { stages: ["twin"], bring: () => import("./twins/TwinStage").then((m) => registerStage({ key: "twin", ...PAGES.twin, Component: m.TwinStage })) },
  { stages: ["setup"], bring: () => import("./setup/SetupStage").then((m) => registerStage({ key: "setup", ...PAGES.setup, Component: m.SetupStage, steps: m.setupSteps })) },
];

const brought = new Map<Later, Promise<unknown>>();
function bring(later: Later): Promise<unknown> {
  let one = brought.get(later);
  if (!one) {
    one = later.bring();
    brought.set(later, one);
    // a stage that could not be read is asked for again the next time it is shown
    one.catch(() => brought.delete(later));
  }
  return one;
}

/** Brings the stage that is about to be shown. */
export function bringStage(key: StageKey): Promise<unknown> {
  const later = LATER.find((l) => l.stages.includes(key));
  return later ? bring(later) : Promise.resolve();
}

/** Brings all of them, one after another, each when the window has nothing else to do. */
export async function bringRest(quiet: () => Promise<void> = idle): Promise<void> {
  for (const later of LATER) {
    await quiet();
    await bring(later).catch(() => undefined);
  }
}

const idle = () =>
  new Promise<void>((done) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => done(), { timeout: 5000 });
    else setTimeout(done, 200);
  });

/** A stage is on its way to a window that shows nothing in its place: the line of the start stays until it is there. */
export const useOnItsWay = create<{ stage: boolean }>(() => ({ stage: false }));

/** Stands in for a stage until it is there; then its owner is registered in this one's place. */
function OnItsWay({ of }: { of: Later }) {
  const [failed, setFailed] = useState<unknown>(null);
  useLayoutEffect(() => {
    let here = true;
    useOnItsWay.setState({ stage: true });
    bring(of).catch((e: unknown) => here && setFailed(e));
    return () => {
      here = false;
      useOnItsWay.setState({ stage: false });
    };
  }, [of]);
  if (failed) throw failed;
  return <div className="lm-canvas" aria-busy="true" />;
}

export function registerShellStages(): void {
  registerAvatar(); // it holds its place itself: it has the whole window before its page is there
  registerMaking(); // it brings its own page, and only when somebody goes there
  registerRuns();
  registerStanding();
  registerCard("twin_send", describeTwinCard);
  registerCard("twin_send_web", describeTwinCard);
  for (const later of LATER) {
    const Component = () => <OnItsWay of={later} />;
    for (const key of later.stages) if (!useRegistry.getState().stages[key]) registerStage({ key, ...PAGES[key], Component });
  }
}

registerShellStages();
