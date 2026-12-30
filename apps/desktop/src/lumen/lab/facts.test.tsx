// What a point knows, in words (facts.ts), as its page and its card show it (Account.tsx), and what of it stands on the map.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { LabPoint } from "../../lib/contract";
import { setLocale, t } from "../locale/t";
import { Facts } from "./Account";
import { figuresOf, ruleWords, signsOf, sumOf } from "./facts";
import { aLab, aPoint } from "./mind/testing/designs";
import { withHers } from "./mind/hers";
import { treeOf } from "./mind/tree";

afterEach(() => {
  cleanup();
  setLocale("en");
});

const shop = aPoint("p_shop", "a", { name: "The hall", fact: true, figures: [{ key: "rent", n: 2350, unit: "EUR" }, { key: "free_from", day: "2027-03-01" }, { key: "deposit" }] });
const saved = aPoint("p_saved", "a", { name: "The savings", fact: true, figures: [{ key: "sum", n: 18000, unit: "EUR" }] });
const total = (over: Partial<LabPoint> = {}): LabPoint => aPoint("p_total", "a", { name: "What it costs", sum: { rule: "p_shop.rent * 12 + p_shop.deposit", unit: "EUR", most: "p_saved.sum" }, worked: { n: 28200, gap: 10200, breaks: true, missing: ["The hall: deposit"] }, ...over });
const lab = (...points: LabPoint[]) => aLab({ points: [shop, saved, ...points] });
/** Without the marks that hold a number and its unit together. */
const plain = (words: string | null | undefined) => words?.replace(/\u00a0/g, " ").replace(/[\u2066-\u2069]/g, "");

describe("the figures of a point", () => {
  it("are said with their units, and one nobody knows says so", () => {
    expect(figuresOf(shop).map((f) => [f.key, plain(f.value) ?? null])).toEqual([["rent", "2,350 EUR"], ["free from", "March 1, 2027"], ["deposit", null]]);
    expect(render(<Facts lab={lab()} point={shop} />).container.textContent).toContain("Depositnot known yet");
  });
  it("and a point that knows none has no account", () => {
    expect(render(<Facts lab={lab()} point={aPoint("p_x", "a")} />).container.innerHTML).toBe("");
  });
});

describe("a sum", () => {
  it("is said by the names of what it is worked out from", () => {
    expect(ruleWords(lab(), "(p_shop.rent + 40) * 12 - p_saved")).toBe("(“The hall” rent + 40) × 12 − “The savings”");
    expect(ruleWords(lab(), "p_gone.price / 2")).toBe("“something that was taken out” price ÷ 2");
  });
  it("says what it comes to, how far it is past its limit, and what is missing in it", () => {
    const sum = sumOf(lab(total()), total())!;
    expect(plain(sum.comes)).toBe("28,200 EUR");
    expect(sum.limits.map((l) => [l.is, plain(l.value), plain(l.stands), l.from, l.breaks])).toEqual([["most", "18,000 EUR", "10,200 EUR over", "“The savings” sum", true]]);
    const page = render(<Facts lab={lab(total())} point={total()} />).container.textContent!;
    expect(page).toContain("without what is still missing");
    expect(page).toContain("Still missingThe hall: deposit");
  });
  it("says what is left, what is short, and when it is just that", () => {
    const stands = (worked: LabPoint["worked"], limit: { most?: string; least?: string }) => {
      const p = total({ sum: { rule: "p_shop.rent", unit: "EUR", ...limit }, worked });
      return sumOf(lab(p), p)!.limits.map((l) => [plain(l.value), plain(l.stands), l.from]);
    };
    expect(stands({ n: 300, gap: 200, breaks: false }, { most: "500" })).toEqual([["500 EUR", "200 EUR left", ""]]);
    expect(stands({ n: 300, gap: 200, breaks: true }, { least: "500" })).toEqual([["500 EUR", "200 EUR short", ""]]);
    expect(stands({ n: 700, gap: 200, breaks: false }, { least: "500" })).toEqual([["500 EUR", "200 EUR to spare", ""]]);
    expect(stands({ n: 500, gap: 0, breaks: false }, { most: "500" })).toEqual([["500 EUR", "exactly that", ""]]);
    // of two limits only the least is measured by the daemon: the other is said and not judged
    expect(stands({ n: 300, gap: 100, breaks: false }, { most: "500", least: "200" })).toEqual([["500 EUR", "", ""], ["200 EUR", "100 EUR to spare", ""]]);
  });
  it("counts in days when it is a day", () => {
    const p = total({ sum: { rule: "p_shop.free_from + 21", most: "p_shop.open" }, worked: { day: "2027-03-22", gap: 1, breaks: true } });
    const sum = sumOf(lab(p), p)!;
    expect([sum.comes, sum.limits[0]!.value, sum.limits[0]!.stands]).toEqual(["March 22, 2027", "March 21, 2027", "1 day over"]);
  });
  it("says when it cannot be worked out, and why in the reader's language", () => {
    const p = total({ worked: { missing: ["it would be divided by nothing", "p_old is gone"] } });
    expect(sumOf(lab(p), p)).toMatchObject({ comes: null, missing: ["It cannot be worked out this way.", "something that was taken out"], limits: [{ is: "most", value: "", stands: "" }] });
    setLocale("ar");
    expect(sumOf(lab(p), p)!.missing[1]).toBe("شيء حُذف");
  });
});

describe("on the map", () => {
  const signs = (points: LabPoint[], again: string[] = [], clash: string[] = []) => {
    const l = lab(...points);
    const { tree } = withHers(treeOf(l, null, new Map()), { would: null, parts: [], again: new Map(again.map((id) => [id, []])), clash: new Map(clash.map((id) => [id, []])), sums: signsOf(l) }, (how) => (how === "again" || how === "clash" ? t(`lab.mind.is.${how}`) : ""));
    return Object.fromEntries([...tree.twigs.values()].flatMap((w) => (w.sign ? [[w.id, plain(w.sign.word)]] : [])));
  };
  it("only a limit that is passed and a figure not known yet are said", () => {
    expect(signs([total()])).toEqual({ p_total: "10,200 EUR over", p_shop: "not known yet" });
    expect(signs([total({ worked: { n: 300, gap: 200, breaks: false } })])).toEqual({ p_shop: "not known yet" });
  });
  it("one word for each: another look comes before a figure, a clash before all", () => {
    expect(signs([total()], ["p_shop", "p_total"])).toEqual({ p_total: "10,200 EUR over", p_shop: "look again" });
    expect(signs([total()], [], ["p_total"])).toEqual({ p_total: "does not fit", p_shop: "not known yet" });
  });
});
