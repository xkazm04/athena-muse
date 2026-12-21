// What a project may bring to its build-up (DESIGN.md "1 Build-up"): its own question kinds, drawn on
// the question card, and its own blueprint shapes. The engine draws choice, multi, scale and assume
// itself; the intakes register pick, calibrate, sort and place, each with its views, here. A registered
// kind still answers with the question's option values (ADR 0080 §4); what the person did on its
// material travels beside them as the answer's payload.

import type { ComponentType } from "react";
import { create } from "zustand";
import type { Blueprint, BuildUp, BuildUpPlan, IntakeMode, KindPayload, Question } from "../../lib/contract";
import type { ShownPart } from "./rules";

/** What a registered kind can read and do. */
export interface KindProps {
  q: Question;
  buildup: BuildUp;
  plan: BuildUpPlan;
  /** The answer so far, if this question was answered (reopened to change it). */
  value: string[] | undefined;
  payload: KindPayload | undefined;
  /** Athena's suggestion. */
  suggest: string[];
  /** An answer is on its way: the kind waits. */
  busy: boolean;
  /** Shows what these values would change on the blueprint and in the picture; null clears it. */
  preview: (values: string[] | null) => void;
  /** Answers with these values, and what the person did on the material. */
  answer: (values: string[], payload?: KindPayload) => void;
  /** Her words about what just happened on the material. */
  say: (text: string) => void;
  /** Calm or reduced motion: land at once. */
  stilled: boolean;
}

export interface KindDef {
  Component: ComponentType<KindProps>;
  /** False hides the card's "I suggest …" line (the kind shows its suggestion itself). */
  because?: boolean;
  /** The kind keeps its own "Why I ask" beside the material (a wide intake's left column). */
  side?: boolean;
}

/** Which registered view draws a question: `<kind>.<material.extra.view>` first, else `<kind>`. */
export function kindKeys(q: Question): string[] {
  const view = q.material?.extra?.view;
  return typeof view === "string" && view ? [`${q.kind}.${view}`, q.kind] : [q.kind];
}

/** What a blueprint archetype draws from. */
export interface ArchetypeProps {
  parts: ShownPart[];
  links: Blueprint["links"];
  /** Beside the question (a wing), or the blueprint opened whole. */
  narrow: boolean;
  preview: boolean;
  plan: BuildUpPlan | undefined;
  buildup: BuildUp;
  /** The answers as served, for a shape that reads them (a matrix's rows). */
  answers: Record<string, string[]>;
  /** The parts that just came in or changed, for their pulse. */
  fresh: ReadonlySet<string>;
}

export interface ArchetypeDef {
  Component: ComponentType<ArchetypeProps>;
}

interface JourneyRegistry {
  kinds: Record<string, KindDef>;
  archetypes: Record<string, ArchetypeDef>;
  /** How each intake lays out the stage: `interview` stands mid-stage; the others keep the panel wide. */
  wide: Partial<Record<IntakeMode, boolean>>;
}

export const useJourneyRegistry = create<JourneyRegistry>()(() => ({ kinds: {}, archetypes: {}, wide: {} }));

/** Registers a question kind, or one of its views (`pick.lens`); answers the function that takes it back. */
export function registerKind(name: string, def: KindDef): () => void {
  const before = useJourneyRegistry.getState().kinds[name];
  useJourneyRegistry.setState({ kinds: { ...useJourneyRegistry.getState().kinds, [name]: def } });
  return () => {
    if (useJourneyRegistry.getState().kinds[name] !== def) return;
    const kinds = { ...useJourneyRegistry.getState().kinds };
    if (before) kinds[name] = before;
    else delete kinds[name];
    useJourneyRegistry.setState({ kinds });
  };
}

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

/** An intake whose material needs the stage keeps the panel wide and the blueprint in a wing. */
export function registerIntake(mode: IntakeMode, { wide }: { wide: boolean }): void {
  useJourneyRegistry.setState({ wide: { ...useJourneyRegistry.getState().wide, [mode]: wide } });
}

export function kindOf(q: Question): KindDef | undefined {
  const kinds = useJourneyRegistry.getState().kinds;
  for (const k of kindKeys(q)) if (kinds[k]) return kinds[k];
  return undefined;
}

export function useKind(q: Question | null): KindDef | undefined {
  const kinds = useJourneyRegistry((s) => s.kinds);
  if (!q) return undefined;
  for (const k of kindKeys(q)) if (kinds[k]) return kinds[k];
  return undefined;
}

// ---------- a kind's keys ----------

/** A kind's own keys while its card is open: digits, arrows and Enter belong to it. True when used. */
export type KindKeys = (e: KeyboardEvent) => boolean;

let kindKeysNow: KindKeys | null = null;

export function setKindKeys(fn: KindKeys | null): void {
  kindKeysNow = fn;
}

export function kindKeysHandler(): KindKeys | null {
  return kindKeysNow;
}
