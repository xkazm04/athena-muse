// A simulated daemon for one lab, for tests: the routes' own rules (docs/features/think-lab.md) over a lab in
// memory. An answer applies its option's changes at once; words wait until the test reads them; an undo puts
// the last round back, its question first. Everything it is asked is in `asked`.

import { LAB_LOOSE } from "../../../lib/contract";
import type { Mock } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, ChangeWay, Lab, LabChange, LabChanged, LabMoved, LabOffer, LabOfferBody, LabPlaces, LabPoint, LabRound, LabSheet } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";

type Refusal = { status: number; error: DaemonError["error"]; reason: string };
const gone = (reason: string) => new DaemonError(404, "unknown_ref", reason);

const turnOf = (reply: string, wants: string[]): Partial<LabRound> => ({ reply: [reply, ...wants].join("\n"), ...(wants.length ? { wants } : {}) });

export class FakeLab {
  lab: Lab;
  asked: string[] = [];
  /** The window hears of a change before the act is answered, as it may from the daemon. */
  early = false;
  /** The next call of a route is refused with this. */
  refuse: Partial<Record<string, Refusal>> = {};
  /** Words waiting to be read: what the reading would change, or why it could not. */
  reading: { read: (changes?: LabChange[], reply?: string, offer?: LabOffer) => void; fail: (status: number, reason: string) => void; /** While she talks: her answer comes, and what was said is still to be put on the map. */ tell: (reply: string, wants?: string[]) => void } | null = null;
  /** Every round, newest first. */
  rounds: LabRound[] = [];
  private before: { lab: Lab; round: LabRound }[] = [];
  /** What the newest step back took away, until something else comes. */
  private ahead: { at: number; lab: Lab; before: { lab: Lab; round: LabRound } } | null = null;
  private listeners = new Set<(e: AppEvent) => void>();

  /** Where things stand, as it was put here. */
  places: LabPlaces = { offs: [], depth: 1, own: [], sides: [] };

  constructor(lab: Lab) {
    this.lab = structuredClone(lab);
    const route = <A extends unknown[], R>(name: string, fn: (...a: A) => R) =>
      async (...a: A) => {
        this.asked.push(name);
        const no = this.refuse[name];
        if (no) {
          delete this.refuse[name];
          throw new DaemonError(no.status, no.error, no.reason);
        }
        const answer = structuredClone(await fn(...a));
        if (this.early && ["hand", "undo", "again"].includes(name)) {
          this.emit({ type: "lab_changed", space_id: this.lab.space_id, lab_rev: this.lab.rev });
          await new Promise((r) => setTimeout(r, 120));
        }
        return answer;
      };
    const on = (mocked: unknown, impl: unknown) => (mocked as Mock).mockImplementation(impl as never);
    on(api.lab, route("read", () => this.lab));
    on(api.thinkLab, route("think", () => this.lab));
    on(api.labRounds, route("rounds", () => this.rounds));
    on(api.sheetInLab, route("sheet", () => {
      this.lab.doing = [{ id: "d_sheet", what: "sheet", since: "2026-12-26T10:00:00Z" }];
      delete this.lab.trouble;
      return this.lab;
    }));
    on(api.stopLab, route("stop", () => ((this.lab.doing = []), this.lab)));
    on(api.answerLab, route("answer", (_id: string, b: { ask_id: string; option_id?: string; skip?: boolean }) => this.answer(b)));
    on(api.keepInLab, route("keep", (_id: string, b: { ids: string[]; keep: boolean }) => this.keep(b.ids, b.keep)));
    on(api.decideIdea, route("idea", (_id: string, idea: string, b: { take: boolean }) => this.idea(idea, b.take)));
    on(api.wayInLab, route("way", (_id: string, b: { way: ChangeWay }) => {
      if (b.way === "ask") this.lab.way = "ask";
      else delete this.lab.way;
      this.lab.rev += 1;
      return this.lab;
    }));
    on(api.handInLab, route("hand", (_id: string, b: { changes: LabChange[] }) => this.commit("hand", b.changes, {})));
    on(api.offerInLab, route("offer", (_id: string, b: LabOfferBody) => this.settle(b)));
    // where things stand is no step of the design: it is not among what was asked
    on(api.labPlaces, async () => structuredClone(this.places));
    on(api.placeInLab, async (_id: string, b: LabPlaces) => {
      this.places = structuredClone(b);
      return structuredClone(this.places);
    });
    on(api.undoInLab, route("undo", () => this.undo()));
    on(api.againInLab, route("again", () => this.again()));
    on(api.sayInLab, route("say", (_id: string, b: { text: string }) => new Promise<LabMoved>((ok, no) => {
      const over = () => (this.reading = null);
      this.reading = {
        read: (changes = [], reply, offer) => (over(), ok(this.commit("words", changes, { said: b.text, ...(reply ? { reply } : {}) }, undefined, (lab) => (offer && (lab.offer = offer), [])))),
        tell: (reply, wants = []) => {
          over();
          const made = this.commit("words", [], { said: b.text, ...turnOf(reply, wants) }, undefined, (lab) => ((lab.doing = [{ id: "d_map", what: "map", since: "2026-12-26T10:00:00Z" }]), []));
          this.lab.turn = made.round;
          ok(made);
        },
        fail: (status, reason) => (over(), no(new DaemonError(status, status === 409 ? "space_busy" : "engine_unavailable", reason))),
      };
    })));
  }

  readonly subscribe = (fn: (e: AppEvent) => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  /** Something of hers moved: the window hears of it and reads again. */
  move(change: (lab: Lab) => void, commit = false): void {
    change(this.lab);
    if (commit) this.lab.rev += 1;
    this.emit({ type: "lab_changed", space_id: this.lab.space_id, lab_rev: this.lab.rev });
  }
  /** What the person had asked her to look up is answered, some rounds later; `finds` adds a draft with it. */
  lookedUp(what: string, reply: string, finds?: LabPoint): void {
    const n = this.lab.rounds + 1;
    this.rounds = [{ id: `r_${n}`, n, at: "2026-12-26T10:00:00Z", source: "page", changed: finds ? [{ id: finds.id, what: "new" }] : [], reply, looked_up: what }, ...this.rounds];
    this.move((lab) => {
      lab.rounds = n;
      if (finds) lab.points = [...lab.points, finds];
    }, !!finds);
  }
  /** What they said is on the map: a round of its own, which goes back with their words. */
  put(changes: LabChange[], over: Partial<LabRound> = {}, also: (lab: Lab) => void = () => undefined): void {
    this.commit("put", changes, over, undefined, (lab) => (also(lab), (lab.doing = []), []));
    this.move(() => undefined);
  }
  /** The page is written: it comes with the lab, and the design does not move. */
  written(sheet: LabSheet): void {
    this.move((lab) => void ((lab.sheet = sheet), (lab.doing = [])));
  }
  /** She speaks by herself, after a pick or an idea. */
  speak(reply: string, wants: string[] = []): void {
    const { round } = this.commit("draft", [], turnOf(reply, wants), undefined, (lab) => ((lab.doing = []), []));
    this.move((lab) => void (lab.turn = round));
  }
  emit(e: AppEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  private answer({ ask_id, option_id, skip }: { ask_id: string; option_id?: string; skip?: boolean }): LabMoved {
    const ask = this.lab.asks.find((a) => a.id === ask_id);
    if (!ask) throw gone("That question is not waiting any more.");
    if (skip) return this.commit("answer", [], { ask: ask.ask }, ask_id);
    const option = ask.options.find((o) => o.id === option_id);
    if (!option) throw gone("That answer no longer fits the design.");
    return this.commit("answer", option.changes, { ask: ask.ask, answer: option.label }, ask_id);
  }
  private keep(ids: string[], on: boolean): LabMoved {
    if (!on) return this.commit("keep", ids.map((id) => ({ do: "point_out", id, why: "You left it out." })), {});
    return this.commit("keep", [], {}, undefined, (lab) => {
      for (const p of lab.points) if (ids.includes(p.id)) p.state = "kept";
      return ids.map((id) => ({ id, what: "kept" }));
    });
  }
  private idea(id: string, take: boolean): LabMoved {
    const idea = this.lab.ideas.find((i) => i.id === id);
    if (!idea) throw gone("That idea is not waiting any more.");
    return this.commit("idea", take ? idea.changes : [], { idea: idea.name, taken: take }, undefined, (lab) => {
      lab.ideas = lab.ideas.filter((i) => i.id !== id);
      return [];
    });
  }
  private settle({ take, leave }: LabOfferBody): LabMoved {
    const parts = this.lab.offer?.parts ?? [];
    if ([...take, ...leave].some((id) => !parts.some((p) => p.id === id))) throw gone("That part of what she would change is not waiting any more.");
    const needs = (id: string): string[] => [id, ...(parts.find((p) => p.id === id)?.needs ?? []).flatMap(needs)];
    const yes = new Set(take.flatMap(needs));
    const no = new Set(parts.filter((p) => needs(p.id).some((id) => leave.includes(id))).map((p) => p.id));
    const taken = parts.filter((p) => yes.has(p.id));
    return this.commit("offer", taken.flatMap((p) => p.changes), { ...(yes.size ? { took: yes.size } : {}), ...(no.size ? { left: no.size } : {}) }, undefined, (lab) => {
      const rest = parts.filter((p) => !yes.has(p.id) && !no.has(p.id)).map((p) => ({ ...p, needs: p.needs?.filter((id) => !yes.has(id)) }));
      if (rest.length) lab.offer = { ...lab.offer!, parts: rest };
      else delete lab.offer;
      return [];
    });
  }
  private undo(): LabMoved {
    const last = this.before.pop();
    if (!last) throw new DaemonError(400, "bad_request", "There is nothing to take back.");
    const now = this.lab;
    const was = new Set(last.lab.points.map((p) => p.id));
    const here = new Set(now.points.map((p) => p.id));
    const changed: LabChanged[] = [
      ...now.points.filter((p) => !was.has(p.id)).map((p): LabChanged => ({ id: p.id, what: "out" })),
      ...last.lab.points.filter((p) => !here.has(p.id)).map((p): LabChanged => ({ id: p.id, what: "new" })),
    ];
    const n = now.rounds + 1;
    // its question comes back in front
    const asks = [...last.lab.asks.filter((a) => a.ask === last.round.ask), ...last.lab.asks.filter((a) => a.ask !== last.round.ask)];
    this.lab = { ...last.lab, asks, rev: now.rev + 1, rounds: n, doing: [], last: this.before[this.before.length - 1]?.round };
    const round: LabRound = { id: `r_${n}`, n, at: "2026-12-26T10:00:00Z", source: "undo", changed, of: last.round.id };
    this.rounds = [round, ...this.rounds];
    this.ahead = { at: n, lab: now, before: last };
    return { lab: this.lab, round };
  }
  private again(): LabMoved {
    const ahead = this.ahead;
    if (!ahead || ahead.at !== this.lab.rounds) throw new DaemonError(400, "bad_request", "There is nothing to take back.");
    const n = this.lab.rounds + 1;
    this.before.push(ahead.before);
    this.ahead = null;
    this.lab = { ...ahead.lab, rev: this.lab.rev + 1, rounds: n, last: ahead.before.round };
    const round: LabRound = { id: `r_${n}`, n, at: "2026-12-26T10:00:00Z", source: "again", changed: [], of: `r_${ahead.at}` };
    this.rounds = [round, ...this.rounds];
    return { lab: this.lab, round };
  }

  /** One round at the one door: the changes, what they shake, the questions they leave without ground. */
  private commit(source: LabRound["source"], changes: LabChange[], over: Partial<LabRound>, ask?: string, also?: (lab: Lab) => LabChanged[]): LabMoved {
    const was = structuredClone(this.lab);
    const lab = this.lab;
    const changed: LabChanged[] = [];
    const take = (id: string, why: string) => {
      const point = lab.points.find((p) => p.id === id);
      if (!point) return;
      lab.points = lab.points.filter((p) => p.id !== id);
      lab.out = [...lab.out, { id, name: point.name, why }];
      changed.push({ id, what: "out" }, ...lab.links.filter((l) => l.on === id).map((l): LabChanged => ({ id: l.point, what: "shaken" })));
      lab.links = lab.links.filter((l) => l.on !== id && l.point !== id);
    };
    for (const c of changes) {
      if (c.do === "area_add" && c.id === LAB_LOOSE && lab.areas.some((a) => a.id === LAB_LOOSE)) continue;
      if (c.do === "area_add") {
        lab.areas = [...lab.areas, { id: c.id, name: c.name, about: c.about, state: "kept", hue: (lab.areas.length * 47) % 360 }];
        changed.push({ id: c.id, what: "new" });
      } else if (c.do === "area_change") {
        lab.areas = lab.areas.map((a) => (a.id === c.id ? { ...a, name: c.name ?? a.name, about: c.about ?? a.about } : a));
        changed.push({ id: c.id, what: "changed" });
      } else if (c.do === "point_add") {
        lab.points = [...lab.points, { id: c.id, area: c.area, name: c.name, text: c.text, state: "kept", origin: "person", at_rev: lab.rev + 1, ...(c.under ? { under: c.under } : {}), ...(c.open ? { open: true } : {}) }];
        changed.push({ id: c.id, what: "new" });
      } else if (c.do === "point_change") {
        lab.points = lab.points.map((p) => (p.id === c.id ? { ...p, name: c.name ?? p.name, text: c.text ?? p.text, open: c.open ?? p.open, without: c.without ?? p.without } : p));
        changed.push({ id: c.id, what: "changed" });
      } else if (c.do === "point_move") {
        lab.points = lab.points.map((p) => (p.id === c.id ? { ...p, area: c.area, under: c.under, group: undefined } : p));
        changed.push({ id: c.id, what: "changed" });
      } else if (c.do === "link") {
        lab.links = [...lab.links, { point: c.point, on: c.on, why: c.why }];
        changed.push({ id: c.point, what: "changed" });
      } else if (c.do === "point_out") take(c.id, c.why);
      else if (c.do === "order") lab.order = { sentence: c.sentence, under: c.under };
      else if (c.do === "look") lab.look = c.words;
    }
    changed.push(...(also?.(lab) ?? []));
    const gone = new Set(changed.filter((c) => c.what === "out").map((c) => c.id));
    lab.asks = lab.asks.filter((a) => a.id !== ask && !a.touches.some((id) => gone.has(id)));
    lab.rev += 1;
    lab.rounds += 1;
    const round: LabRound = { id: `r_${lab.rounds}`, n: lab.rounds, at: "2026-12-26T10:00:00Z", source, changed, ...over };
    this.rounds = [round, ...this.rounds];
    // what comes by itself goes with the person's step before it
    if (source === "put" || source === "draft") return { lab, round };
    lab.last = round;
    this.before.push({ lab: was, round });
    return { lab, round };
  }
}

/** A question whose first option adds a point to `area`, and whose second takes `out` out. */
export const askFor = (id: string, area: string, out?: string): Lab["asks"][number] => ({
  id,
  kind: "choice",
  ask: `(Simulated) ${id}?`,
  why: `(Simulated) Why ${id}.`,
  options: [
    { id: `${id}_yes`, label: `Yes to ${id}`, says: "It gives more and costs time.", changes: [{ do: "point_add", id: `p_${id}`, area, name: `Point of ${id}`, text: "Simulated." }], touches: [] },
    { id: `${id}_no`, label: `No to ${id}`, says: "It stays small.", changes: out ? [{ do: "point_out", id: out, why: "It no longer fits." }] : [], touches: out ? [out] : [] },
  ],
  touches: out ? [out] : [],
  basis_rev: 1,
  advise: `${id}_yes`,
  because: `Because of ${id}.`,
});
