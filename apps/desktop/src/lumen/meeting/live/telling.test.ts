// What nobody recorded: made in pieces, said as one, and never without an end.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Said, ToVoice } from "./messages";
import { createTeller } from "./telling";
import { herVoice } from "./testing/window";

const spoken = (text: string): Said => ({ empty: false, text, y: new Float32Array(4), ms: 500, sounds: "ab", times: [0, 1, 2], words: text.split(" ").map((_, i) => [i, i + 1]) });

function teller() {
  const her = herVoice();
  const sent: ToVoice[] = [];
  const troubles: string[] = [];
  const t = createTeller({ sound: her, voice: (m) => void sent.push(m), trouble: (why) => void troubles.push(why), changed: () => undefined });
  const asked = () => sent.flatMap((m) => (m.t === "say" ? [m.text] : []));
  const said = (k: number, what: Said, say = 1) => t.said({ t: "said", say, k, ...what });
  return { her, t, sent, troubles, asked, said, tell: (text: string, how = {}) => t.tell(text, how, "af_heart", Promise.resolve()) };
}
const soon = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a telling", () => {
  it("is made sentence by sentence, and said in order however they arrive", async () => {
    const m = teller();
    const told = m.tell("It is full. The next one has a room. Shall I ask?", { lead: 0.2 });
    await soon();
    expect(m.asked()).toEqual(["It is full.", "The next one has a room.", "Shall I ask?"]);
    m.said(1, spoken("The next one has a room."));
    expect(m.her.flowing).toBeNull();
    m.said(0, spoken("It is full."));
    expect(m.her.flowing!.pieces.map((p) => p.text)).toEqual(["It is full.", "The next one has a room."]);
    expect(m.her.flowing!.how.lead).toBe(0.2);
    expect(m.her.flowing!.ended).toBe(false);
    m.said(2, spoken("Shall I ask?"));
    expect(m.her.flowing!.ended).toBe(true);
    expect(m.t.words()).toEqual("It is full. The next one has a room. Shall I ask?".split(" "));
    m.her.ends();
    expect(await told).toBe("done");
    expect([m.t.on, m.t.words()]).toEqual([false, null]);
  });

  it("keeps the place of words that have no sound", async () => {
    const m = teller();
    void m.tell("👍 👍. It is full.");
    await soon();
    expect(m.asked()).toHaveLength(2);
    m.said(0, { empty: true });
    m.said(1, spoken("It is full."));
    expect(m.her.flowing!.pieces.map((p) => [p.y === null, p.w.length])).toEqual([[true, 2], [false, 3]]);
  });

  it("says nothing when there is nothing to say, or nothing could be made", async () => {
    const m = teller();
    expect(await m.tell("  ")).toBe("none");
    const told = m.tell("It is full.");
    await soon();
    m.said(0, { empty: true, why: "the card is gone" }, 2);
    expect(await told).toBe("none");
    expect(m.troubles).toEqual(["the card is gone"]);
  });

  it("says nothing in a voice whose files cannot be had", async () => {
    const m = teller();
    expect(await m.t.tell("It is full.", {}, "bm_george", Promise.reject(new Error("george.bin: 404")))).toBe("none");
    expect([m.asked(), m.troubles]).toEqual([[], ["Error: george.bin: 404"]]);
  });

  it("does not wait for ever: not for the first sentence, and not for a later one", async () => {
    const m = teller();
    const first = m.tell("It is full. The next one has a room.");
    await vi.advanceTimersByTimeAsync(8100);
    expect(await first).toBe("none");
    const second = m.tell("It is full. The next one has a room.");
    await soon();
    m.said(0, spoken("It is full."), 2);
    await vi.advanceTimersByTimeAsync(20100);
    expect(m.her.flowing!.ended).toBe(true); // what is there is said to its end
    m.her.ends();
    expect(await second).toBe("done");
  });

  it("is hushed at once, also before anything is heard", async () => {
    const m = teller();
    const silent = m.tell("It is full.");
    await soon();
    m.t.hush();
    expect(await silent).toBe("cut");
    expect(m.sent.at(-1)).toEqual({ t: "cut", say: 1 });
    m.said(0, spoken("It is full.")); // it comes too late
    expect(m.her.flowing).toBeNull();
    const heard = m.tell("It is full.");
    await soon();
    m.said(0, spoken("It is full."), 2);
    m.t.hush();
    expect(await heard).toBe("cut");
    expect(m.her.cut).toHaveBeenCalledOnce();
  });

  it("makes room for the next one", async () => {
    const m = teller();
    const old = m.tell("It is full.");
    const next = m.tell("Good evening.");
    expect(await old).toBe("cut");
    await soon();
    expect(m.asked()).toEqual(["Good evening."]);
    m.said(0, spoken("Good evening."), 2);
    m.her.ends();
    expect(await next).toBe("done");
  });

  it("ends with what is there, when the worker is gone", async () => {
    const m = teller();
    const told = m.tell("It is full. The next one has a room.");
    await soon();
    m.said(0, spoken("It is full."));
    m.t.broken();
    expect(m.her.flowing!.ended).toBe(true);
    m.her.ends();
    expect(await told).toBe("done");
  });
});
