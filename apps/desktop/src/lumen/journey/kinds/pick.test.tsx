import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Answer, BuildUp, BuildUpPlan, KindPayload, Question } from "../../../lib/contract";
import { Canvas } from "../archetypes/Canvas";
import { kindKeysHandler } from "../registry";
import { answersOf } from "../rules";
import { FakeEngine } from "../testing/engine";
import { pickPlan } from "../testing/pick";
import { PickLens, PickReact, PickSize, resolveVerdicts } from "./pick";

afterEach(() => {
  cleanup();
});

const buildup = (plan: BuildUpPlan, answers: Answer[] = []): BuildUp => ({
  id: "bld_t",
  sentence: plan.request,
  state: "asking",
  rev: 2,
  plan,
  answers,
  blueprint: { parts: [], links: [] },
  carry: [],
  engine: "claude_code",
  simulated: true,
  created: "2026-12-21T09:00:00Z",
  updated: "2026-12-21T09:00:00Z",
});

const KINDS = { decide: PickReact, checks: PickLens, size: PickSize };

function mount(id: keyof typeof KINDS, over: { value?: string[]; payload?: KindPayload; answers?: Answer[] } = {}) {
  const plan = pickPlan();
  const q = plan.questions.find((x) => x.id === id) as Question;
  const Kind = KINDS[id];
  const answer = vi.fn();
  const preview = vi.fn();
  const say = vi.fn();
  render(
    <Kind
      q={q}
      buildup={buildup(plan, over.answers)}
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

describe("the pick kind: react", () => {
  it("shows the three candidates with Athena's verdicts, and her read resolves to pick", () => {
    const { answer } = mount("decide");
    const grove = screen.getByRole("radiogroup", { name: "What Grovekeeper is to this project" });
    expect(within(grove).getByRole("radio", { name: "Keep" }).getAttribute("aria-checked")).toBe("true");
    expect(within(screen.getByRole("radiogroup", { name: "What Tideborn is to this project" })).getByRole("radio", { name: "Not here" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: "Turquoise eye on Grovekeeper works" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Use this: Pick one guardian" }));
    expect(answer).toHaveBeenCalledWith(["pick"], {
      verdicts: { grove: "keep", ember: "borrow", tide: "elsewhere" },
      marks: [
        { item: "grove", x: 0.51, y: 0.27, note: "Turquoise eye" },
        { item: "ember", x: 0.73, y: 0.2, note: "Sun disc" },
      ],
      extra: { works: { grove: ["eye"], ember: ["disc"], tide: [] } },
    });
  });

  it("a second keep turns the read into a ranking, and the plan is previewed first", () => {
    const { answer, preview } = mount("decide");
    const ember = screen.getByRole("radiogroup", { name: "What Sunforged is to this project" });
    fireEvent.mouseEnter(within(ember).getByRole("radio", { name: "Keep" }));
    expect(preview).toHaveBeenLastCalledWith(["rank"]);
    fireEvent.click(within(ember).getByRole("radio", { name: "Keep" }));
    expect(screen.getByRole("button", { name: "Use this: Rank all three" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use this: Rank all three" }));
    expect(answer.mock.calls[0]![0]).toEqual(["rank"]);
    expect(answer.mock.calls[0]![1].verdicts).toEqual({ grove: "keep", ember: "keep", tide: "elsewhere" });
  });

  it("marks a detail that works, and says so", () => {
    const { answer, say } = mount("decide");
    fireEvent.click(screen.getByRole("button", { name: "Ice crown on Tideborn works" }));
    expect(say).toHaveBeenCalledWith("Marked the Ice crown on Tideborn as working.");
    expect(screen.getByRole("button", { name: "Ice crown on Tideborn works" }).getAttribute("aria-pressed")).toBe("true");
    key("Enter");
    const p = answer.mock.calls[0]![1] as KindPayload;
    expect(p.marks).toContainEqual({ item: "tide", x: 0.42, y: 0.1, note: "Ice crown" });
  });

  it("digits cycle a candidate's verdict and Enter answers", () => {
    const { answer } = mount("decide");
    key("1"); // Grovekeeper: keep → borrow; nothing kept, something borrowed
    expect(within(screen.getByRole("radiogroup", { name: "What Grovekeeper is to this project" })).getByRole("radio", { name: "Borrow" }).getAttribute("aria-checked")).toBe("true");
    key("Enter");
    expect(answer.mock.calls[0]![0]).toEqual(["combine"]);
  });

  it("reopened, it shows the verdicts the person gave", () => {
    mount("decide", { value: ["combine"], payload: { verdicts: { grove: "borrow", ember: "borrow", tide: "elsewhere" } } });
    expect(within(screen.getByRole("radiogroup", { name: "What Grovekeeper is to this project" })).getByRole("radio", { name: "Borrow" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: "Use this: Combine the best parts" })).toBeTruthy();
  });

  it("resolves verdicts by the first rule that holds, else the suggestion", () => {
    const rules = [
      { counts: { keep: 1 }, value: "pick" },
      { counts: { keep: 0 }, min: { borrow: 1 }, value: "combine" },
    ];
    expect(resolveVerdicts(rules, { a: "keep", b: "elsewhere" }, "x")).toBe("pick");
    expect(resolveVerdicts(rules, { a: "borrow", b: "elsewhere" }, "x")).toBe("combine");
    expect(resolveVerdicts(rules, { a: "keep", b: "keep" }, "x")).toBe("x");
  });
});

describe("the pick kind: lens", () => {
  it("starts with Athena's checks on and answers with them", () => {
    const { answer } = mount("checks");
    const group = screen.getByRole("group", { name: "Checks to hold over the frame" });
    const pressed = within(group)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Use these 3 checks" }));
    expect(answer).toHaveBeenCalledWith(["silhouette", "bible", "roster"]);
  });

  it("holds a lens over the frame as it is hovered, and previews the plan with it", () => {
    const { preview } = mount("checks");
    const recall = screen.getByRole("button", { name: /A player recall test/ });
    fireEvent.mouseEnter(recall);
    expect(preview).toHaveBeenLastCalledWith(["silhouette", "bible", "roster", "recall"]);
    expect(screen.getByText("24 players, then a lineup of 12")).toBeTruthy();
    expect(screen.getByText(/Recall test · simulated/)).toBeTruthy();
    fireEvent.mouseLeave(recall);
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it("digits toggle a check and Enter answers", () => {
    const { answer } = mount("checks");
    key("2"); // the art-bible rules, off
    key("4"); // the recall test, on
    key("Enter");
    expect(answer).toHaveBeenCalledWith(["silhouette", "roster", "recall"]);
  });

  it("holds the lens over the guardian the person kept", () => {
    const kept: Answer = { question: "decide", values: ["pick"], source: "you", payload: { verdicts: { grove: "elsewhere", ember: "keep", tide: "borrow" } }, at: "2026-12-21T09:01:00Z" };
    mount("checks", { answers: [kept] });
    fireEvent.mouseEnter(screen.getByRole("button", { name: /Art-bible rules/ }));
    expect(screen.getByText("Eye line under the visor")).toBeTruthy();
    expect(screen.queryByText("A traveller for scale")).toBeNull();
  });
});

describe("the pick kind: size", () => {
  it("shows how each candidate reads at the size Athena suggests", () => {
    mount("size");
    const slider = screen.getByRole("slider");
    expect(slider.getAttribute("aria-valuetext")).toBe("64 px map icon");
    expect(screen.getByText("Crown merges with the canopy")).toBeTruthy();
    expect(screen.getByText("Disc frames the helm")).toBeTruthy();
  });

  it("moves along the sizes with the arrows and answers the one it rests on", () => {
    const { answer, preview } = mount("size");
    key("ArrowRight");
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("HUD size");
    expect(preview).toHaveBeenLastCalledWith(["hud"]);
    expect(screen.getByText("The eye carries; the antlers blur")).toBeTruthy();
    key("Enter");
    expect(answer).toHaveBeenCalledWith(["hud"]);
  });

  it("a stop is a radio; choosing one answers through the side button", () => {
    const { answer } = mount("size");
    const stops = screen.getByRole("radiogroup");
    fireEvent.click(within(stops).getByRole("radio", { name: /Full/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use Full" }));
    expect(answer).toHaveBeenCalledWith(["full"]);
  });
});

describe("the canvas archetype", () => {
  it("lays the candidates on the board with the verdicts given, the references beside them", () => {
    const engine = new FakeEngine({ plans: [pickPlan()], sentences: ["art"] });
    const id = engine.start({ sentence: "art" }).id;
    engine.say(id, {});
    const b = engine.answer(id, "decide", { values: ["combine"], payload: { verdicts: { grove: "borrow", ember: "borrow", tide: "elsewhere" } } });
    const { container } = render(
      <Canvas parts={b.blueprint.parts} links={b.blueprint.links} narrow={false} preview={false} plan={b.plan} buildup={b} answers={answersOf(b)} fresh={new Set()} />,
    );
    const board = container.querySelector(".jr-cv-cand");
    expect(board?.getAttribute("data-part")).toBe("frames");
    expect([...(board?.querySelectorAll(".jr-cv-th") ?? [])].map((x) => x.getAttribute("data-st"))).toEqual(["borrow", "borrow", "elsewhere"]);
    expect(board?.textContent).toContain("Not here");
    expect(container.querySelector('.jr-cv-board [data-part="paintover"]')).toBeTruthy();
    expect(container.querySelector('.jr-cv-outs [data-part="brief"]')).toBeTruthy();
  });
});
