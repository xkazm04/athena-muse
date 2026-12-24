// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { Phrase } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { ar } from "./ar";
import { slotsOf } from "./check";
import { en } from "./en";
import { actionName, keyOf, knows, refusal, said, titleOf, worded, wordsOf } from "./said";
import { ISOLATE, setLocale } from "./t";

/** The daemon's registry as `uv run python -m athena.codes` exports it (tests/test_codes.py holds it current). */
const REGISTRY = JSON.parse(readFileSync(new URL("./codes.json", import.meta.url), "utf8")) as Record<
  string,
  { en: string | { one: string; other: string }; slots: string[] }
>;

const p = (code: string, values: Phrase["values"] = {}): Phrase => ({
  code,
  values,
});
const slotsAll = (msg: unknown): string[] =>
  [...new Set((typeof msg === "string" ? [msg] : Object.values(msg as Record<string, string>)).flatMap((form) => [...slotsOf(form)]))].sort();

afterEach(() => setLocale("en"));

describe("the daemon's codes against the catalog", () => {
  it("has an English entry for every code the daemon can send, in the daemon's own words", () => {
    const lacking = Object.keys(REGISTRY).filter((code) => !(keyOf(code) in en));
    expect(lacking).toEqual([]);
    for (const [code, { en: english }] of Object.entries(REGISTRY)) expect((en as Record<string, unknown>)[keyOf(code)], code).toEqual(english);
  });

  it("has an Arabic entry for every code, filling the same slots", () => {
    const words = ar as Record<string, unknown>;
    expect(Object.keys(REGISTRY).filter((code) => !(keyOf(code) in words))).toEqual([]);
    for (const [code, { slots }] of Object.entries(REGISTRY)) {
      const have = slotsAll(words[keyOf(code)]);
      // A plural's zero, one and two forms may say the count in words; the others keep every slot.
      expect(
        have.filter((s) => s !== "n"),
        code,
      ).toEqual(slots.filter((s) => s !== "n"));
    }
  });

  it("names no code the daemon does not have", () => {
    const stale = Object.keys(en).filter((k) => k.startsWith("codes.") && !(k.slice("codes.".length) in REGISTRY));
    expect(stale).toEqual([]);
  });
});

describe("a phrase in the reader's words", () => {
  it("words a code in English and in Arabic, choosing the plural form from n", () => {
    const head = p("develop.outcome.headline.actions", { n: 3 });
    expect(said("3 actions done on your behalf", head)).toBe("3 actions done on your behalf");
    setLocale("ar");
    expect(said("3 actions done on your behalf", head)).toBe("3 إجراءات نُفّذت نيابةً عنك");
    expect(said("", p("develop.outcome.headline.actions", { n: 2 }))).toBe("إجراءان نُفّذا نيابةً عنك");
    expect(said("", p("develop.outcome.headline.actions", { n: 1200 }))).toBe("1,200 إجراء نُفّذ نيابةً عنك");
  });

  it("formats its values: a day, dollars, a list, sentences and a phrase inside a phrase", () => {
    expect(said("", p("develop.outcome.line.made", { day: "2026-03-01" }))).toBe("Made on Mar 1, 2026.");
    expect(said("", p("develop.kit.limit.month", { usd: 1234.5 }))).toBe("$1,234.50 a month");
    expect(said("", p("develop.outcome.cost.billed", { usd: 0.0004 }))).toBe("<$0.01 billed"); // billed, so never $0.00
    const done = p("common.list", {
      items: [p("develop.outcome.done.ok", { n: 2 }), p("develop.outcome.done.failed", { n: 1 })],
    });
    expect(said("", done)).toBe("2 done, 1 failed");
    const line = p("common.sentences", {
      sentences: [p("develop.outcome.line.made", { day: "2026-03-01" }), p("develop.outcome.line.nothing")],
    });
    expect(said("", line)).toBe("Made on Mar 1, 2026. Nothing was done on your behalf yet; what it keeps is below.");
    const held = p("develop.why.grow.held", {
      facts: p("count.fact", { n: 1 }),
      sources: p("count.source", { n: 3 }),
    });
    expect(said("", held)).toContain("its history, 1 fact and 3 sources, and");
    setLocale("ar");
    expect(said("", p("develop.outcome.line.made", { day: "2026-03-01" }))).toMatch(/^أُنشئ في .*1.*2026.*\.$/);
    expect(said("", p("develop.outcome.line.made", { day: "2026-03-01" }))).not.toMatch(/[\u0660-\u0669]/);
    expect(said("", done)).toBe("نُفّذ: 2، فشل: 1");
    expect(said("", p("span.days", { n: 10.3 }))).toBe("10.3 يوم");
    expect(said("", held).replace(/[\u2066-\u2069]/g, "")).toContain("مع معلومة واحدة و3 مصادر،");
  });

  it("isolates a name inside an Arabic sentence, as any slot", () => {
    setLocale("ar");
    expect(said("", p("develop.revoke.site", { label: "Fitters" }))).toBe(`${ISOLATE[0]}Fitters${ISOLATE[1]}: وصول متصفحها`);
  });

  it("shows the daemon's English for a code it does not know, kept in its own direction", () => {
    const unknown = p("develop.not_a_code");
    expect(knows(unknown)).toBe(false);
    expect(said("Something the daemon said.", unknown)).toBe("Something the daemon said.");
    expect(said("Something the daemon said.", null)).toBe("Something the daemon said.");
    setLocale("ar");
    expect(said("Something the daemon said.", unknown)).toBe(`${ISOLATE[0]}Something the daemon said.${ISOLATE[1]}`);
    // A known code with an unknown one inside reads the English whole rather than half a sentence.
    const half = p("develop.why.grow.held", {
      facts: p("count.nothing", { n: 1 }),
      sources: p("count.source", { n: 3 }),
    });
    expect(said("The English.", half)).toBe(`${ISOLATE[0]}The English.${ISOLATE[1]}`);
  });
});

describe("an answer in the reader's words", () => {
  const answer = {
    headline: "3 actions done on your behalf",
    headline_code: p("develop.outcome.headline.actions", { n: 3 }),
    missing: ["Its report has no figure yet.", "Data"],
    missing_code: [p("develop.outcome.missing.figure"), p("common.text", { text: "Data" })],
    why: { grow: "If the work carries on…", close: "If it is done for good…" },
    why_code: { grow: p("develop.why.grow"), close: p("develop.why.close") },
    fields: [
      {
        label: "Project",
        value: "Window quotes",
        label_code: p("develop.sign.project"),
      },
    ],
    title: "A name, with no code",
  };

  it("words every field that has a code beside it, at any depth, in the field's shape, and leaves the answer as it came", () => {
    setLocale("ar");
    const out = worded(answer);
    expect(out.headline).toBe("3 إجراءات نُفّذت نيابةً عنك");
    expect(out.missing).toEqual(["لا رقم في تقريره بعد.", `${ISOLATE[0]}Data${ISOLATE[1]}`]);
    expect(out.why.close).toBe("إن انتهى نهائيًا: تبقى القرارات والإيصالات، ولا شيء منسوخ يحتاج إلى إزالة.");
    expect(out.fields[0]).toMatchObject({
      label: "المشروع",
      value: "Window quotes",
    });
    expect(out.title).toBe("A name, with no code");
    expect(answer.headline).toBe("3 actions done on your behalf");
  });

  it("keeps the English of a list whose codes do not line up with it", () => {
    expect(
      worded({
        checks: ["a", "b"],
        checks_code: [p("develop.check.close.erase")],
      }).checks,
    ).toEqual(["a", "b"]);
  });
});

describe("one field in the reader's words", () => {
  it("words a field by the code beside it, keeps one without, and says nothing for a field it lacks", () => {
    const option = {
      id: "claude_api",
      reason: "There is no Anthropic key: add one in Settings or set ANTHROPIC_API_KEY",
      reason_code: p("engines.no_key.anthropic"),
    };
    const run = { note: "Found 3 new creators." };
    setLocale("ar");
    expect(wordsOf(option, "reason")).toBe("لا يوجد مفتاح Anthropic: يمكن إضافته في الإعدادات أو ضبط ANTHROPIC_API_KEY");
    expect(wordsOf(run, "note")).toBe(`${ISOLATE[0]}Found 3 new creators.${ISOLATE[1]}`);
    expect(wordsOf(option as { id: string; reason?: string; sign_in_reason?: string }, "sign_in_reason")).toBeUndefined();
  });
});

describe("a card in the reader's words", () => {
  it("titles a card by its code, an outside agent's around its own, and names the action it signs", () => {
    const card = {
      label: "Claude Desktop asks: Change this project's brief to: An AI-music channel.",
      label_code: p("cards.asks", { asker: "Claude Desktop", label: p("cards.brief", { brief: "An AI-music channel." }) }),
    };
    expect(titleOf(card)).toBe(card.label);
    expect(titleOf({ label: "A label filed before codes" })).toBe("A label filed before codes");
    expect(actionName("propose_brief")).toBe("Changing the project's brief");
    expect(actionName("a_new_action")).toBe("a_new_action");
    setLocale("ar");
    const words = titleOf(card).replace(/[\u2066-\u2069]/g, "");
    expect(words).toBe("Claude Desktop يطلب: تغيير موجز هذا المشروع إلى: An AI-music channel.");
    expect(actionName("propose_brief")).toBe("تغيير موجز المشروع");
    expect(actionName("a_new_action")).toBe(`${ISOLATE[0]}a_new_action${ISOLATE[1]}`);
  });
});

describe("a refusal in the reader's words", () => {
  it("words a closed project's refusal with what it refuses inside it, and a busy one in a sentence of its own", () => {
    const closed = new DaemonError(
      409,
      "space_closed",
      "This project is closed, so Athena takes no new turns in it. A closed project can only be erased.",
      p("refusals.closed", { doing: p("refusals.doing.turns") }),
    );
    expect(refusal(closed, "fallback")).toBe(closed.reason);
    setLocale("ar");
    // The words inside are hers too, so they keep the sentence's direction (RLI), not their own.
    expect(refusal(closed, "fallback")).toBe("هذا المشروع مغلق، لذا \u2067لا تأخذ Athena فيه أدوارًا جديدة\u2069. المشروع المغلق لا يمكن إلا حذفه.");
    const busy = new DaemonError(409, "space_busy", "Athena is working; try again when she is done", p("refusals.busy.working"));
    expect(refusal(busy, "fallback")).toBe("Athena تعمل؛ يمكن المحاولة مرة أخرى عندما تنتهي");
  });

  it("words its code, else keeps the daemon's reason, else the fallback; a daemon that did not answer is the window's own words", () => {
    const busy = new DaemonError(400, "bad_request", "Develop comes at delivery: deliver the project first.", p("develop.missing.run"));
    expect(refusal(busy, "fallback")).toBe("No receipts: nothing was done here yet, so the reuse bars have no run to measure.");
    expect(refusal(new DaemonError(409, "space_busy", "Busy."), "fallback")).toBe("Busy.");
    expect(refusal(new DaemonError(409, "space_busy", ""), "fallback")).toBe("fallback");
    expect(refusal(new Error("boom"), "fallback")).toBe("fallback");
    setLocale("ar");
    expect(refusal(new DaemonError(0, "bad_request", "Athena's background service is not reachable"), "fallback")).toBe("خدمة Athena في الخلفية غير متاحة");
    expect(refusal(busy, "fallback")).toBe("لا إيصالات: لم يُنفَّذ شيء هنا بعد، فلا تشغيل تقيسه أشرطة إعادة الاستخدام.");
  });
});
