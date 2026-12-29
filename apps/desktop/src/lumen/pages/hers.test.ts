import { expect, it } from "vitest";
import type { OwnSet, PageSaid } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { herWords } from "./hers";

const own = { kinds: [], values: [], lists: [], figures: [{ key: "spare", label: "", says: "", rule: {} }, { key: "left", label: "", says: "", rule: {}, unit: "EUR" }] } as unknown as OwnSet;
const figure = (key: string, more: object) => ({ id: key, key, missing: 0, assumed: 0, records: [], ...more });
const words = (say: string, ...figures: object[]) => herWords(own, { say, figures } as unknown as PageSaid);

it("says a figure below nought in the sentence that was signed for it, without its minus", () => {
  const short = figure("spare", { value: -20, in_words: "About {n} hours short" });
  expect(words("Noted. {in_words:spare}.", short)).toBe("Noted. About 20 hours short.");
  expect(words("It is {spare}.", short)).toBe("It is -20.");
  expect(words("{in_words:left}.", figure("left", { value: -1200, in_words: "{n} over it" }))).toBe("€1,200 over it.");
});

it("names the currency once, where the signed sentence names it itself", () => {
  const dinars = { ...own, language: "ar", figures: [{ key: "owed", label: "", says: "", rule: {}, unit: "JOD" }] } as unknown as OwnSet;
  const says = (in_words: string) => herWords(dinars, { say: "{in_words:owed}", figures: [figure("owed", { value: 25, in_words })] } as unknown as PageSaid);
  expect(says("بقي لها {n} دينار عن القطع")).toBe("بقي لها 25 دينار عن القطع");
  expect(says("Still {n} dinars for her")).toBe("Still 25 dinars for her");
  expect(says("{n} for the pieces")).toMatch(/JOD|د\.أ/);
});

it("calls a month as the country of the project does", () => {
  setLocale("ar");
  const in_ = (region?: string) => herWords({ ...own, language: "ar", ...(region ? { region } : {}), figures: [{ key: "due", label: "", says: "", rule: {} }] } as unknown as OwnSet, { say: "{due}", figures: [figure("due", { value: "2027-01-07" })] } as unknown as PageSaid);
  expect([in_("JO"), in_()]).toEqual([expect.stringContaining("كانون الثاني"), expect.stringContaining("يناير")]);
  setLocale("en");
});

it("says the number where a figure has no sentence, and what is not known", () => {
  expect(words("{in_words:spare}.", figure("spare", { value: 3 }))).toBe("3.");
  expect(words("{in_words:spare}.", figure("spare", { in_words: "Nobody has said how much" }))).toBe("Nobody has said how much.");
});

it("says a figure that comes out of a division as the page does, and the word for about once", () => {
  const weeks = figure("spare", { value: 13.571, said: { n: 14, about: "about " }, in_words: "About {n} garage weeks left" });
  expect(words("{in_words:spare}.", weeks)).toBe("About 14 garage weeks left.");
  expect(words("That leaves {spare} weeks.", weeks)).toBe("That leaves about 14 weeks.");
  expect(words("That leaves about {spare} weeks.", weeks)).toBe("That leaves about 14 weeks.");
});
