// What hangs from the line: every deck answers to the hand and to the keyboard, says by its name what it is, and
// tells the conversation what was done with it. It decides nothing by itself.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "../../locale/t";
import { hung, quietMeeting } from "../testing/hands";
import type { Deck, Hanging as Hung, HerselfView, KeyView, MakerView } from "../view";
import type { Scene } from "../types";
import { Hanging } from "./Hanging";
import { choose } from "./sign/pick";
import { type Variant, VARIANTS } from "./sign/registry";

function show(deck: Deck, more: Partial<Hung> = {}, keys = false) {
  const made = quietMeeting({ hanging: hung(deck, more), keys });
  render(<Hanging view={made.view} meeting={made.meeting} scene={null} calm />);
  return {
    ...made,
    /** The same deck, changed. */
    now: (next: Deck, changed: Partial<Hung> = {}) => act(() => made.view.setState({ hanging: hung(next, { ...more, ...changed }) })),
  };
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const card = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`)!;

beforeEach(() => vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => setTimeout(() => act(() => f(0)), 0)));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLocale("en");
});

describe("a deck", () => {
  it("is drawn rolled up first, so that it unrolls even when it is to hang there at once", async () => {
    show({ kind: "cards", cards: [{ id: "a", title: "One" }] });
    const deck = document.querySelector<HTMLElement>("[data-deck]")!;
    expect(deck.dataset.hang).toBe("up");
    await vi.waitFor(() => expect(deck.dataset.hang).toBe("down"));
  });
});

describe("cards", () => {
  const cards: Deck = {
    kind: "cards",
    keys: true,
    cards: [
      { id: "claude", title: "Claude", sub: "Your plan, already signed in", mark: "claude", suggested: true },
      { id: "chatgpt", title: "ChatGPT", closed: true },
    ],
  };

  it("tell which one was touched, and which one the hand is on", () => {
    const { meeting } = show(cards);
    fireEvent.pointerEnter(card("chatgpt"));
    fireEvent.pointerLeave(card("chatgpt"));
    fireEvent.click(button(/^Claude/));
    expect(meeting.over.mock.calls).toEqual([["chatgpt"], [null]]);
    expect(meeting.press.mock.calls).toEqual([["claude"]]);
  });

  it("can be touched when they are closed: that is how somebody learns why", () => {
    const { meeting } = show(cards);
    expect(button("ChatGPT").disabled).toBe(false);
    fireEvent.click(button("ChatGPT"));
    expect(meeting.press).toHaveBeenCalledWith("chatgpt");
  });

  it("follow the keyboard only for somebody who goes by keys: a touch focuses too", () => {
    const { meeting, view } = show(cards);
    fireEvent.focus(card("claude"));
    expect(meeting.over).not.toHaveBeenCalled();
    act(() => view.setState({ keys: true }));
    fireEvent.focus(card("claude"));
    expect(meeting.over).toHaveBeenCalledWith("claude", true);
  });

  it("say what is on them, with her pick, and the numbers are for the eyes only", () => {
    show(cards);
    expect(button(/^Claude/).textContent).toBe("ClaudeYour plan, already signed inAthena's pick1");
    expect(button("Claude Your plan, already signed in Athena's pick")).toBe(card("claude"));
  });

  it("show the one that is meant while it is being said, and the one that was taken", () => {
    const { now } = show(cards);
    now(cards, { near: "claude" });
    expect([card("claude").dataset.near, card("chatgpt").dataset.near]).toEqual(["", undefined]);
    now(cards, { took: "chatgpt" });
    expect([card("claude").dataset.took, card("chatgpt").dataset.took]).toEqual([undefined, ""]);
  });
});

describe("her voices", () => {
  const voices = (on: "af_heart" | "bf_emma" | null): Deck => ({
    kind: "voices",
    on,
    voices: [
      { id: "af_heart", name: "Heart", accent: "American" },
      { id: "bf_emma", name: "Emma", accent: "British" },
    ],
  });
  const use = (id: string) => within(card(id)).getAllByRole<HTMLButtonElement>("button").at(-1)!;

  it("are heard with one touch and taken with another", () => {
    const { meeting } = show(voices("af_heart"));
    fireEvent.click(button("Hear Emma, British"));
    fireEvent.click(use("af_heart"));
    expect(meeting.press.mock.calls).toEqual([["bf_emma"]]);
    expect(meeting.deck.mock.calls).toEqual([[{ do: "keep" }]]);
  });

  it("offer only the one that is heard to the keyboard, and the keyboard goes with it", () => {
    const { now } = show(voices("af_heart"));
    expect([use("af_heart").tabIndex, use("bf_emma").tabIndex]).toEqual([0, -1]);
    button("Hear Heart, American").focus();
    now(voices("bf_emma"));
    expect(document.activeElement).toBe(button("Hear Emma, British"));
    expect(button("Hear Emma, British").getAttribute("aria-pressed")).toBe("true");
  });

  it("leave the keyboard alone when it is somewhere else", () => {
    const { now } = show(voices("af_heart"));
    now(voices("bf_emma"));
    expect(document.activeElement).toBe(document.body);
  });
});

describe("her manner", () => {
  const field = (more: Partial<Extract<Deck, { kind: "manner" }>> = {}): Deck => ({ kind: "manner", at: [1, 1], on: "11", held: false, title: "Even and balanced", sample: "Your ten o'clock is at eleven now.", ...more });
  /** jsdom draws nothing: the field is 660 by 384 here, twice its design. */
  function place(share: [number, number], type: string) {
    const svg = screen.getByRole("img", { name: "From plain to kind, and from short to full" });
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ left: 100, top: 50, width: 660, height: 384 } as DOMRect);
    act(() => void svg.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 100 + share[0] * 660, clientY: 50 + share[1] * 384 })));
  }

  it("is where the hand puts the ring, from plain and short at the top left to kind and full at the bottom right", () => {
    const { meeting, now } = show(field());
    place([78 / 330, 44 / 192], "pointerdown");
    now(field({ held: true }));
    place([(78 + 2 * 87) / 330, (44 + 2 * 52) / 192], "pointermove");
    place([(78 + 87) / 330, (44 + 52) / 192], "pointerup");
    const at = meeting.deck.mock.calls.map(([a]) => a as { do: string; at: [number, number]; held: boolean });
    expect(at.map((a) => [a.at.map((v) => Math.round(v * 100) / 100), a.held])).toEqual([[[0, 0], true], [[2, 2], true], [[1, 1], false]]);
  });

  it("does not move under a hand that only passes", () => {
    const { meeting } = show(field());
    place([0.5, 0.5], "pointermove");
    expect(meeting.deck).not.toHaveBeenCalled();
  });

  it("is mirrored where people read from the right: plain is where the line begins", () => {
    setLocale("ar");
    const { meeting } = show(field());
    const svg = document.querySelector("svg[role=img]")!;
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 330, height: 192 } as DOMRect);
    act(() => void svg.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 330 - 78, clientY: 44 })));
    expect(meeting.deck).toHaveBeenCalledWith({ do: "move", at: [expect.closeTo(0, 5), 0], held: true });
  });

  it("stands there with the sentence it makes, and says that the news in it is made up", () => {
    const { now } = show(field());
    expect(screen.getByText("Your ten o'clock is at eleven now.")).toBeTruthy();
    expect(screen.getByText(/The news is made up\.$/)).toBeTruthy();
    now(field({ on: "20", sample: "Good news. You have an extra hour." }));
    expect(screen.getByText("Good news. You have an extra hour.")).toBeTruthy();
  });

  it("is kept with a button, and its name is told when it changes", () => {
    const { meeting } = show(field());
    fireEvent.click(button("This is right"));
    expect(meeting.deck).toHaveBeenCalledWith({ do: "keep" });
    expect(screen.getByRole("heading", { name: "Even and balanced" }).getAttribute("aria-live")).toBe("polite");
  });
});

describe("the paper", () => {
  const words = "My wish is to sell my car, and here is every word that goes out with it, however long it gets on the way.";
  const paper = (more: Partial<Extract<Deck, { kind: "paper" }>> = {}): Deck => ({
    kind: "paper",
    engine: "Claude",
    mark: "claude",
    name: "Anna",
    words,
    says: ["Anthropic", "About $0.01, est."],
    rows: [
      { term: "What I'd send, word for word", text: words, long: true },
      { term: "What goes with it", text: "You are Athena. Answer in at most 45 words.", long: true, fine: true },
      { term: "It costs", text: "About $0.01, est." },
      { term: "From then on", text: "I think with Claude.", then: true },
    ],
    ...more,
  });
  const LINE = { to: vi.fn() };
  const scene = { line: LINE } as unknown as Scene;
  const held = () => [...document.querySelectorAll<HTMLElement>("[data-hold]")];
  /** jsdom has no PointerEvent: a mouse event of the pointer's name. */
  const send = (type: string, button = 0) => act(() => void held()[0]!.dispatchEvent(new MouseEvent(type, { bubbles: true, button })));

  function showAs(id: Variant["id"], deck: Deck) {
    choose(id);
    const made = quietMeeting({ hanging: hung(deck) });
    render(<Hanging view={made.view} meeting={made.meeting} scene={scene} calm />);
    return { ...made, now: (next: Deck) => act(() => made.view.setState({ hanging: hung(next) })) };
  }
  afterEach(() => choose("button"));

  it("is shown in the first way, unless somebody is comparing", () => {
    show(paper());
    expect(button("Hold to start with Claude")).toBe(held()[0]);
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  describe.each(VARIANTS.map((v) => v.id))("as %s", (id) => {
    it("has one thing that is held, one line about it, and two quiet ways beside it", () => {
      showAs(id, paper());
      expect(held()).toHaveLength(1);
      expect(held()[0]!.getAttribute("aria-label")).toMatch(/^Hold /);
      expect(document.getElementById(held()[0]!.getAttribute("aria-describedby")!)!.textContent).toBe("One messageAnthropicAbout $0.01, est.");
      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([expect.stringMatching(/^Hold /), "Read everything that goes out", "Not now"]);
    });

    it("is held by the pointer and not clicked, and says when the system took it away", () => {
      const { meeting } = showAs(id, paper());
      fireEvent.click(held()[0]!);
      send("pointerdown", 2);
      expect(meeting.seal.press).not.toHaveBeenCalled();
      send("pointerdown");
      send("pointerup");
      send("pointerdown");
      send("pointercancel");
      expect(meeting.seal.press.mock.calls).toEqual([[true], [false, undefined], [true], [false, true]]);
      expect(meeting.press).not.toHaveBeenCalled();
      // a finger that rests on it asks for no menu
      expect(fireEvent.contextMenu(held()[0]!)).toBe(false);
    });

    it("shows how full it is", () => {
      const { held: fill } = showAs(id, paper());
      fill(0.5);
      expect([held()[0]!.style.getPropertyValue("--lm-mt-p"), held()[0]!.hasAttribute("data-held")]).toEqual(["0.5000", true]);
      fill(0);
      expect(held()[0]!.hasAttribute("data-held")).toBe(false);
    });

    it("opens all of it, and can be put off", () => {
      const { meeting } = showAs(id, paper());
      fireEvent.click(button("Read everything that goes out"));
      fireEvent.click(button("Not now"));
      expect(meeting.deck.mock.calls.filter(([a]) => a.do !== "room")).toEqual([[{ do: "read", on: true }], [{ do: "other" }]]);
    });

    it("stands there while it is put together, and holds nothing when something is wrong with it", () => {
      const { now } = showAs(id, paper({ rows: [], says: [], busy: true }));
      expect(screen.getByText("I'm putting it together")).toBeTruthy();
      expect(held()[0]!.getAttribute("aria-disabled")).toBe("true");
      now(paper({ problem: "The network is down." }));
      expect(screen.getByRole("alert").textContent).toBe("The network is down.");
      expect(held()).toEqual([]);
      expect(button("Not now")).toBeTruthy();
    });
  });

  it("as a letter carries the message and the name, and something in the place of a name that is not there", () => {
    const { now } = showAs("letter", paper());
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByText("To Claude")).toBeTruthy();
    expect(document.querySelectorAll(".lm-mt-letter__name path")).toHaveLength(4);
    now(paper({ name: "" }));
    expect(document.querySelectorAll(".lm-mt-letter__name path")).toHaveLength(6);
    // a script the page has no strokes for is set by the browser
    now(paper({ name: "سارة" }));
    expect(document.querySelector(".lm-mt-letter__name")!.textContent).toBe("سارة");
  });

  it("as a broken line opens it, closes it with what is held, and leaves it whole", () => {
    LINE.to.mockClear();
    const { meeting, held: fill, now } = showAs("join", paper());
    expect(screen.getByText("Anna")).toBeTruthy();
    const gap = () => (LINE.to.mock.calls.at(-1)![0] as { gap: number }).gap;
    const open = gap();
    expect(open).toBeGreaterThan(100);
    fill(0.5);
    expect(gap()).toBeCloseTo(open / 2);
    fill(1);
    expect(gap()).toBe(0);
    fill(0);
    now(paper({ whole: true }));
    expect(gap()).toBe(0);
    expect(meeting.deck).toHaveBeenLastCalledWith({ do: "room", px: 0 });
  });

  it("shows every word that goes out, in boxes that can be read to their end by keyboard, and holds nothing meanwhile", () => {
    const { meeting } = show(paper({ whole: true }));
    const box = screen.getByRole("region", { name: "What I'd send, word for word, all of it" });
    expect([box.textContent, box.tabIndex]).toEqual([words, 0]);
    expect(screen.getByRole("region", { name: "What goes with it, all of it" }).textContent).toBe("You are Athena. Answer in at most 45 words.");
    expect(screen.getByText("It costs").nextElementSibling!.textContent).toBe("About $0.01, est.");
    expect([...document.querySelectorAll(".lm-mt-paper dt")].at(-1)!.closest(".lm-mt-paper__then")!.textContent).toBe("From then onI think with Claude.");
    expect(held()).toEqual([]);
    expect(document.activeElement).toBe(button("Close"));
    fireEvent.click(button("Close"));
    fireEvent.keyDown(box, { key: "Escape" });
    expect(meeting.deck.mock.calls).toEqual([[{ do: "read", on: false }], [{ do: "read", on: false }]]);
  });
});

describe("what an engine still needs", () => {
  const ready = (more: Partial<Extract<Deck, { kind: "ready" }>> = {}): Deck => ({
    kind: "ready",
    mark: "claude",
    title: "Sign in with Claude Code",
    reason: "Run `claude auth login` once.",
    commands: ["claude auth login"],
    signs: false,
    checking: false,
    found: false,
    ...more,
  });
  const clipboard = (writeText: () => Promise<void>) => vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));

  it("names the command, and copies it", async () => {
    const write = vi.fn(async () => {});
    clipboard(write);
    show(ready());
    expect([...document.querySelectorAll("code")].map((c) => c.textContent)).toEqual(["claude auth login", "claude auth login"]);
    const copy = button("Copy claude auth login");
    fireEvent.click(copy);
    await vi.waitFor(() => expect(copy.textContent).toBe("Copied"));
    expect(write).toHaveBeenCalledWith("claude auth login");
  });

  it("says so when it could not be copied", async () => {
    clipboard(async () => Promise.reject(new Error("no")));
    show(ready());
    fireEvent.click(button("Copy claude auth login"));
    await vi.waitFor(() => expect(button("Copy claude auth login").textContent).toBe("Could not copy"));
  });

  it("is looked for by itself, and at once when somebody asks", () => {
    const { meeting, now } = show(ready());
    expect(screen.getByRole("status").textContent).toBe("I look every few seconds");
    fireEvent.click(button("Look again"));
    now(ready({ checking: true }));
    expect(screen.getByRole("status").textContent).toBe("Looking");
    expect(button("Look again").disabled).toBe(true);
    now(ready({ found: true }));
    expect(screen.getByRole("status").textContent).toBe("It's here");
    fireEvent.click(button("Take another one"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "check" }], [{ do: "other" }]]);
  });
});

describe("an invitation", () => {
  const invite = (more: Partial<Extract<Deck, { kind: "invite" }>> = {}): Deck => ({ kind: "invite", waiting: true, busy: false, problem: "", ...more });
  const field = () => screen.getByLabelText<HTMLInputElement>("Or type the code it shows");

  it("waits for the browser and says so, and takes a typed code as well", () => {
    const { meeting } = show(invite());
    expect(screen.getByRole("status").textContent).toBe("Waiting for your browser");
    expect(button("Use it").disabled).toBe(true);
    fireEvent.change(field(), { target: { value: " abcd-2345 " } });
    fireEvent.submit(field().form!);
    fireEvent.click(button("Open it again"));
    fireEvent.click(button("Take another one"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "code", code: "abcd-2345" }], [{ do: "open" }], [{ do: "other" }]]);
  });

  it("says what went wrong, and keeps the code that was typed", () => {
    const { meeting, now } = show(invite());
    fireEvent.change(field(), { target: { value: "abcd-2345" } });
    now(invite({ busy: true }));
    fireEvent.submit(field().form!);
    expect(meeting.deck).not.toHaveBeenCalled();
    now(invite({ waiting: false, problem: "That code did not work." }));
    expect(screen.getByRole("alert").textContent).toBe("That code did not work.");
    expect(field().value).toBe("abcd-2345");
    expect(button("Open the page")).toBeTruthy();
  });
});

describe("the makers", () => {
  const maker = (id: Exclude<MakerView["id"], "leonardo">, more: Partial<MakerView> = {}): MakerView => ({
    id,
    mark: id === "claude" ? "claude" : id === "chatgpt" ? "openai" : "meta",
    title: { claude: "Claude", chatgpt: "ChatGPT", muse: "Muse" }[id],
    sub: "My plan",
    on: false,
    main: false,
    suggested: false,
    does: "Use my plan",
    beside: "or a key",
    busy: false,
    asked: false,
    closed: false,
    ...more,
  });
  const makers = (claude: Partial<MakerView> = {}, go = "", key: KeyView | null = null): Deck => ({
    kind: "makers",
    makers: [maker("claude", claude), maker("chatgpt"), maker("muse")],
    more: [{ id: "local", mark: "local", title: "A local model", sub: "It runs on this computer" }],
    go,
    key,
  });
  const keyed = (more: Partial<KeyView> = {}) =>
    makers({ asked: true }, "", { maker: "claude", label: "My Anthropic key", note: "It is tried at api.anthropic.com.", busy: false, problem: "", unsure: false, ...more });
  const card = (name: string) => within(screen.getByRole("region", { name }));
  const field = () => screen.getByLabelText<HTMLInputElement>("My Anthropic key");
  const write = (text: string) => fireEvent.input(field(), { target: { value: text } });

  it("each have their own mark, one button and a quieter way", () => {
    const { meeting } = show(makers());
    for (const [name, brand] of [["Claude", "claude"], ["ChatGPT", "openai"], ["Muse", "meta"]] as const)
      expect(screen.getByRole("region", { name }).querySelector(`[data-brand="${brand}"]`)).toBeTruthy();
    fireEvent.click(card("ChatGPT").getByText("Use my plan"));
    fireEvent.click(card("Muse").getByText("or a key"));
    fireEvent.click(button(/^A local model/));
    expect(meeting.press.mock.calls).toEqual([["chatgpt"], ["local"]]);
    expect(meeting.deck.mock.calls).toEqual([[{ do: "beside", maker: "muse" }]]);
  });

  it("say which is the default, and go on once one is connected", () => {
    const { meeting, now } = show(makers({ suggested: true }));
    expect(card("Claude").getByText("Athena's pick")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Go on/ })).toBeNull();
    now(makers({ on: true, main: true, does: "", sub: "Connected, on my plan" }, "Go on with Claude"));
    expect(card("Claude").getByText("Default")).toBeTruthy();
    expect(card("Claude").queryByText("Use my plan")).toBeNull();
    fireEvent.click(button("Go on with Claude"));
    expect(meeting.deck).toHaveBeenLastCalledWith({ do: "on" });
  });

  it("let her draw herself once the price is known, and say why not when nobody can", () => {
    const drawers = (herself: Partial<HerselfView>): Deck => ({
      ...(makers({ on: true, main: true }, "Go on with ChatGPT") as Extract<Deck, { kind: "makers" }>),
      more: [],
      herself: { does: "Let her draw herself", says: "", problem: "", ready: false, ...herself },
    });
    const { meeting, now } = show(drawers({}));
    expect(button("Let her draw herself").disabled).toBe(true);
    expect(screen.queryByRole("group", { name: "Quieter ways" })).toBeNull();
    now(drawers({ says: "Counts towards my ChatGPT plan", ready: true }));
    expect(screen.getByRole("button", { name: "Let her draw herself", description: "Counts towards my ChatGPT plan" })).toBeTruthy();
    fireEvent.click(button("Let her draw herself"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "self" }]]);
    now(drawers({ problem: "Pictures are off here." }));
    expect(screen.getByText("Pictures are off here.").className).toBe("lm-mt-problem");
    expect(button("Let her draw herself").disabled).toBe(true);
  });

  it("take a key as it was typed, and it leaves the page in the same moment", () => {
    const { meeting } = show(keyed());
    expect(field().type).toBe("password");
    expect(button("Connect").disabled).toBe(true);
    write("  not-a-real-key  ");
    fireEvent.click(button("Connect"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "save", key: "not-a-real-key" }]]);
    expect(field().value).toBe("");
    expect(document.body.innerHTML).not.toContain("not-a-real-key");
    expect(button("Connect").disabled).toBe(true);
  });

  it("take no key when there is none, or while one is tried", () => {
    const { meeting, now } = show(keyed());
    fireEvent.submit(field().form!);
    write("not-a-real-key");
    now(keyed({ busy: true }));
    fireEvent.submit(field().form!);
    expect(meeting.deck).not.toHaveBeenCalled();
    expect(button("Trying it").disabled).toBe(true);
  });

  it("have the field ready, unless somebody is writing to her", async () => {
    show(keyed());
    await vi.waitFor(() => expect(document.activeElement).toBe(field()));
    cleanup();
    const foot = document.body.appendChild(document.createElement("input"));
    foot.value = "Which one is";
    foot.focus();
    show(keyed());
    await vi.waitFor(() => expect(document.querySelector<HTMLElement>("[data-deck]")!.dataset.hang).toBe("down"));
    expect(document.activeElement).toBe(foot);
    foot.remove();
  });

  it("say why a key was refused, and the next one can be pasted right away", async () => {
    const { meeting, now } = show(keyed());
    await vi.waitFor(() => expect(document.activeElement).toBe(field()));
    // a browser takes the keyboard from a field that is closed
    now(keyed({ busy: true }));
    field().blur();
    now(keyed({ problem: "Anthropic refused it. It was not kept." }));
    expect(screen.getByRole("alert").textContent).toBe("Anthropic refused it. It was not kept.");
    expect(document.activeElement).toBe(field());
    expect(screen.queryByText("Keep it anyway")).toBeNull();
    now(keyed({ problem: "It could not be checked.", unsure: true }));
    fireEvent.click(button("Keep it anyway"));
    expect(meeting.deck).toHaveBeenLastCalledWith({ do: "anyway" });
  });
});
