import { describe, expect, it } from "vitest";
import type { PeerView } from "../../../lib/fleet";
import { DEVICES_NOW, PENDING, VIEW } from "../../settings/devices/fixtures";
import { devicesOf, formOf, mayOf, onLine, roomOf, SIZE, standOf } from "./model";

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
  it("keeps the real proportions and stays inside its width", () => {
    const forms = ["desk", "laptop", "phone", "tablet", "desk", "phone"] as const;
    const at = onLine(forms, 1200, 400, 120, 20);
    expect(at[0]!.h / at[2]!.h).toBeCloseTo(SIZE.desk.h / SIZE.phone.h, 3);
    expect(at[0]!.x - at[0]!.slot / 2).toBeGreaterThanOrEqual(-0.5);
    expect(at[5]!.x + at[5]!.slot / 2).toBeLessThanOrEqual(1200.5);
    for (let i = 1; i < at.length; i++) expect(at[i]!.x - at[i]!.slot / 2).toBeGreaterThanOrEqual(at[i - 1]!.x + at[i - 1]!.slot / 2);
  });

  it("is never higher than it may be, and shares the room when not even the names fit", () => {
    expect(onLine(["desk"], 2000, 300, 100, 20)[0]!.h).toBeCloseTo(300);
    const tight = onLine(Array(12).fill("phone"), 600, 300, 100, 20);
    expect(tight[11]!.x + tight[11]!.slot / 2).toBeLessThanOrEqual(600.5);
    expect(onLine([], 100, 100, 10, 10)).toEqual([]);
  });
});
