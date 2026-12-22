// Her voice lines (voicelines): each is her own line for the ear, never longer than its text, with no bracket,
// symbol or list a voice reads badly, filling only the slots its text fills; the talking tone picks which one
// is said.
import { afterEach, describe, expect, it } from "vitest";
import { resetMain, useMain } from "../../main/store";
import type { SettingsView } from "../../lib/contract";
import { ar } from "../locale/ar";
import { slotsOf } from "../locale/check";
import { en, type MessageKey } from "../locale/en";
import { setLocale } from "../locale/t";
import { spokenOf } from "../shell/words";
import { line, sampleLine, voiceKey, voiceLine, type SpokenKey } from "./lines";

const VOICE = /\.say(?:\.(full|plain|warm))?$/;
const words = en as Record<string, unknown>;
/** Every voice line in the catalog whose text is there too, with that text's key. */
const voiceLines = Object.keys(en).flatMap((key) => {
  const base = key.replace(VOICE, "");
  return base !== key && base in en ? [{ key, base }] : [];
});
const text = (key: string): string => {
  const msg = words[key];
  return typeof msg === "string" ? msg : (msg as { other: string }).other;
};

afterEach(() => {
  resetMain();
  setLocale("en");
});

describe("a voice line", () => {
  it("is in the catalog beside every line the setup says, and every setup voice line has its text", () => {
    expect(voiceLines.filter((v) => v.base.startsWith("setup.")).length).toBeGreaterThan(60);
    const orphans = Object.keys(en).filter((k) => k.startsWith("setup.") && VOICE.test(k) && !(k.replace(VOICE, "") in en));
    expect(orphans).toEqual([]);
    // a variant always stands beside the line it varies
    const lone = voiceLines.filter(({ key, base }) => key !== `${base}.say` && !(`${base}.say` in en));
    expect(lone).toEqual([]);
  });

  it("is never longer than its text, and holds no bracket, symbol, list or figure a voice reads badly", () => {
    const longer = voiceLines.filter(({ key, base }) => text(key).length > text(base).length).map((v) => v.key);
    expect(longer).toEqual([]);
    const bad = voiceLines.filter(({ key }) => /[()[\]:;/*#•–—$%&@<>"\d\n]/.test(text(key).replace(/\{\w+\}/g, ""))).map((v) => v.key);
    expect(bad).toEqual([]);
  });

  it("fills only slots its text fills", () => {
    const extra = voiceLines.filter(({ key, base }) => [...slotsOf(text(key))].some((s) => !slotsOf(text(base)).has(s))).map((v) => v.key);
    expect(extra).toEqual([]);
  });

  it("has a full variant or delivery variants, never both, so no setting is lost to another", () => {
    const both = voiceLines.filter(({ key, base }) => key === `${base}.say.full` && (`${base}.say.plain` in en || `${base}.say.warm` in en));
    expect(both).toEqual([]);
    const half = voiceLines.filter(({ key, base }) => (key === `${base}.say.plain`) !== (`${base}.say.warm` in en) && key.endsWith(".plain"));
    expect(half).toEqual([]);
  });

  it("has its Arabic, drafted like its neighbours, so a future Arabic voice can say it", () => {
    const arabic = ar as Record<string, unknown>;
    const missing = voiceLines.filter(({ key }) => !(key in arabic)).map((v) => v.key);
    expect(missing).toEqual([]);
  });

  it("stands beside the build-up's own lines and Settings' voice sample too", () => {
    const bases = new Set(voiceLines.map((v) => v.base));
    for (const key of ["journey.say.ready", "journey.say.rest", "journey.say.reopen", "journey.say.why", "journey.say.access", "journey.say.accessNone", "settings.voice.sampleText"])
      expect(bases.has(key), key).toBe(true);
  });
});

describe("the talking tone picks the voice line", () => {
  const key = "setup.engine.hi" as SpokenKey;

  it("says the short line by default and when friendly, the first sentence for the gist, and the full one where there is one", () => {
    expect(voiceKey(key)).toBe("setup.engine.hi.say");
    expect(voiceKey(key, { detail: "short", delivery: "friendly" })).toBe("setup.engine.hi.say");
    expect(voiceLine("setup.engine.key.said" as SpokenKey, undefined, { detail: "gist", delivery: "friendly" })).toBe("Saved.");
    expect(voiceLine("setup.engine.key.said" as SpokenKey, undefined, { detail: "short", delivery: "friendly" })).toBe("Saved. Now a monthly limit.");
    const why = "setup.engine.prompt.why.a" as SpokenKey;
    expect(voiceKey(why, { detail: "full", delivery: "friendly" })).toBe("setup.engine.prompt.why.a.say.full");
    expect(voiceKey(why, { detail: "full", delivery: "warm" })).toBe("setup.engine.prompt.why.a.say.full");
    // a line with no full variant says its short line at full
    expect(voiceKey(key, { detail: "full", delivery: "friendly" })).toBe("setup.engine.hi.say");
  });

  it("says the plain or warm line where the words change with the delivery", () => {
    expect(voiceKey(key, { detail: "short", delivery: "plain" })).toBe("setup.engine.hi.say.plain");
    expect(voiceKey(key, { detail: "short", delivery: "warm" })).toBe("setup.engine.hi.say.warm");
    expect(voiceKey("setup.engine.key.said" as SpokenKey, { detail: "short", delivery: "warm" })).toBe("setup.engine.key.said.say");
  });

  it("is read from the tone she keeps, with the text beside it, and fills the same slots", () => {
    useMain.setState({
      settings: { tone: { talking: { mode: "summaries", speed: 1, detail: "short", delivery: "friendly" } } } as unknown as SettingsView,
    });
    const cap = line("setup.engine.cap.said" as SpokenKey, { n: 25 });
    expect([cap.text, spokenOf(cap)]).toEqual([
      "A $25 limit. I'll show the estimate before anything long.",
      "25 dollars a month. I'll warn you before anything long.",
    ]);
    useMain.setState({
      settings: { tone: { talking: { mode: "summaries", speed: 1, detail: "gist", delivery: "warm" } } } as unknown as SettingsView,
    });
    expect(spokenOf(line("setup.twin.hi" as SpokenKey))).toBe("A twin drafts in your voice, and it never sends on its own.");
    expect(spokenOf(line("setup.ready.say.one" as SpokenKey))).toBe("You're all set.");
  });

  it("is worded when it is said: a line shown before her settings arrive follows the tone they bring", () => {
    useMain.setState({ settings: null });
    const hi = line("setup.engine.hi" as SpokenKey);
    expect(spokenOf(hi)).toBe("First, the engine, the account I think with.");
    useMain.setState({
      settings: { tone: { talking: { mode: "summaries", speed: 1, detail: "gist", delivery: "plain" } } } as unknown as SettingsView,
    });
    expect(spokenOf(hi)).toBe("First, the engine.");
  });

  it("says Settings' sample in the tone's delivery, whole whatever the detail, and in English", () => {
    expect(sampleLine()).toBe("Hello. This is how I sound when I read my answers to you.");
    expect(sampleLine("friendly")).toBe(sampleLine());
    expect(sampleLine("plain")).toBe("This is how I sound when I read my answers.");
    expect(sampleLine("warm")).toBe("Hi there. This is how I sound reading my answers to you.");
    setLocale("ar");
    expect(sampleLine("plain")).toBe("This is how I sound when I read my answers.");
  });

  it("follows the locale, as her text does", () => {
    setLocale("ar");
    const saved = line("setup.saved" as SpokenKey);
    expect([saved.text, spokenOf(saved)]).toEqual(["تم الحفظ.", "تم الحفظ."]);
    expect(voiceLine("setup.engine.hi" as SpokenKey)).toBe((ar as Record<MessageKey, string>)["setup.engine.hi.say" as MessageKey]);
  });
});
