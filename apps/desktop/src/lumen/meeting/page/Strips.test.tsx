// The two strips, the blueprint and the quiet things on the ground: what is always there says what it is and what
// a touch on it does.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MEETING_TEXT_MAX } from "../../../lib/contract";
import { setLocale } from "../../locale/t";
import { quietMeeting } from "../testing/hands";
import { LABELS, NO_LABEL, type Foot as FootView, type LabelView, type View } from "../view";
import { Fore, Hint, PenField, Quiet } from "./Ground";
import { Labels } from "./Labels";
import { Foot, Top } from "./Strips";

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const FOOT: FootView = { back: true, later: true, decide: true, why: true, skip: false, place: null, invite: "answer" };

afterEach(() => {
  cleanup();
  setLocale("en");
});

describe("the strip at the top", () => {
  function show(first: Partial<View>) {
    const made = quietMeeting(first);
    const leave = vi.fn();
    render(<Top view={made.view} meeting={made.meeting} live={null} onLeave={leave} />);
    return { ...made, leave, set: (next: Partial<View>) => act(() => made.view.setState(next)) };
  }

  it("shows whether she hears you, and a touch changes it", () => {
    const { meeting, set } = show({ ears: { at: "open", percent: null } });
    const dot = button("Listening");
    expect([dot.getAttribute("aria-pressed"), dot.title]).toEqual(["true", "She hears you. Touch to stop"]);
    fireEvent.click(dot);
    expect(meeting.hands.dot).toHaveBeenCalledOnce();
    set({ ears: { at: "coming", percent: 40 } });
    expect(button("Ears, 40%")).toBe(dot);
    set({ ears: { at: "off", percent: null } });
    expect([button("Microphone off").getAttribute("aria-pressed"), dot.title]).toEqual(["false", "Let her hear you"]);
    set({ ears: { at: "never", percent: null } });
    expect(screen.queryByRole("button", { name: /Microphone|Listening|Ears/ })).toBeNull();
  });

  it("has the sound, the light and the way out", () => {
    const { meeting, leave, set } = show({ light: "dusk" });
    fireEvent.click(button("Sound on"));
    set({ soundOn: false });
    fireEvent.click(button("Sound off"));
    fireEvent.click(button("Light: Dusk"));
    fireEvent.click(button("Set up by hand"));
    expect(meeting.sound.mock.calls).toEqual([[false], [true]]);
    expect(meeting.light).toHaveBeenCalledOnce();
    expect(leave).toHaveBeenCalledOnce();
  });

  it("offers to skip the rest once the app works without it", () => {
    const { leave, set } = show({ works: false });
    expect(button("Set up by hand").title).toBe("The main settings on plain pages");
    set({ works: true });
    const out = button("Skip the rest");
    expect([out.title, screen.queryByRole("button", { name: "Set up by hand" })]).toEqual(["What is set so far stays. You'll find the rest in the app", null]);
    fireEvent.click(out);
    expect(leave).toHaveBeenCalledOnce();
  });

  it("opens the whole blueprint from the mark, once she has said who she is", () => {
    const { meeting, set } = show({ met: false });
    expect(button("Athena, show the whole blueprint").disabled).toBe(true);
    set({ met: true });
    fireEvent.click(button("Athena, show the whole blueprint"));
    expect(meeting.blueprint).toHaveBeenCalledOnce();
    set({ blueprint: true });
    expect(button("Close the blueprint").getAttribute("aria-pressed")).toBe("true");
  });

  it("does not take the keyboard with a touch: Space and Enter still belong to her", () => {
    show({});
    expect(fireEvent.mouseDown(button("Sound on"))).toBe(false);
  });
});

describe("the strip at the foot", () => {
  function show(first: Partial<View>) {
    const made = quietMeeting(first);
    const field = createRef<HTMLInputElement>();
    render(<Foot view={made.view} meeting={made.meeting} live={null} field={field} />);
    return { ...made, field: field.current!, set: (next: Partial<View>) => act(() => made.view.setState(next)) };
  }

  it("has only what can be done now, and where the short questions are", () => {
    const { meeting, set } = show({ foot: { ...FOOT, decide: false, place: { step: "light", n: 2, of: 7 } } });
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Back", "Why?", "Later"]);
    expect(screen.getByText("2 of 7")).toBeTruthy();
    for (const name of ["Back", "Why?", "Later"]) fireEvent.click(button(name));
    set({ foot: { ...FOOT, back: false, later: false, decide: false, why: false, skip: true } });
    fireEvent.click(button("Skip the introduction"));
    expect(meeting.act.mock.calls).toEqual([["back"], ["why"], ["later"], ["skip"]]);
  });

  it("invites in the field to what is asked, and hands on what is written", () => {
    const { meeting, field, set } = show({ foot: { ...FOOT, invite: "name" } });
    expect([field.placeholder, field.maxLength]).toEqual(["Type your name", MEETING_TEXT_MAX]);
    fireEvent.input(field, { target: { value: "Al" } });
    fireEvent.submit(field.form!);
    expect(meeting.hands.typed).toHaveBeenCalledWith("Al");
    expect(meeting.hands.send).toHaveBeenCalledWith("Al");
    set({ foot: { ...FOOT, invite: "about" } });
    expect(field.placeholder).toBe("Ask me anything about it");
  });

  it("answers to nothing while it is on its way out", () => {
    const { field, set } = show({ foot: FOOT });
    set({ foot: null });
    expect(field.disabled).toBe(true);
    expect(screen.getAllByRole<HTMLButtonElement>("button").every((b) => b.disabled)).toBe(true);
  });
});

describe("the blueprint", () => {
  const labels = (over: Partial<Record<(typeof LABELS)[number], Partial<LabelView>>>) =>
    Object.fromEntries(LABELS.map((id) => [id, { ...NO_LABEL, ...over[id] }])) as View["labels"];
  function show(first: Partial<View>) {
    const made = quietMeeting(first);
    render(<Labels view={made.view} meeting={made.meeting} host={createRef()} wires={createRef()} />);
    return { ...made, set: (next: Partial<View>) => act(() => made.view.setState(next)) };
  }
  const label = (id: string) => document.querySelector<HTMLButtonElement>(`[data-label="${id}"]`)!;

  it("shows what every part is set to, and nothing of a part that is not there yet", () => {
    show({ labels: labels({ mind: { at: "set", value: "Claude", mark: "claude" }, light: { at: "open" } }) });
    expect(label("mind").textContent).toBe("MindClaude");
    expect(label("light").textContent).toBe("Light");
    expect([label("mind").getAttribute("aria-hidden"), label("voice").getAttribute("aria-hidden")]).toEqual([null, "true"]);
  });

  it("can be touched only while it is open, and only where something was asked already", () => {
    const { meeting, set } = show({ labels: labels({ mind: { at: "set", value: "Claude" }, voice: { at: "later" }, light: { at: "open" } }) });
    expect(LABELS.every((id) => label(id).disabled && label(id).tabIndex === -1)).toBe(true);
    set({ blueprint: true });
    expect(LABELS.filter((id) => !label(id).disabled && label(id).tabIndex === 0)).toEqual(["mind", "voice"]);
    fireEvent.click(label("mind"));
    expect(meeting.label.mock.calls).toEqual([["mind"]]);
  });

  it("says what she is doing with a part, and which one a question is about", () => {
    show({ labels: labels({ mind: { at: "set", value: "Claude", busy: "Thinking, 3 s", lit: true } }), about: "mind" });
    expect(label("mind").textContent).toBe("MindClaudeThinking, 3 s");
    expect([label("mind").dataset.lit, label("mind").dataset.now]).toEqual(["", ""]);
  });

  it("reads from the right in Arabic, though its places are counted from the left", () => {
    act(() => setLocale("ar"));
    show({ labels: labels({ mind: { at: "set", value: "Claude" }, tone: { at: "set", value: "\u0645\u0628\u0627\u0634\u0631\u0629", busy: "3" } }) });
    const ways = (id: string) => [...label(id).querySelectorAll("span")].map((s) => s.dir);
    expect(ways("tone")).toEqual(["rtl", "rtl", "rtl"]);
    // a name stays as it is written
    expect(ways("mind")).toEqual(["rtl", "auto"]);
  });
});

describe("on the ground", () => {
  const ground = (first: Partial<View>) => {
    const made = quietMeeting(first);
    render(
      <>
        <Fore view={made.view} />
        <Quiet view={made.view} />
        <Hint view={made.view} />
        <PenField view={made.view} meeting={made.meeting} />
      </>,
    );
    return { ...made, set: (next: Partial<View>) => act(() => made.view.setState(next)) };
  };

  it("a quiet line says what follows, with the part that counts standing out, and fades with its words in it", () => {
    const { set } = ground({ note: { text: "Next: the money.", strong: "the money" } });
    const note = screen.getByRole("status");
    expect(note.innerHTML).toBe("Next: <b>the money</b>.");
    set({ note: null });
    expect([note.textContent, note.dataset.on]).toEqual(["Next: the money.", undefined]);
    set({ note: { text: "The network is down.", strong: "nowhere" } });
    expect(note.innerHTML).toBe("The network is down.");
  });

  it("the invitation stands there before the first touch, and says when she knows you already", () => {
    const { set } = ground({ hint: "first" });
    const hint = document.querySelector<HTMLElement>(".lm-mt-hint")!;
    expect(hint.textContent).toBe("Touch the lineor press Enter. Athena speaks, so turn your sound on");
    set({ hint: "back" });
    expect(hint.textContent).toBe("Touch the lineThen we go on where we were");
    set({ hint: "" });
    expect(hint.dataset.on).toBeUndefined();
  });

  it("a light that is coming glows where it will break", () => {
    const { set } = ground({ fore: { light: "day", x: 412.6, y: 380 } });
    const fore = document.querySelector<HTMLElement>(".lm-mt-fore")!;
    expect([fore.dataset.to, fore.dataset.on, fore.style.getPropertyValue("--lm-mt-x"), fore.style.getPropertyValue("--lm-mt-y")]).toEqual(["day", "", "413px", "380px"]);
    set({ fore: null });
    expect([fore.dataset.to, fore.dataset.on]).toEqual(["day", undefined]);
  });

  it("the line says that it is the place to sign where no name waits there, until the hand comes down", () => {
    const { set } = ground({ pen: "on" });
    expect(screen.queryByText("Sign here")).toBeNull();
    set({ pen: "here" });
    const here = screen.getByText("Sign here");
    expect(here.dataset.on).toBe("");
    const pen = document.querySelector(".lm-mt-pen")!;
    act(() => void pen.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 })));
    expect(here.dataset.on).toBeUndefined();
    // a finger that rests on it asks for no menu
    expect(fireEvent.contextMenu(pen)).toBe(false);
  });

  it("a pen writes only while there is something to sign, with the left button, and follows every small move", () => {
    const { meeting, set } = ground({ pen: null });
    expect(document.querySelector(".lm-mt-pen")).toBeNull();
    set({ pen: "on" });
    const pen = document.querySelector(".lm-mt-pen")!;
    // jsdom has no PointerEvent: a mouse event of the pointer's name
    const send = (type: string, [clientX, clientY]: [number, number], button = 0, between: { clientX: number; clientY: number }[] = []) => {
      const e = new MouseEvent(type, { bubbles: true, clientX, clientY, button });
      act(() => void pen.dispatchEvent(Object.assign(e, { getCoalescedEvents: () => between })));
    };
    send("pointerdown", [10, 20], 2);
    expect(meeting.pen.down).not.toHaveBeenCalled();
    send("pointerdown", [10, 20]);
    send("pointermove", [30, 40], 0, [{ clientX: 15, clientY: 25 }, { clientX: 30, clientY: 40 }]);
    send("pointermove", [50, 45]);
    send("pointerup", [50, 45]);
    expect(meeting.pen.down.mock.calls).toEqual([[10, 20]]);
    expect(meeting.pen.move.mock.calls).toEqual([[15, 25], [30, 40], [50, 45]]);
    expect(meeting.pen.up).toHaveBeenCalledOnce();
    // a palm on the glass, a gesture of the system: the stroke is over, and nobody has finished it
    send("pointerdown", [10, 20]);
    send("pointercancel", [50, 45]);
    expect(meeting.pen.up.mock.calls).toEqual([[undefined], [true]]);
  });
});
