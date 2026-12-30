import { describe, expect, it } from "vitest";
import type { PeerView } from "../../../lib/fleet";
import { DEVICES_NOW, PENDING, VIEW } from "../../settings/devices/fixtures";
import { type Asked, devicesOf, type Form, formOf, isLongAway, mayOf, type Placed, roomOf, sideBySide, standAll, standOf } from "./model";

const peer = (of: Partial<PeerView>): PeerView => ({ peer_id: "dev_x", name: "X", kind: "pc", grants: ["chat"], created: "2026-10-01T00:00:00Z", expires: null, last_seen: null, ...of });

describe("the devices as the page tells them", () => {
  it("puts what waits for the person first, then this computer, then what is here", () => {
    const all = devicesOf({ ...VIEW, pending: [PENDING] }, DEVICES_NOW);
    expect(all.map((d) => d.standing)).toEqual(["asking", "needs", "self", "here", "asleep", "away", "away"]);
    expect(all[1]?.name).toBe("Old desk");
    expect(devicesOf(null, DEVICES_NOW)).toEqual([]);
  });

  it("knows a form only where the name or a battery says it", () => {
    expect(formOf("pc", "Laptop")).toBe("laptop");
    expect(formOf("pc", "Study PC")).toBe("desk");
    expect(formOf("phone", "Kitchen tablet")).toBe("tablet");
    expect(formOf("phone", "Redmi")).toBe("phone");
    expect(formOf("pc", "Study", { battery_pct: 40 } as never)).toBe("laptop");
  });

  it("calls a phone here only while her page is open on it, and a computer nobody asked yet unknown", () => {
    expect(standOf(peer({ kind: "phone", last_seen: new Date(DEVICES_NOW - 30_000).toISOString() }), DEVICES_NOW)).toBe("here");
    expect(standOf(peer({ kind: "phone", last_seen: new Date(DEVICES_NOW - 600_000).toISOString() }), DEVICES_NOW)).toBe("away");
    expect(standOf(peer({}), DEVICES_NOW)).toBe("unknown");
    expect(standOf(peer({ presence: "online", link: { state: "awaiting_key", since: null, evidence: {} } }), DEVICES_NOW)).toBe("needs");
  });

  it("puts one that is away for a day with the others that are, and never one that needs the person", () => {
    const all = devicesOf({ ...VIEW, pending: [PENDING] }, DEVICES_NOW);
    const long = all.filter((d) => isLongAway(d, DEVICES_NOW + 2 * 24 * 3_600_000));
    expect(long.map((d) => d.standing)).toEqual(["asleep", "away", "away"]);
  });

  it("says what a device may do, and nothing about work on a phone", () => {
    const [self] = devicesOf({ ...VIEW, peers: [] }, DEVICES_NOW);
    expect(mayOf(self!)).toBeNull();
    const phone = devicesOf(VIEW, DEVICES_NOW).find((d) => d.kind === "phone")!;
    expect(mayOf(phone)).toEqual([{ grant: "chat", may: true }, { grant: "approve", may: false }]);
    expect(roomOf(phone)).toBeNull();
    expect(roomOf(self!)).toBe("unknown");
    expect(roomOf(devicesOf(VIEW, DEVICES_NOW).find((d) => d.standing === "asleep")!)).toBe("quiet");
  });
});

describe("the line", () => {
  const ask = (near: readonly Form[], far: Form[], over: Partial<Asked> = {}): Asked => ({
    near: near.map((form) => ({ form, back: 1, name: 90 })), far, adds: ["phone", "laptop"],
    w: 1440, edge: 43, face: 520, high: 300, under: 110, name: 124, said: 160, mirror: false, ...over,
  });
  const from = (p: Placed) => p.x - p.slot / 2;
  const to = (p: Placed) => p.x + p.slot / 2;
  const apart = (at: Placed[]) => {
    const seen = [...at].sort((a, b) => a.x - b.x);
    for (let i = 1; i < seen.length; i++) expect(from(seen[i]!)).toBeGreaterThanOrEqual(to(seen[i - 1]!) - 0.5);
  };
  const [years, away]: [Form[], Form[]] = [["tablet", "desk", "laptop", "desk", "phone"], ["desk", "tablet", "laptop", "phone", "desk", "phone", "laptop", "tablet"]];

  it("gives every device a place and a shape, nobody's over another's, and all of them inside the window", () => {
    for (const mirror of [false, true])
      for (const w of [1280, 1440, 1920])
        for (const [near, far] of [[years, away], [["desk"], []], [[...years, ...years, ...years], away], [years, []], [["desk"], away]] as [Form[], Form[]][]) {
          const line = standAll(ask(near, far, { w, face: w * 0.36, mirror }));
          const at = [...line.near, ...line.far.at, ...line.adds.at];
          expect(at).toHaveLength(near.length + far.length + 2);
          apart(at);
          for (const p of at) {
            expect(p.h).toBeGreaterThan(12);
            expect(from(p)).toBeGreaterThanOrEqual(0);
            expect(to(p)).toBeLessThanOrEqual(w);
          }
        }
  });

  it("puts nothing before her face: what stands under it is lower than her chin", () => {
    for (const mirror of [false, true])
      for (const near of [years, [...years, ...years, ...years]]) {
        const line = standAll(ask(near, away, { mirror }));
        for (const p of [...line.near, ...line.far.at, ...line.adds.at]) if (p.x - p.w / 2 < 520) expect(p.h).toBeLessThanOrEqual(111);
      }
  });

  it("draws those here larger than those away, and leaves their names out only when they do not fit", () => {
    const line = standAll(ask(years, away));
    expect(line.named).toBe(true);
    expect(line.near[1]!.h).toBeGreaterThan(line.far.at[0]!.h * 1.5);
    expect(standAll(ask([...years, ...years, ...years], away)).named).toBe(false);
  });

  it("begins where reading begins", () => {
    const [ltr, rtl] = [standAll(ask(years, away)), standAll(ask(years, away, { mirror: true }))];
    expect(ltr.near[0]!.x).toBeLessThan(ltr.near[1]!.x);
    expect(rtl.near[0]!.x).toBeGreaterThan(rtl.near[1]!.x);
    expect(ltr.adds.x).toBeGreaterThan(ltr.near[4]!.x);
    expect(rtl.adds.x).toBeLessThan(rtl.far.x);
  });

  it("is never higher than it may be, and shares the room when not even a finger's width is left for each", () => {
    expect(sideBySide(["desk"], [0, 2000], 300, 100, 20)[0]!.h).toBeCloseTo(300);
    const tight = sideBySide(Array(30).fill("phone"), [0, 600], 300, 44, 8);
    expect(to(tight[29]!)).toBeLessThanOrEqual(600.5);
    expect(sideBySide([], [0, 100], 100, 10, 10)).toEqual([]);
  });
});
