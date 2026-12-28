import { afterEach, describe, expect, it } from "vitest";
import { en } from "./en";
import { applyLocale, dirOf, getLocale, ISOLATE, isolated, setLocale, swapCatalogForTest, t, translate, wordsDir } from "./t";

afterEach(() => {
  setLocale("en");
  document.documentElement.removeAttribute("lang");
  document.documentElement.removeAttribute("dir");
});

describe("the locale layer", () => {
  it("fills slots and formats numbers", () => {
    expect(t("voice.you", { text: "Where are we?" })).toBe("You: Where are we?");
    expect(t("sheet.receipt", { when: "10:00", words: "Sent." })).toBe("Signed at 10:00. Sent.");
  });

  it("chooses the plural form from n", () => {
    expect(t("use.dropped", { n: 1 })).toBe("1 part could not be drawn");
    expect(t("use.dropped", { n: 3 })).toBe("3 parts could not be drawn");
    expect(t("use.dropped", { n: 1200 })).toBe("1,200 parts could not be drawn");
  });

  it("reads English where a locale has no words yet, and Arabic's own plural forms where it has them", () => {
    expect(translate("ar", "brand.name")).toBe("Athena");
    const undo = swapCatalogForTest("ar", { "use.dropped": { zero: "لا أجزاء", one: "جزء واحد", two: "جزآن", few: "{n} أجزاء", many: "{n} جزءًا", other: "{n} جزء" } });
    try {
      expect(translate("ar", "use.dropped", { n: 2 })).toBe("جزآن");
      expect(translate("ar", "use.dropped", { n: 5 })).toBe("5 أجزاء");
      expect(translate("ar", "use.dropped", { n: 11 })).toBe("11 جزءًا");
    } finally {
      undo();
    }
  });

  it("isolates a word slot under Arabic, so an English name keeps its order and its stops", () => {
    const undo = swapCatalogForTest("ar", { "voice.you": "أنت: {text}" });
    try {
      expect(translate("ar", "voice.you", { text: "Where are we?" })).toBe(`أنت: ${ISOLATE[0]}Where are we?${ISOLATE[1]}`);
      expect(translate("ar", "use.dropped", { n: 3 })).not.toContain(ISOLATE[0]);
      expect(translate("en", "voice.you", { text: "Where are we?" })).toBe("You: Where are we?");
    } finally {
      undo();
    }
  });

  it("keeps a sum in one piece under Arabic, where its sign would stand behind it", () => {
    const [open, close] = ISOLATE;
    const undo = swapCatalogForTest("ar", { "voice.you": "أنت: $0 أو {text}" });
    try {
      expect(translate("ar", "voice.you", { text: "$1,250.50" })).toBe(`أنت: ${open}$0${close} أو ${open}$1,250.50${close}`);
      expect(translate("ar", "voice.you")).toContain(`${open}$0${close}`);
      expect(translate("ar", "voice.you", { text: "\u2066$20\u2069" })).toContain(" \u2066$20\u2069");
      expect(translate("en", "voice.you", { text: "$20" })).toBe("You: $20");
    } finally {
      undo();
    }
  });

  it("reads a line put together out of isolated parts in the reader's direction, so the day stands before the hour", () => {
    const [open, close] = ISOLATE;
    const undo = swapCatalogForTest("ar", { "home.on": "{day}، {time}", "voice.you": "أنت: {text}" });
    try {
      const parts = translate("ar", "home.on", { day: "غدًا", time: "4:16 م" });
      expect(parts).toBe(`${open}غدًا${close}، ${open}4:16 م${close}`);
      expect(translate("ar", "voice.you", { text: parts })).toBe(`أنت: \u2067${parts}${close}`);
      const deeper = translate("ar", "home.on", { day: parts, time: "5 م" });
      expect(translate("ar", "voice.you", { text: deeper })).toBe(`أنت: \u2067${deeper}${close}`);
      // a letter of its own outside its parts still says which way it reads
      expect(translate("ar", "voice.you", { text: `Claude Max · ${open}Studio${close}` })).toContain(`${open}Claude Max`);
      setLocale("ar");
      expect(isolated(parts)).toBe(`\u2067${parts}${close}`);
      expect(isolated("$0.02")).toBe(`${open}$0.02${close}`);
    } finally {
      undo();
    }
  });

  it("sets lang and dir on the root from the locale", () => {
    applyLocale("ar");
    expect(document.documentElement.getAttribute("lang")).toBe("ar");
    expect(document.documentElement.getAttribute("dir")).toBe("rtl");
    applyLocale("en");
    expect(document.documentElement.getAttribute("dir")).toBe("ltr");
    expect(dirOf("ar")).toBe("rtl");
  });

  it("lets the daemon's English read in its own direction, and keeps the reader's Arabic in the page's", () => {
    expect(wordsDir("There is no Anthropic key: add one in Settings.")).toBe("auto");
    expect(wordsDir("Claude Code باشتراكك في Claude.")).toBeUndefined();
    expect(wordsDir("")).toBeUndefined();
    expect(wordsDir(undefined)).toBeUndefined();
  });

  it("isolates words joined into a line only under a right-to-left locale", () => {
    setLocale("en");
    expect(isolated("The tool stopped.")).toBe("The tool stopped.");
    setLocale("ar");
    expect(isolated("The tool stopped.")).toBe(`${ISOLATE[0]}The tool stopped.${ISOLATE[1]}`);
    setLocale("en");
  });

  it("follows the locale it is set to", () => {
    const undo = swapCatalogForTest("ar", { "brand.name": "أثينا" });
    try {
      setLocale("ar");
      expect(getLocale()).toBe("ar");
      expect(t("brand.name")).toBe("أثينا");
    } finally {
      undo();
    }
  });

  it("keeps every English message whole: no empty words, plurals with an other form", () => {
    for (const [key, msg] of Object.entries(en)) {
      if (typeof msg === "string") expect(msg.trim(), key).not.toBe("");
      else expect(msg.other.trim(), key).not.toBe("");
    }
  });
});
