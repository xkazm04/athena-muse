import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BuildUp, BuildUpPlan, KindPayload, Question } from "../../../lib/contract";
import { MapArchetype } from "../archetypes/Map";
import { kindKeysHandler } from "../registry";
import { answersOf } from "../rules";
import { FakeEngine } from "../testing/engine";
import { placePlan } from "../testing/place";
import { PapersKind, PinKind, PlaceKind } from "./place";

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

function mount(id: "pin" | "docs", Kind = id === "pin" ? PinKind : PapersKind, over: { value?: string[]; payload?: KindPayload } = {}) {
  const plan = placePlan();
  const q = plan.questions.find((x) => x.id === id) as Question;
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

describe("the place kind: pin", () => {
  it("draws the map offline with the building pinned, and the building floor by floor", () => {
    mount("pin");
    expect(screen.getByRole("img", { name: /Vinohrady, north up/ })).toBeTruthy();
    expect(screen.getByText("Placed from your notes, on a map that ships with Athena. No map service sees the address.")).toBeTruthy();
    const floors = screen.getByRole("radiogroup", { name: "Floor" });
    expect(within(floors).getAllByRole("radio")).toHaveLength(6);
    expect(within(floors).getByRole("radio", { name: /Floor 3/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: "Lift in the building" }).getAttribute("aria-checked")).toBe("true");
    // the drawing has no images and no links: nothing is fetched
    expect(document.querySelector("img, image, use, a")).toBeNull();
  });

  it("confirms what Athena read as her suggestion", () => {
    const { answer } = mount("pin");
    fireEvent.click(screen.getByRole("button", { name: "This is it" }));
    expect(answer).toHaveBeenCalledWith(["yes"], { extra: { floor: 3, lift: true } });
  });

  it("turns a changed floor or lift into the correction, previewed first", () => {
    const { answer, preview } = mount("pin");
    fireEvent.click(screen.getByRole("radio", { name: /Floor 5/ }));
    expect(preview).toHaveBeenLastCalledWith(["fix"]);
    key("l");
    expect(screen.getByRole("switch", { name: "Lift in the building" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Use my correction" }));
    expect(answer).toHaveBeenCalledWith(["fix"], { extra: { floor: 5, lift: false } });
  });

  it("moves the pin with the arrows while the map has focus, and records it as a mark", () => {
    const { answer } = mount("pin");
    act(() => screen.getByRole("group", { name: /Map with Your building pinned/ }).focus());
    key("ArrowRight");
    key("ArrowDown");
    key("Enter");
    expect(answer).toHaveBeenCalledWith(["fix"], { marks: [{ item: "you", x: 24, y: 24 }], extra: { floor: 3, lift: true } });
  });

  it("picks the floor with a digit, and goes back to what was read", () => {
    const { preview } = mount("pin");
    key("2");
    expect(screen.getByRole("radio", { name: /Floor 2/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Back to what I read" }));
    expect(screen.getByRole("radio", { name: /Floor 3/ }).getAttribute("aria-checked")).toBe("true");
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it("opens a correction as it was made", () => {
    mount("pin", PlaceKind, { value: ["fix"], payload: { marks: [{ item: "you", x: 40, y: -20 }], extra: { floor: 4, lift: false } } });
    expect(screen.getByRole("radio", { name: /Floor 4/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: "Use my correction" })).toBeTruthy();
  });
});

describe("the place kind: papers", () => {
  it("ticks the papers the person has, shows the step a missing one adds, and answers with the ones they have", () => {
    const { answer, preview } = mount("docs");
    const list = screen.getByRole("list", { name: "Which of these do you already have?" });
    expect(within(list).getByRole("button", { name: "Photos: you have it (1)" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(list).getByRole("button", { name: "Floor plan: missing (3)" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("status").textContent).toContain("1 step to add");
    key("1");
    expect(preview).toHaveBeenLastCalledWith(["cert"]);
    expect(within(list).getByRole("button", { name: "Photos: missing (1)" }).textContent).toContain("＋ Photographer");
    expect(screen.getByRole("status").textContent).toContain("1 of them waits for your signature.");
    fireEvent.click(within(list).getByRole("button", { name: "Floor plan: missing (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Use this list" }));
    expect(answer).toHaveBeenCalledWith(["cert", "plan"]);
  });

  it("is what a place question without a map draws", () => {
    mount("docs", PlaceKind);
    expect(screen.getByRole("button", { name: "Use this list" })).toBeTruthy();
  });
});

describe("the map archetype", () => {
  it("draws the place with the pin where the answer put it, the panels, and what you get in order", () => {
    const engine = new FakeEngine({ plans: [placePlan()], sentences: ["flat"] });
    const id = engine.start({ sentence: "flat" }).id;
    engine.say(id, {});
    engine.answer(id, "scope", { values: ["full"] });
    const b = engine.answer(id, "pin", { values: ["fix"], payload: { marks: [{ item: "you", x: 120, y: 40 }] } });
    const { container } = render(
      <MapArchetype parts={b.blueprint.parts} links={b.blueprint.links} narrow preview={false} plan={b.plan} buildup={b} answers={answersOf(b)} fresh={new Set()} />,
    );
    expect(container.querySelector(".jr-mapa__place .pn")?.getAttribute("transform")).toBe("translate(120 40)");
    expect(container.querySelector('[data-part="plancheck"]')?.textContent).toContain("Floor plan check");
    const tl = screen.getByRole("list", { name: "What you get, in order" });
    expect(within(tl).getAllByRole("listitem").map((li) => li.getAttribute("data-part"))).toEqual(["price"]);
  });
});
