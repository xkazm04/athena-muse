// The decision panel (Decision.tsx; COMPOSITION.md 2, ADR NEXT-m, ADR NEXT-n): one question in front at a
// time, its options as many as she gave with a note, the approach each stands for, a cost and a picture;
// picks kept and sent together; a resolved question folded to one line and opened again; words about one
// question sent from its own input; Escape makes it small; a plain ask's answer stands with no panel.
// Fixtures invented.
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
const guests: ShapeAsk = { id: "ask-guests", ask: "Who comes to the evening?", kind: "scope", options: [{ id: "all", label: "Everyone" }, { id: "close", label: "Close family" }] };

function panel(over: Partial<DecisionProps> = {}) {
  const props: DecisionProps = { spaceId: "spc_n", asks: [where, cake], disabled: false, onPick: vi.fn(), onSend: vi.fn(), onSay: vi.fn(), onClose: vi.fn(), words: <p>A September wedding for 90.</p>, ...over };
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
    expect(props.onPick).not.toHaveBeenCalled(); // kept, not sent
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Send 1 answer" })));
    expect(props.onSend).toHaveBeenCalledWith([{ ask: where, option: where.options[0] }]);
    cleanup();
    panel();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Where will you marry\?.*In the country/ })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Fold" })));
    expect(screen.queryByRole("group", { name: "Where will you marry?" })).toBeNull();
  });

  it("shows one question at a time, brings the next forward on a pick, and sends the picks together", async () => {
    // the owner: "Athena's decision panel is overcrowded, cannot batch questions"
    const props = panel({ asks: [cake, guests] });
    expect(screen.getByRole("group", { name: "What kind of cake?" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Who comes to the evening?" })).toBeNull();
    const steps = screen.getByRole("navigation", { name: "Questions" });
    expect(within(steps).getAllByRole("button")).toHaveLength(2);
    expect((screen.getByRole("button", { name: "Send answers" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /^Cupcake tower/ })));
    expect(screen.getByRole("group", { name: "Who comes to the evening?" })).toBeTruthy();
    expect(within(steps).getAllByRole("button")[0]!.hasAttribute("data-picked")).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Close family" })));
    // back to the first: its pick stands, and can be changed before sending
    await act(async () => void fireEvent.click(within(steps).getAllByRole("button")[0]!));
    expect(screen.getByRole("button", { name: /^Cupcake tower/ }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Send 2 answers" })));
    expect(props.onSend).toHaveBeenCalledWith([
      { ask: cake, option: cake.options[2] },
      { ask: guests, option: guests.options[1] },
    ]);
    expect(props.onPick).not.toHaveBeenCalled();
  });

  it("opens at its top, her words as their first sentence when the options would run past its foot, never scrolled to the question", () => {
    // the body 300 px tall; the open question's last option ends 560 px down. Scrolled to the question,
    // her words stood sliced under the header's rule (UI night, z- pass: the dinners', the survey's)
    const at = (el: Element) => (el.matches(".lm-dc__body") ? "body" : el.matches(".lm-dc-opts > :last-child") ? "last" : "");
    const tops: Record<string, number> = { body: 0, last: 560 };
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = tops[at(this)] ?? 0;
      return { top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    const was = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return this.matches(".lm-dc__body") ? 300 : 0; } });
    try {
      panel({ lead: <p>A September wedding. For ninety guests.</p>, brief: <p>A September wedding.</p> });
      const body = document.querySelector<HTMLElement>(".lm-dc__body")!;
      expect(body.scrollTop).toBe(0);
      expect(screen.getByText("A September wedding.")).toBeTruthy();
      expect(screen.queryByText("A September wedding. For ninety guests.")).toBeNull();
      // her words keep the way to all of them
      expect(screen.getByRole("button", { name: "Read all" }).getAttribute("aria-expanded")).toBe("false");
    } finally {
      if (was) Object.defineProperty(HTMLElement.prototype, "clientHeight", was);
      rect.mockRestore();
    }
  });

  it("stands as the page's own words for a plain ask, with nothing to decide around it", () => {
    render(<Decision spaceId="spc_n" asks={[]} disabled={false} onPick={vi.fn()} onSend={vi.fn()} onSay={vi.fn()} onClose={vi.fn()} words={<p>17 × 23 = 391.</p>} place="answer" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Her answer" }).textContent).toContain("17 × 23 = 391.");
    expect(screen.queryByRole("button")).toBeNull();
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
    // the words are a link away, so the options stand alone until they are wanted
    expect(screen.queryByRole("textbox", { name: "Say something about: What kind of cake?" })).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "In my own words" })));
    const box = screen.getByRole("textbox", { name: "Say something about: What kind of cake?" });
    fireEvent.change(box, { target: { value: "  Something with fruit " } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(again.onSay).toHaveBeenCalledWith(cake, "Something with fruit");
    expect(props.onSay).not.toHaveBeenCalled();
  });

  it("waits for words while her answer is written, and lets a pick through to stop it", () => {
    panel({ running: true });
    fireEvent.click(screen.getByRole("button", { name: "In my own words" }));
    expect((screen.getByRole("textbox", { name: "Say something about: What kind of cake?" }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /^Cupcake tower/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("is made small with Escape or its button, and the pill opens it again", async () => {
    const props = panel();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make the panel small" })));
    expect(props.onClose).toHaveBeenCalledTimes(2);
    // Escape on the page, once the keyboard's owner stepped back nothing; in a field elsewhere it stays the field's
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(3);
    const elsewhere = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(elsewhere, { key: "Escape" });
    const owned = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    owned.preventDefault();
    window.dispatchEvent(owned);
    expect(props.onClose).toHaveBeenCalledTimes(3);
    elsewhere.remove();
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

describe("keeping, the closing question", () => {
  const keep: ShapeAsk = {
    id: "keep",
    kind: "keep",
    ask: "Shall I keep this as a project?",
    why: "You will likely come back to this.",
    options: [
      { id: "static", label: "Keep it as a project", life: "static" },
      { id: "open", label: "Keep it open-ended", life: "open" },
      { id: "none", label: "Not now", life: "none" },
    ],
  };
  const sell: ShapeAsk = {
    id: "keep-sell",
    kind: "keep",
    ask: "Shall I keep this as a project to sell your flat?",
    options: [
      { id: "sell", label: "Yes, plan the sale", life: "static" },
      { id: "watch", label: "Keep watching the prices", life: "open" },
      { id: "no", label: "No, the estimate is enough", life: "none" },
    ],
  };

  it("asks last whether to keep it, each life with a line on what it means, her suggestion first", async () => {
    const props = panel({ asks: [where, keep], keepWhy: "You will likely come back to this." });
    const asked = screen.getByRole("group", { name: "Shall I keep this as a project?" });
    const [first, second, none] = within(asked).getAllByRole("button");
    expect(first!.textContent).toContain("What you know, an overview and schedules that fetch; it waits for you.");
    expect(within(first!).getByText("Her suggestion")).toBeTruthy();
    expect(second!.textContent).toContain("Keep it open-ended");
    expect(screen.getByText("You will likely come back to this.")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Shall I keep/ })).toBeNull(); // answered by keeping, not in words
    expect(screen.queryByText(/questions? open/)).toBeNull(); // the closing question is not counted as open
    await act(async () => void fireEvent.click(none!));
    expect(props.onPick).toHaveBeenCalledWith(keep, keep.options[2]);
    cleanup();
    panel({ asks: [keep], keepDeclined: true });
    expect(screen.getByRole("button", { name: /Shall I keep this as a project\?.*Not now/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("for a flat whose worth was asked, asks whether to plan its sale, in English and in Arabic", () => {
    panel({ asks: [sell] });
    expect(screen.getByRole("heading", { name: "Shall I keep this as a project to sell your flat?" })).toBeTruthy();
    expect(screen.getByText("I'd keep the listings I read, build the steps to sell with their costs, and watch the prices.")).toBeTruthy();
    const [plan, watch, no] = within(screen.getByRole("group", { name: "Shall I keep this as a project to sell your flat?" })).getAllByRole("button");
    expect([plan!.textContent, watch!.textContent, no!.textContent]).toEqual([
      "Yes, plan the saleSteps to sell, the price dashboard, deadlines",
      "Keep watching the pricesThe dashboard read again now and then",
      "No, the estimate is enough",
    ]);
    cleanup();
    setLocale("ar");
    panel({ asks: [sell] });
    expect(screen.getByRole("heading", { name: "هل أحتفظ بهذا مشروعًا لبيع شقتك؟" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /نعم، خطِّطي للبيع/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /لا، يكفيني التقدير/ })).toBeTruthy();
  });
});
