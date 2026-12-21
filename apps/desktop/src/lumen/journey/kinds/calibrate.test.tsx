import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BuildUp, BuildUpPlan, KindPayload, Question } from "../../../lib/contract";
import { Pipeline, stagesOf } from "../archetypes/Pipeline";
import { kindKeysHandler } from "../registry";
import { answersOf, type ShownPart } from "../rules";
import { calibratePlan } from "../testing/calibrate";
import { FakeEngine } from "../testing/engine";
import { barOf, CalibrateCurve, CalibrateSamples, nearestOption } from "./calibrate";

afterEach(() => {
  cleanup();
});

const buildup = (plan: BuildUpPlan): BuildUp => ({
  id: "bld_t",
  sentence: plan.request,
  state: "asking",
  rev: 2,
  plan,
  answers: [],
  blueprint: { parts: [], links: [] },
  carry: [],
  engine: "claude_code",
  simulated: true,
  created: "2026-12-21T09:00:00Z",
  updated: "2026-12-21T09:00:00Z",
});

function mount(id: "samples" | "threshold", over: { value?: string[]; payload?: KindPayload } = {}) {
  const plan = calibratePlan();
  const q = plan.questions.find((x) => x.id === id) as Question;
  const Kind = id === "samples" ? CalibrateSamples : CalibrateCurve;
  const answer = vi.fn();
  const preview = vi.fn();
  const say = vi.fn();
  render(
    <Kind
      q={q}
      buildup={buildup(plan)}
      plan={plan}
      value={over.value}
      payload={over.payload}
      suggest={q.suggest}
      busy={false}
      preview={preview}
      answer={answer}
      say={say}
      stilled
    />,
  );
  return { q, answer, preview, say };
}

const key = (k: string) => act(() => void kindKeysHandler()?.(new KeyboardEvent("keydown", { key: k })));

describe("the calibrate kind: samples", () => {
  it("reads the first scan field by field and asks nothing it is sure of", () => {
    const { say } = mount("samples");
    expect(screen.getByText("ORBITAL")).toBeTruthy();
    expect(screen.getByRole("list", { name: "1 of 3 scans" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^(Issuer|Date|Reference|Currency|Net|VAT|Total|Place)/ })).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Next scan" }));
    expect(say).toHaveBeenCalledWith("A credit note from Fern Ltd. I'm unsure of one field.");
  });

  it("asks about a doubtful field, and holds the next scan until it is answered", () => {
    const { say } = mount("samples");
    fireEvent.click(screen.getByRole("button", { name: "Next scan" }));
    const ask = screen.getByRole("group", { name: "Total" });
    expect(within(ask).getByText("−90 − 18 makes −108. Did I lose a minus sign?")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next scan" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(ask).getByRole("button", { name: /−108\.00/ }));
    expect(say).toHaveBeenCalledWith("Noted: Total is −108.00, not 108.00. I was only 0.38 sure there, so I asked.");
    expect((screen.getByRole("button", { name: "Next scan" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a field it was sure of and got wrong raises the bar", () => {
    const { say } = mount("samples");
    fireEvent.click(screen.getByRole("button", { name: /^Issuer/ }));
    const ask = screen.getByRole("group", { name: "Issuer" });
    expect(within(ask).getByText("What is it, then?")).toBeTruthy();
    fireEvent.change(within(ask).getByRole("textbox", { name: "Type the right Issuer" }), { target: { value: "Orbital Coffee" } });
    fireEvent.click(within(ask).getByRole("button", { name: "Use" }));
    expect(say).toHaveBeenCalledWith("I was 0.98 sure of that and still wrong, so I'll ask you below 0.97 from now on.");
  });

  it("walks the scans by keyboard, then answers with the corrections", () => {
    const { answer, say } = mount("samples");
    key("Enter"); // the slip: nothing to ask
    key("2"); // the credit note: the likely total
    key("Enter");
    key("2"); // the taxi: the likely date
    key("Enter");
    expect(say).toHaveBeenLastCalledWith("That's 3 scans: 24 fields read, 2 corrected. I'll ask you about anything below 0.90.");
    expect(screen.getByText("What I learned from 3 scans")).toBeTruthy();
    key("2");
    expect(answer).toHaveBeenCalledWith(["s60"], { corrections: { s3: { total: "−108.00" }, s4: { date: "23 Nov 26" } }, extra: { bar: 0.9 } });
  });

  it("reopened, it shows what it learned and previews an option on hover", () => {
    const { preview } = mount("samples", { value: ["s60"], payload: { corrections: { s3: { total: "−108.00" } } } });
    expect(screen.getByText("And from here?")).toBeTruthy();
    expect(screen.getByText(/Wrong on Total \(I was 0\.38 sure\)/)).toBeTruthy();
    const more = screen.getByRole("button", { name: /120 scans/ });
    fireEvent.mouseEnter(more);
    expect(preview).toHaveBeenLastCalledWith(["s120"]);
    fireEvent.mouseLeave(more);
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it("sets the bar just above the surest miss, within its floor and ceiling", () => {
    const r = (conf: number, ok: boolean) => ({ ok, conf, val: "", label: "" });
    expect(barOf({})).toBe(0.9);
    expect(barOf({ a: r(0.58, false) })).toBe(0.9);
    expect(barOf({ a: r(0.92, false), b: r(0.99, true) })).toBe(0.94);
    expect(barOf({ a: r(0.99, false) })).toBe(0.97);
  });
});

describe("the calibrate kind: curve", () => {
  it("starts at Athena's suggestion and reads it out", () => {
    mount("threshold");
    const chart = screen.getByRole("slider", { name: "Wrong amounts in the return, est. against Your checking time, hours a year" });
    expect(chart.getAttribute("aria-valuetext")).toBe("Bar 0.90: Confidence 0.90");
    expect(screen.getByText("scans come to you")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Balanced 0.90" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("moves along the curve with the arrows, previews the nearest option and answers with the point", () => {
    const { answer, preview } = mount("threshold");
    key("ArrowRight");
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("Bar 0.91: Confidence 0.90");
    expect(preview).toHaveBeenLastCalledWith(["t90"]);
    fireEvent.click(screen.getByRole("button", { name: "Use bar 0.91" }));
    expect(answer).toHaveBeenCalledWith(["t90"], { point: 0.91 });
  });

  it("a named stop jumps there, by click or by its digit", () => {
    const { answer, preview } = mount("threshold");
    fireEvent.click(screen.getByRole("button", { name: "Strict 0.96" }));
    expect(preview).toHaveBeenLastCalledWith(["t97"]);
    key("1");
    expect(preview).toHaveBeenLastCalledWith(["t80"]);
    key("Enter");
    expect(answer).toHaveBeenCalledWith(["t80"], { point: 0.8 });
  });

  it("picks the nearest option that is not locked", () => {
    const q = calibratePlan().questions.find((x) => x.id === "threshold") as Question;
    expect(nearestOption(q, { t80: 0.8, t90: 0.9, t97: 0.97 }, 0.93)).toBe("t90");
    expect(nearestOption(q, { t80: 0.8, t90: 0.9, t97: 0.97 }, 0.95)).toBe("t97");
  });
});

describe("the pipeline archetype", () => {
  it("runs the sources through the steps, row by row, to what you get", () => {
    const engine = new FakeEngine({ plans: [calibratePlan()], sentences: ["vat"] });
    const id = engine.start({ sentence: "vat" }).id;
    engine.say(id, {});
    const b = engine.answer(id, "outcome", { values: ["draft"] });
    const { container } = render(
      <Pipeline parts={b.blueprint.parts} links={b.blueprint.links} narrow={false} preview={false} plan={b.plan} buildup={b} answers={answersOf(b)} fresh={new Set()} />,
    );
    expect(container.querySelector('.jr-pp-src [data-part="scans"]')).toBeTruthy();
    const steps = screen.getAllByRole("list", { name: /^Step \d$/ });
    expect(steps.length).toBeGreaterThan(0);
    expect(within(steps[0]!).getAllByRole("listitem").length).toBeLessThanOrEqual(3);
    expect(container.querySelector('.jr-pp-outs [data-part="return"]')).toBeTruthy();
  });

  it("groups the steps by the plan's order when it gives one, else in rows", () => {
    const p = (id: string, order?: number) => ({ id, role: "tile", label: id, state: "on", ...(order === undefined ? {} : { layout: { order } }) }) as unknown as ShownPart;
    expect(stagesOf([p("a"), p("b"), p("c")], 2).map((r) => r.map((x) => x.id))).toEqual([["a", "b"], ["c"]]);
    expect(stagesOf([p("a", 2), p("b", 1), p("c", 2)], 3).map((r) => r.map((x) => x.id))).toEqual([["b"], ["a", "c"]]);
  });
});
