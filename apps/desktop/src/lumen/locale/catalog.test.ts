import { describe, expect, it } from "vitest";
import { AR_FILES } from "./ar";
import { arabicProblems, missingKeys, slotsOf } from "./check";
import { en } from "./en";
import { athenas } from "./en.athenas";
import { avatar } from "./en.avatar";
import { around } from "./en.around";
import { character } from "./en.character";
import { codes } from "./en.codes";
import { consult } from "./en.consult";
import { once } from "./en.once";
import { develop } from "./en.develop";
import { figures } from "./en.figures";
import { golden } from "./en.golden";
import { home } from "./en.home";
import { keys } from "./en.keys";
import { journey } from "./en.journey";
import { settings } from "./en.settings";
import { settingsAsk } from "./en.settings.ask";
import { settingsDevices } from "./en.settings.devices";
import { settingsPeople } from "./en.settings.people";
import { places } from "./en.places";
import { athena } from "./en.athena";
import { runs } from "./en.runs";
import { lab } from "./en.lab";
import { locale } from "./en.locale";
import { making } from "./en.making";
import { meeting } from "./en.meeting";
import { partner } from "./en.partner";
import { openwork } from "./en.openwork";
import { both } from "./en.both";
import { renewal } from "./en.renewal";
import { swarm } from "./en.swarm";
import { setup } from "./en.setup";
import { shell } from "./en.shell";
import { standing } from "./en.standing";
import { threads } from "./en.threads";
import { gaps } from "./en.gaps";
import { decision } from "./en.decision";
import { detail } from "./en.detail";
import { overview } from "./en.overview";
import { service } from "./en.service";
import { use } from "./en.use";
import { talk } from "./en.talk";
import { twins } from "./en.twins";
import { voice } from "./en.voice";
// a page of her own (wave 1)
import { frame } from "./en.frame";
import { front } from "./en.front";
import { bring } from "./en.bring";
import { many } from "./en.many";
import { pages } from "./en.pages";
import { say } from "./en.say";
import { interview } from "./en.interview";
import { fill } from "./en.fill";
import { monitoring } from "./en.monitoring";
import { devices } from "./en.devices";
import { portfolio } from "./en.portfolio";
import { trial } from "./en.trial";
import { notices } from "./en.notices";
import { sent } from "./en.sent";
import { small } from "./en.small";
import { keeps } from "./en.keeps";
import { translate, type MessageKey } from "./t";

const FILES: Record<string, Record<string, unknown>> = { shell, setup, journey, use, develop, voice, settings, settingsAsk, settingsDevices, settingsPeople, twins, places, athena, golden, locale, figures, standing, once, runs, openwork, swarm, threads, character, gaps, decision, detail, overview, service, lab, meeting, home, around, partner, codes, avatar, athenas, making,
  // a page of her own (wave 1)
  frame, front, bring, pages, say, interview, fill, consult, talk, monitoring, devices, many,
  portfolio, trial, both, renewal, sent, notices, keys, small, keeps };

describe("the English catalog's files", () => {
  it("never define one key twice, so no file silently overrides another", () => {
    const owner = new Map<string, string>();
    const twice: string[] = [];
    for (const [file, words] of Object.entries(FILES)) {
      for (const key of Object.keys(words)) {
        const first = owner.get(key);
        if (first) twice.push(`${key} (${first} and ${file})`);
        else owner.set(key, file);
      }
    }
    expect(twice).toEqual([]);
  });
});

describe("the Arabic catalog (ADR 0089)", () => {
  it("has a file beside every English file", () => {
    expect(Object.keys(AR_FILES).sort()).toEqual(Object.keys(FILES).sort());
  });

  it("names only keys its English file has, keeps every slot, gives a plural all six forms, keeps the names Latin and the digits Western", () => {
    const problems = Object.entries(AR_FILES).flatMap(([file, words]) => arabicProblems(FILES[file]!, words).map((p) => `${file}: ${p}`));
    expect(problems).toEqual([]);
  });

  it("reads the English for a key Arabic does not have yet", () => {
    const joined = Object.assign({}, ...Object.values(AR_FILES)) as Record<string, unknown>;
    for (const key of missingKeys(en, joined) as MessageKey[]) expect(translate("ar", key, { n: 1 })).toBe(translate("en", key, { n: 1 }));
  });
});

describe("the Arabic check", () => {
  const english = { a: "Hello {name}", b: { one: "{n} panel", other: "{n} panels" }, c: "Athena reads Gmail", d: "{n} of {total}" };
  const six = { zero: "لا لوحات", one: "لوحة واحدة", two: "لوحتان", few: "{n} لوحات", many: "{n} لوحة", other: "{n} لوحة" };

  it("finds a key English lacks", () => {
    expect(arabicProblems(english, { z: "زائد" })).toEqual(["z: English has no such key"]);
  });

  it("finds a slot dropped, renamed or added", () => {
    expect(arabicProblems(english, { a: "مرحبًا" })).toEqual(["a: drops {name}"]);
    expect(arabicProblems(english, { a: "مرحبًا {nam}" })).toEqual(["a: drops {name}", "a: adds {nam}"]);
    expect(arabicProblems(english, { d: "{n} من {all}" })).toEqual(["d: drops {total}", "d: adds {all}"]);
  });

  it("holds a plural to all six forms, and lets only zero, one and two say the count in words", () => {
    expect(arabicProblems(english, { b: six })).toEqual([]);
    expect(arabicProblems(english, { b: "{n} لوحة" })).toEqual(["b: English is a plural, so Arabic needs all six forms"]);
    expect(arabicProblems(english, { b: { ...six, many: "لوحات" } })).toEqual(["b.many: drops {n}"]);
    const five: Record<string, string> = { ...six };
    delete five.two;
    expect(arabicProblems(english, { b: five })).toEqual(["b: no two form"]);
  });

  it("keeps product names in Latin script and digits Western", () => {
    expect(arabicProblems(english, { c: "أثينا تقرأ Gmail" })).toEqual(["c: drops the name Athena"]);
    expect(arabicProblems(english, { d: "{n} من {total} ٣" })).toEqual(["d: Arabic-Indic digits (the app writes Western digits)"]);
  });

  it("counts what is missing without failing on it", () => {
    expect(missingKeys(english, { a: "مرحبًا {name}" })).toEqual(["b", "c", "d"]);
    expect(arabicProblems(english, {})).toEqual([]);
  });

  it("reads the slots of a message", () => {
    expect([...slotsOf("{a} and {b}, {a}")].sort()).toEqual(["a", "b"]);
  });
});
