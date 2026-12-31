// What the build-up's stage draws by name: the blueprint shapes (archetypes), and which intakes give the
// panel the stage's width. And the keys of the question that is open.

import type { ComponentType } from "react";
import { create } from "zustand";
import type { Blueprint, IntakeMode } from "../../lib/contract";
import type { ShownPart } from "./rules";

/** What a blueprint archetype draws from. */
export interface ArchetypeProps {
  parts: ShownPart[];
  links: Blueprint["links"];
  /** Beside the question (a wing), or the blueprint opened whole. */
  narrow: boolean;
  preview: boolean;
  /** The parts that just came in or changed, for their pulse. */
  fresh: ReadonlySet<string>;
}

export interface ArchetypeDef {
  Component: ComponentType<ArchetypeProps>;
}

interface JourneyRegistry {
  archetypes: Record<string, ArchetypeDef>;
  /** How each intake lays out the stage: `interview` stands mid-stage; the others keep the panel wide. */
  wide: Partial<Record<IntakeMode, boolean>>;
}

export const useJourneyRegistry = create<JourneyRegistry>()(() => ({ archetypes: {}, wide: {} }));

export function registerArchetype(name: string, def: ArchetypeDef): () => void {
  const before = useJourneyRegistry.getState().archetypes[name];
  useJourneyRegistry.setState({ archetypes: { ...useJourneyRegistry.getState().archetypes, [name]: def } });
  return () => {
    if (useJourneyRegistry.getState().archetypes[name] !== def) return;
    const archetypes = { ...useJourneyRegistry.getState().archetypes };
    if (before) archetypes[name] = before;
    else delete archetypes[name];
    useJourneyRegistry.setState({ archetypes });
  };
}

/** A wide intake keeps the panel wide and the blueprint in a wing. */
export function registerIntake(mode: IntakeMode, { wide }: { wide: boolean }): void {
  useJourneyRegistry.setState({ wide: { ...useJourneyRegistry.getState().wide, [mode]: wide } });
}

// ---------- the question's keys ----------

/** A question's own keys while its card is open: digits, arrows and Enter belong to it. True when used. */
export type KindKeys = (e: KeyboardEvent) => boolean;

let kindKeysNow: KindKeys | null = null;

export function setKindKeys(fn: KindKeys | null): void {
  kindKeysNow = fn;
}

export function kindKeysHandler(): KindKeys | null {
  return kindKeysNow;
}
