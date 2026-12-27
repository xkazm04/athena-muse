// The page as the conversation asks it (talk/meet.ts `Page`): where a card hangs, the field at the foot, the
// light the window stands in, and the ways out of the meeting.

import * as api from "../../../lib/api";
import { useMain } from "../../../main/store";
import { dateFormat } from "../../locale/format";
import { makeNeed, openNeed } from "../../needs/store";
import { useWalk } from "../../setup/walk";
import { handOver } from "../home";
import { PALETTE_OF } from "../lights";
import type { Page } from "../talk/meet";
import type { Light } from "../types";
import { undo, workOn } from "./work";

const CZECH = /^(cs|sk)\b/i;
const CZECH_ZONES: readonly string[] = ["Europe/Prague", "Europe/Bratislava"];

/** Whatever stands in this light: the page's colours, and what each part of it asks for. */
export function dress(root: HTMLElement, light: Light): void {
  root.dataset.light = light;
  root.dataset.palette = PALETTE_OF[light];
}

/** Names are written with their marks where Czech or Slovak is spoken. */
export function atHome(languages: readonly string[], zone: string): boolean {
  return languages.some((l) => CZECH.test(l)) || CZECH_ZONES.includes(zone);
}

/** It was made by a meeting that was interrupted, and nobody has thrown it away since. */
const stands = async (id: string): Promise<boolean> => !!(await api.needs().catch(() => null))?.needs.some((n) => n.id === id);

export function createPage(root: HTMLElement, input: () => HTMLInputElement | null): Page {
  const cards = () => [...root.querySelectorAll<HTMLElement>('.lm-mt-deck[data-hang="down"] [data-card]')].filter((c) => c.tabIndex >= 0 || c.closest(".lm-seats"));
  return {
    size: () => ({ w: root.clientWidth || innerWidth, h: root.clientHeight || innerHeight }),
    box(card) {
      const el = root.querySelector(`[data-card="${CSS.escape(card)}"]`);
      if (!el) return null;
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return right > left ? { left, top, right, bottom } : null;
    },
    step(by) {
      const all = cards();
      if (!all.length) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length;
      all[next]?.focus();
    },
    field: {
      focus: () => input()?.focus(),
      blur: () => input()?.blur(),
      text: () => input()?.value ?? "",
      set(text) {
        const el = input();
        if (el) el.value = text;
      },
    },
    dress: (light) => dress(root, light),
    home: () => atHome(navigator.languages ?? [navigator.language], dateFormat({}).resolvedOptions().timeZone),
    begin: async (words, wish, made) => (made && (await stands(made)) ? made : makeNeed(words, wish)),
    work: workOn,
    undo: (id) => void undo(id),
    // where she has begun already nothing is asked again: it is only looked at
    open: ({ id, words, begun }) => openNeed(id, begun ? null : words),
    leave(words) {
      useMain.getState().navigate({ view: "home" });
      handOver(words ?? "");
    },
    plain(met) {
      if (met)
        useWalk.getState().set((w) => {
          w.seen = true;
        });
      useMain.getState().navigate({ view: "setup", step: "engine" });
    },
  };
}
