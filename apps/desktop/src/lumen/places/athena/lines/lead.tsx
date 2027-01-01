// What the line into the four parts is made with (ADR 0228): the sentence each of them says now, how much there is in it, where
// she stands, and what happens when one is pointed at or pressed. The page's stores are read here and nowhere else.

import { useEffect, useMemo, useState } from "react";
import type { AthenaIn } from "../../../../main/route";
import { useMain } from "../../../../main/store";
import type { Stand } from "../../../her/scene";
import { useHer } from "../../../her/store";
import { frameOf } from "../../../home/poses";
import { t, useLocale } from "../../../locale/t";
import { OVAL } from "../../../meeting/stage/camera";
import { goTo, usePlaces } from "../kit";
import { type Day, openingOf } from "../model";
import { useAthena } from "../store";
import { dayName } from "../words";
import type { At } from "./way";

export interface LeadProps {
  days: ReadonlyMap<string, Day>;
  now: number;
  w: number;
  h: number;
}

/** What one of them says now: her own sentence, and in a few words how much there is, or what waits. */
export interface Told {
  words: string;
  much: string;
  needs?: boolean;
}

export function useTold(days: LeadProps["days"], now: number): Record<AthenaIn, Told> {
  const [pages, sums, facts, kept] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts), useAthena((s) => s.kept)];
  const spaces = useMain((s) => s.spaces);
  const places = usePlaces();
  const locale = useLocale();
  return useMemo(() => {
    const reading = (part: { problem: string }): Told => ({ words: part.problem || t("athena.reading"), much: "" });
    const ofDays = (): Told => {
      if (!pages.data || !sums.data) return reading(pages.data ? sums : pages);
      const page = pages.data.rows[0];
      const last = [...days.values()].filter((d) => d.did).sort((a, b) => b.key.localeCompare(a.key))[0];
      const needs = !!last?.waiting && (!page || last.key >= page.day);
      const much = (day: string) => (needs ? t("athena.days.waits") : dayName(day, now));
      // a page of long ago says nothing of now
      if (page && (!last || page.day >= last.key)) return { words: openingOf(page.page), much: much(page.day), needs };
      if (!last) return { words: t("athena.days.none"), much: "" };
      const names = last.spaces.flatMap((id) => places.find((s) => s.id === id)?.name ?? []);
      return { words: names.length ? t("athena.days.last", { n: names.length, name: names[0]! }) : t("athena.days.last.us"), much: much(last.key), needs };
    };
    const ofProjects = (): Told => {
      if (!kept.data) return reading(kept);
      const n = spaces.reduce((a, s) => a + s.counts.facts, 0);
      if (!n) return { words: t("athena.projects.none.short"), much: "" };
      const much = t("athena.count.projects", { n, of: t("athena.count.projects.of", { n: spaces.filter((s) => s.counts.facts).length }) });
      return { words: kept.data[0]?.line ?? much, much };
    };
    const always = facts.data?.standing ?? [];
    const ofYou = (): Told => {
      if (!facts.data) return reading(facts);
      const plain = facts.data.rows.find((f) => !f.always) ?? facts.data.rows[0];
      return plain ? { words: plain.line, much: t("athena.count.you", { n: facts.data.total }) } : { words: t("athena.you.none.short"), much: "" };
    };
    const ofUs = (): Told => {
      if (!facts.data) return reading(facts);
      const newest = [...always].sort((a, b) => b.created.localeCompare(a.created))[0];
      return newest ? { words: newest.line, much: t("athena.count.us", { n: always.length }) } : { words: t("athena.us.none"), much: "" };
    };
    return { days: ofDays(), projects: ofProjects(), you: ofYou(), us: ofUs() };
  }, [pages, sums, facts, kept, spaces, places, days, now, locale]); // eslint-disable-line react-hooks/exhaustive-deps -- the words are the language's
}

/** What she says over all four of them. */
export function useSays(): string {
  const [pages, sums, facts] = [useAthena((s) => s.pages.data), useAthena((s) => s.sums.data), useAthena((s) => s.facts.data)];
  if (pages && sums && facts && !pages.rows.length && !sums.rows.length && !facts.total) return t("athena.new");
  const always = facts?.standing?.length ?? 0;
  const known = (facts?.total ?? 0) - always;
  return known > 1 && always > 1 ? t("athena.say", { n: known, always }) : t("athena.say.few");
}

/** Which one is pointed at. She looks there, and a press goes in. */
export function useNear(at: (part: AthenaIn) => At) {
  const [near, setNear] = useState<AthenaIn | null>(null);
  const her = useHer((s) => s.her);
  const on = (part: AthenaIn, is: boolean) => {
    setNear((had) => (is ? part : had === part ? null : had));
    her?.look(is ? [...at(part)] : "you");
  };
  const hold = (part: AthenaIn) => ({
    "data-near": near === part ? "" : undefined,
    onClick: () => {
      her?.look("you");
      goTo({ in: part });
    },
    onPointerEnter: () => on(part, true),
    onPointerLeave: () => on(part, false),
    onFocus: () => on(part, true),
    onBlur: () => on(part, false),
  });
  return { near, hold };
}

/** Words or a drawing stand there, in px of the window: what she is made of steps back behind them, and what sits on the line
 *  makes room. */
export function useVeil(left: number, top: number, right: number, bottom: number, gone = false): void {
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  useEffect(() => {
    if (!her || !there) return;
    her.words({ left, top, right, bottom }, gone);
    return () => her.words(null);
  }, [her, there, left, top, right, bottom, gone]);
}

// ---------- where she stands ----------

/** A form that stands on the line is TALL times as high as the oval's half (home/poses.ts). */
const TALL = 2.355;
/** Between the bar and the oval. */
const OVER = 16;
/** She fades out over so much of the window's height above what stands between her and the line. */
const FADES = 0.12;

export interface Lies {
  stand: Stand;
  /** Px of the window: the line, and the oval around her. */
  ly: number;
  oval: { x: number; y: number; ry: number };
  /** Px for one unit of her world. */
  unit: number;
}
/** `line` and `x` are shares of the window; `under`: the px between the oval and the line, where words are. */
export function liesAt(w: number, h: number, { line, x = 0.5, under = 0, wide = 0.185, high = 1 }: { line: number; x?: number; under?: number; wide?: number; high?: number }): Lies {
  const { bar } = frameOf(h);
  const ly = Math.round(h * line) + 0.5;
  const free = ly - bar - OVER;
  const ry = Math.min((free * high - under) / 2, w * wide);
  const unit = ry / OVAL.ry;
  const oval = { x: w * x, y: ly - under - ry, ry };
  const cutA = line - Math.max(0.02, (under * 0.86) / h);
  return {
    ly,
    oval,
    unit,
    stand: { line: ly / h, her: { eyeX: oval.x / w, eyeY: oval.y / h, zoom: Math.min(h, w / 1.12) / unit, near: (TALL * ry) / ly, ringA: 0, ringR: 1, cutA, cutB: cutA - FADES, field: 1, below: 0.35, turn: x < 0.4 ? 0.2 : 0 } },
  };
}
