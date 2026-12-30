import { expect, it } from "vitest";
import { DEVICES_NOW } from "./fixtures";
import { groupCode, isLive, joinPicks, msLeft, WINDOW_MS } from "./pairing";

const until = (ms: number) => ({ ok: true, pairing_id: "p1", code: "7Q4K2P", url: null, expires_at: new Date(DEVICES_NOW + ms).toISOString() }) as const;

it("reads a code out in two halves, and lets it live as long as its window", () => {
  expect([groupCode("7Q4K2P"), groupCode("7Q4-K2P")]).toEqual(["7Q4-K2P", "7Q4-K2P"]);
  expect(msLeft(until(WINDOW_MS), DEVICES_NOW)).toBe(WINDOW_MS);
  expect([msLeft(until(-5), DEVICES_NOW), msLeft({ expires_at: "soon" }, DEVICES_NOW)]).toEqual([0, 0]);
  expect([isLive(until(1000), DEVICES_NOW, []), isLive(until(1000), DEVICES_NOW, ["p1"]), isLive(until(-1), DEVICES_NOW, []), isLive(undefined, DEVICES_NOW, [])]).toEqual([true, false, false, false]);
});

it("offers the computers that are on, and never a phone, which holds no code", () => {
  const peer = (name: string, os: string, online = true) => ({ name, ip: `100.64.0.${name.length}`, os, online });
  const overlay = { ok: true, state: "up", self_ip: null, peers: [peer("attic", "windows"), peer("phone", "iOS"), peer("server", "linux", false)], showing: 3, total: 3, footer: "" } as const;
  expect(joinPicks(overlay as never).rows.map((r) => r.name)).toEqual(["attic"]);
  expect(joinPicks({ ...overlay, state: "logged_out" } as never).rows).toEqual([]);
  expect(joinPicks(null).rows).toEqual([]);
});
