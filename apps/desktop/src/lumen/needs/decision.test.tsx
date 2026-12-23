// The decision panel (Decision.tsx; COMPOSITION.md 2, ADR NEXT-h): each question its own thread, its
// options as many as she gave with a note, the approach each stands for, a cost and a picture; a resolved
// question folded to one line and opened again; words about one question sent from its own input; Escape
// makes it small. Fixtures invented.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { ShapeAsk } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { Decision, DecisionPill, type DecisionProps } from "./Decision";

vi.mock("../../lib/api");

const cake: ShapeAsk = {
  id: "ask-cake",
  ask: "What kind of cake?",
  why: "It sets a line of the budget.",
  kind: "scope",
  options: [
    { id: "tiers", label: "Three tiers, iced", note: "What most September weddings here have", approach: "usual", cost: 650, currency: "EUR" },
    { id: "naked", label: "A naked cake", note: "Fewer hours of work", approach: "economic", cost: 320, currency: "EUR", picture: { src: "/spaces/spc_n/pictures/pic_1", alt: "A naked cake with berries", origin: "generated", prompt: "a naked cake" } },
    { id: "cupcakes", label: "Cupcake tower", approach: "economic", cost: 240, currency: "EUR" },
    { id: "croquembouche", label: "Croquembouche", approach: "special", cost: 900, currency: "EUR", picture: { src: "/spaces/spc_n/pictures/pic_2", alt: "A croquembouche", origin: "site", site: "https://patisserie.example/cakes" } },
    { id: "cheese", label: "Tower of cheeses" },
    { id: "none", label: "No cake" },
  ],
};
const where: ShapeAsk = { id: "ask-where", ask: "Where will you marry?", kind: "scope", resolved: "country", options: [{ id: "city", label: "In the city" }, { id: "country", label: "In the country" }] };

function panel(over: Partial<DecisionProps> = {}) {
  const props: DecisionProps = { spaceId: "spc_n", asks: [where, cake], disabled: false, onPick: vi.fn(), onSay: vi.fn(), onClose: vi.fn(), words: <p>A September wedding for 90.</p>, ...over };
  render(<Decision {...props} />);
  return props;
}

const objectUrls = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  Object.assign(URL, objectUrls);
  setLocale("en");
});

describe("the decision panel", () => {
  it("holds her words, then each question as its own thread with as many options as she gave", async () => {
    vi.mocked(api.spacePicture).mockImplementation(async (_space, id) => (id === "pic_1" ? new Blob(["jpeg"]) : Promise.reject(new Error("gone"))));
    const made = vi.fn(() => "blob:pic");
    Object.assign(URL, { createObjectURL: made, revokeObjectURL: vi.fn() });
    await act(async () => void panel());
    const dialog = screen.getByRole("dialog", { name: "Decisions" });
    expect(within(dialog).getByText("A September wedding for 90.")).toBeTruthy();
    expect(within(dialog).getByText("1 question open")).toBeTruthy();
    const options = within(screen.getByRole("group", { name: "What kind of cake?" })).getAllByRole("button");
    expect(options).toHaveLength(6); // not capped at three: the daemon caps them at options_max
    const tiers = options[0]!;
    expect(tiers.textContent).toContain("What most September weddings here have");
    expect(within(tiers).getByText("Usual practice")).toBeTruthy();
    expect(within(tiers).getByText("€650")).toBeTruthy();
    expect(within(options[1]!).getByText("Economic")).toBeTruthy();
    expect(within(options[3]!).getByText("Special")).toBeTruthy();
    // a picture where the choice is seen, and where it came from
    expect(within(options[1]!).getByText("Generated")).toBeTruthy();
    expect(within(options[3]!).getByText("patisserie.example")).toBeTruthy();
    expect(api.spacePicture).toHaveBeenCalledWith("spc_n", "pic_1", expect.any(AbortSignal));
    expect((within(options[1]!).getByRole("img", { name: "A naked cake with berries" }) as HTMLImageElement).src).toBe("blob:pic");
    expect(within(options[3]!).getByText("No picture")).toBeTruthy();
    expect(within(dialog).getByText("It sets a line of the budget.")).toBeTruthy();
  });

  it("folds a resolved question to one line, and opens it again to answer it again", async () => {
    const props = panel();
    const folded = screen.getByRole("button", { name: /Where will you marry\?.*In the country/ });
    expect(folded.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("group", { name: "Where will you marry?" })).toBeNull();
    await act(async () => void fireEvent.click(folded));
    const opened = screen.getByRole("group", { name: "Where will you marry?" });
    expect(within(opened).getByRole("button", { name: "In the country" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => void fireEvent.click(within(opened).getByRole("button", { name: "In the city" })));
    expect(props.onPick).toHaveBeenCalledWith(where, where.options[0]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Fold" })));
    expect(screen.queryByRole("group", { name: "Where will you marry?" })).toBeNull();
  });

  it("sends words about one question from its own input, and draws what was said under it", async () => {
    const props = panel({
      threads: { "What kind of cake?": [{ said: "We both love berries", reply: "Then a naked cake with berries fits." }] },
      saying: { askId: "ask-cake", said: "Is cheese odd?", reply: "", running: true, problem: "" },
    });
    const thread = screen.getByRole("list", { name: "What was said about it" });
    expect(within(thread).getByText("We both love berries")).toBeTruthy();
    expect(within(thread).getByText("Then a naked cake with berries fits.")).toBeTruthy();
    expect(within(thread).getByText("Thinking…")).toBeTruthy();
    // while her reply streams, that question's input waits
    const input = screen.getByRole("textbox", { name: "Say something about: What kind of cake?" }) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    cleanup();
    const again = panel();
    const box = screen.getByRole("textbox", { name: "Say something about: What kind of cake?" });
    fireEvent.change(box, { target: { value: "  Something with fruit " } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(again.onSay).toHaveBeenCalledWith(cake, "Something with fruit");
    expect(props.onSay).not.toHaveBeenCalled();
  });

  it("waits for words while her answer is written, and lets a pick through to stop it", () => {
    panel({ running: true });
    expect((screen.getByRole("textbox", { name: "Say something about: What kind of cake?" }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /^Cupcake tower/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("is made small with Escape or its button, and the pill opens it again", async () => {
    const props = panel();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make the panel small" })));
    expect(props.onClose).toHaveBeenCalledTimes(2);
    cleanup();
    const onOpen = vi.fn();
    render(<DecisionPill asks={[where, cake]} onOpen={onOpen} autoFocus />);
    const pill = screen.getByRole("button", { name: "1 question open" });
    expect(document.activeElement).toBe(pill);
    await act(async () => void fireEvent.click(pill));
    expect(onOpen).toHaveBeenCalled();
  });

  it("reads in Arabic", () => {
    setLocale("ar");
    panel();
    expect(screen.getByRole("dialog", { name: "القرارات" })).toBeTruthy();
    expect(screen.getAllByText("المعتاد").length).toBeGreaterThan(0);
    expect(screen.getByText("سؤال واحد مفتوح")).toBeTruthy();
  });
});
