// Which home a test stands in, and what is told there, as the daemon tells it.

import type { HomeFind, HomeMark, HomeView, HomeWait, SpaceSummary } from "../../../lib/contract";
import { aProject } from "../../../testing/made";
import { type HomeKind, useHomeKind } from "../kind";

/** The person has chosen this one; without it a test stands in the home the window opens on. */
export const homeIs = (kind: HomeKind): void => useHomeKind.getState().choose(kind);

/** The moment every test of Home happens at: a Sunday, twenty to eight in the evening, by this computer's clock. */
export const NOW = new Date(2026, 11, 27, 19, 40).getTime();
/** An hour of a day before that Sunday (0: that day itself, -1: the next), as the daemon writes moments. */
export const at = (hour: number, daysBefore = 0): string => new Date(2026, 11, 27 - daysBefore, Math.floor(hour), Math.round((hour % 1) * 60)).toISOString();

export const cafe = aProject({ id: "spc_cafe", name: "Café on Linden Street", used: at(19.2), updated: at(19.2) });
export const flat = aProject({ id: "spc_flat", name: "Flat in the old town", used: at(14), updated: at(14), hue: 210 });
export const shed = aProject({ id: "spc_shed", name: "Garden shed", used: at(10, 19), updated: at(10, 19), hue: 90 });
export const oven = aProject({ id: "spc_oven", name: "Who can repair our bread oven?", life: "once", expires: at(19.7, -5), used: at(9, 1), updated: at(9, 1), hue: 30 });
export const PLACES: SpaceSummary[] = [cafe, flat, shed, oven];

export const wait = (over: Partial<HomeWait> = {}): HomeWait => ({ kind: "draft", space_id: "spc_cafe", ref: "drf_1", title: "Reply to the coffee roaster", since: at(17.6), ...over });
export const find = (over: Partial<HomeFind> = {}): HomeFind => ({ space_id: "spc_flat", n: 3, at: at(8), ...over });
export const mark = (over: Partial<HomeMark> = {}): HomeMark => ({ kind: "found", space_id: "spc_flat", at: at(8), title: "New flats under €320,000", n: 3, ...over });

/** What the daemon tells of `PLACES` at `NOW`: nothing waits and nothing happened, but for what `over` says. */
export function aHome(over: Partial<HomeView> = {}): HomeView {
  const waits = over.waits ?? [];
  const done = over.done ?? [];
  const next = over.next ?? [];
  const waits_in: Record<string, number> = {};
  for (const { space_id } of waits) waits_in[space_id] = (waits_in[space_id] ?? 0) + 1;
  return {
    at: new Date(NOW).toISOString(),
    since: at(19.7, 1),
    waits,
    waits_total: waits.length,
    waits_in,
    finds: [],
    done,
    done_total: done.length,
    news: {},
    going: [],
    next,
    next_total: next.length,
    days: { until: "2026-12-27", spaces: { spc_cafe: [[0, 6], [1, 4], [8, 9]], spc_flat: [[0, 2], [5, 3]], spc_shed: [[19, 3]] } },
    first: at(9, 40),
    ...over,
  };
}
