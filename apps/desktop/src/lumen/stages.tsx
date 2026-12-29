// Who draws each stage: each stage's owner registers it here (setup, build-up, use with its block
// renderers, develop, settings, the twins, and the places: home, projects, a project's page,
// Athena's, and the page where she is chosen). See shell/README.md. A stage comes when it is first shown, and the others while
// the window has nothing else to do; how a card reads on the sheet comes with the window, since a card can be opened
// anywhere.

import "./sheets"; // first: before anything here brings a sheet of its own
import { useLayoutEffect, useState } from "react";
import { create } from "zustand";
import { bringAvatar, registerAvatar } from "./avatar/register";
import { registerCard, registerStage, useRegistry } from "./shell/registry";
import type { StageKey, StageOwner } from "./shell/types";
import { registerRuns } from "./runs/register";
import { registerStanding } from "./standing/register";
import { describeTwinCard } from "./twins/card";

interface Later {
  /** The stages that come together, with what the Blueprint chip does on each. */
  stages: Partial<Record<StageKey, StageOwner["blueprint"]>>;
  /** Those that have the window from the first moment, before they are there (`StageOwner.open`). */
  open?: readonly StageKey[];
  /** Brings them, and registers each in the place of its stand-in. */
  bring: () => Promise<unknown>;
}

const LATER: readonly Later[] = [
  {
    stages: { home: "none", projects: "none", many: "none", project: "none", athena: "none", lab: "none", devices: "none", monitoring: "none" },
    open: ["athena", "monitoring", "devices"],
    bring: () => import("./places/register").then((m) => m.registerPlaces()),
  },
  { stages: { use: "panels" }, bring: () => import("./use/register").then((m) => m.registerUse()) },
  { stages: { settings: "none" }, open: ["settings"], bring: () => import("./settings/ask/Ask").then((m) => registerStage({ key: "settings", Component: m.Ask, blueprint: "none", open: true })) },
  { stages: { avatar: "none" }, bring: bringAvatar },
  { stages: { build: "key" }, bring: () => import("./journey/register").then((m) => m.registerBuildStage()) },
  { stages: { develop: "none" }, bring: () => import("./develop/DevelopStage").then((m) => registerStage({ key: "develop", Component: m.DevelopStage, blueprint: "none" })) },
  { stages: { twins: "none" }, bring: () => import("./twins/register").then((m) => m.registerTwins()) },
  { stages: { setup: "key" }, bring: () => import("./setup/SetupStage").then((m) => registerStage({ key: "setup", Component: m.SetupStage, steps: m.setupSteps, blueprint: "key" })) },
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
  const later = LATER.find((l) => key in l.stages);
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
  registerRuns();
  registerStanding();
  registerCard("twin_send", describeTwinCard);
  registerCard("twin_send_web", describeTwinCard);
  for (const later of LATER) {
    const Component = () => <OnItsWay of={later} />;
    for (const [key, blueprint] of Object.entries(later.stages) as [StageKey, StageOwner["blueprint"]][])
      if (!useRegistry.getState().stages[key]) registerStage({ key, Component, blueprint, open: later.open?.includes(key) });
  }
}

registerShellStages();
