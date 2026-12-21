import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BuildUp, BuildUpPlan, KindPayload, Question } from "../../../lib/contract";
import { Matrix } from "../archetypes/Matrix";
import { kindKeysHandler } from "../registry";
import { answersOf } from "../rules";
import { FakeEngine } from "../testing/engine";
import { sortPlan } from "../testing/sort";
import { SortKind } from "./sort";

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

function mount(over: { value?: string[]; payload?: KindPayload } = {}) {
  const plan = sortPlan();
  const q = plan.questions.find((x) => x.id === "criteria") as Question;
  const answer = vi.fn();
  const preview = vi.fn();
  const say = vi.fn();
  render(
    <SortKind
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

const row = (name: string) => screen.getByRole("region", { name });
const key = (k: string) => act(() => void kindKeysHandler()?.(new KeyboardEvent("keydown", { key: k })));

describe("the sort kind", () => {
  it("lays out Athena's sort: must in order, nice, not used, and the rules that never move", () => {
    mount();
    expect(within(row("Must have")).getAllByRole("button", { name: /Must have, number/ }).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Systems design, Must have, number 1",
      "Code quality, Must have, number 2",
    ]);
    expect(within(row("Nice to have")).getByRole("button", { name: "Collaboration, Nice to have" })).toBeTruthy();
    expect(within(row("Not used")).getByRole("button", { name: "Ownership, Not used" })).toBeTruthy();
    const never = row("Never used");
    expect(within(never).getByRole("button", { name: /Years of experience\. Locked: Years alone are not evidence of skill\./ })).toBeTruthy();
    expect(within(never).getByRole("button", { name: /Rank the people\. Locked/ })).toBeTruthy();
  });

  it("answers with every counted card in order, and where each went as the payload", () => {
    const { answer } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Use this sort · 2 must, 1 nice" }));
    expect(answer).toHaveBeenCalledWith(["systems", "code", "collab"], {
      buckets: { must: ["systems", "code"], nice: ["collab"], off: ["ownership"] },
      order: ["systems", "code", "collab"],
    });
  });

  it("moves a focused card with the keys: a digit picks its bucket, the arrows reorder it, Enter answers", () => {
    const { answer, preview } = mount();
    act(() => screen.getByRole("button", { name: "Ownership, Not used" }).focus());
    key("1");
    expect(within(row("Must have")).getByRole("button", { name: "Ownership, Must have, number 3" })).toBeTruthy();
    expect(preview).toHaveBeenLastCalledWith(["systems", "code", "ownership", "collab"]);
    expect(screen.getByRole("status").textContent).toBe("Ownership moved to Must have, number 3.");
    // focus followed the card
    expect(document.activeElement?.getAttribute("data-card")).toBe("ownership");
    key("ArrowLeft");
    expect(within(row("Must have")).getByRole("button", { name: "Ownership, Must have, number 2" })).toBeTruthy();
    key("ArrowDown");
    expect(within(row("Nice to have")).getByRole("button", { name: "Ownership, Nice to have" })).toBeTruthy();
    key("Enter");
    expect(answer).toHaveBeenCalledWith(["systems", "code", "collab", "ownership"], {
      buckets: { must: ["systems", "code"], nice: ["collab", "ownership"], off: [] },
      order: ["systems", "code", "collab", "ownership"],
    });
  });

  it("keeps a required card counted, and a locked one where it is, saying why", () => {
    const { say, preview } = mount();
    act(() => screen.getByRole("button", { name: "Systems design, Must have, number 1" }).focus());
    key("3");
    expect(within(row("Must have")).getByRole("button", { name: "Systems design, Must have, number 1" })).toBeTruthy();
    expect(say).toHaveBeenCalledWith("Systems design is needed for this project, so it stays in.");
    expect(preview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Years of experience\. Locked/ }));
    expect(say).toHaveBeenLastCalledWith("“Years of experience” stays locked. Years alone are not evidence of skill.");
  });

  it("moves a picked card to the row whose name is pressed, and goes back to the suggestion", () => {
    const { preview } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Collaboration, Nice to have" }));
    expect(screen.getByRole("button", { name: "Collaboration, Nice to have" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Move Collaboration to Not used" }));
    expect(within(row("Not used")).getByRole("button", { name: "Collaboration, Not used" })).toBeTruthy();
    expect(preview).toHaveBeenLastCalledWith(["systems", "code"]);
    fireEvent.click(screen.getByRole("button", { name: "Back to my suggestion" }));
    expect(within(row("Nice to have")).getByRole("button", { name: "Collaboration, Nice to have" })).toBeTruthy();
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it("opens an answer being changed as it was sorted", () => {
    mount({ value: ["code", "systems"], payload: { buckets: { must: ["code"], nice: ["systems"], off: ["collab", "ownership"] } } });
    expect(within(row("Must have")).getByRole("button", { name: "Code quality, Must have, number 1" })).toBeTruthy();
    expect(within(row("Nice to have")).getByRole("button", { name: "Systems design, Nice to have" })).toBeTruthy();
    expect(within(row("Not used")).getAllByRole("button").flatMap((b) => b.getAttribute("data-card") ?? [])).toEqual(["collab", "ownership"]);
  });
});

describe("the matrix archetype", () => {
  it("draws the sorted criteria against the sources that may count for them", () => {
    const engine = new FakeEngine({ plans: [sortPlan()], sentences: ["onsite"] });
    const id = engine.start({ sentence: "onsite" }).id;
    engine.say(id, {});
    const b = engine.answer(id, "criteria", {
      values: ["systems", "code", "ownership"],
      payload: { buckets: { must: ["systems", "code"], nice: ["ownership"], off: ["collab"] } },
    });
    render(<Matrix parts={b.blueprint.parts} links={b.blueprint.links} narrow preview={false} plan={b.plan} buildup={b} answers={answersOf(b)} fresh={new Set()} />);
    const table = screen.getByRole("table", { name: "Criteria and the evidence that may count for each" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Work samples", "References", ""]);
    const rows = within(table).getAllByRole("rowheader").map((h) => h.textContent);
    expect(rows).toEqual(["1Systems", "2Code", "+Ownership"]);
    expect(within(table).getByText("Code: Work samples counts")).toBeTruthy();
    expect(within(table).getByText("Code: References is context only")).toBeTruthy();
    expect(screen.getByText("Teamwork")).toBeTruthy();
  });
});
