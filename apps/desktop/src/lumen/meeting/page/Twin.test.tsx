// The twin's pages: messages lie down one by one as they are pasted, habits stand in the person's own words, and
// a draft is only ever a draft.
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { quietMeeting } from "../testing/hands";
import type { TwinPage } from "../view";
import { Twin } from "./Twin";

function show(page: TwinPage) {
  const { meeting } = quietMeeting();
  const at = (p: TwinPage) => <Twin deck={{ kind: "twin", page: p }} down meeting={meeting} />;
  const { rerender } = render(at(page));
  return { meeting, now: (p: TwinPage) => rerender(at(p)) };
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const field = () => screen.getByLabelText<HTMLTextAreaElement>("Messages you wrote");
const lie = () => [...document.querySelectorAll(".lm-mt-twin__lie li > span")].map((s) => s.textContent);

/** Whether the page took it, or left it to the field. */
function paste(text: string): boolean {
  const event = createEvent.paste(field(), { clipboardData: { getData: () => text } });
  fireEvent(field(), event);
  return event.defaultPrevented;
}

afterEach(cleanup);

describe("messages", () => {
  const page = (more: Partial<Extract<TwinPage, { at: "paste" }>> = {}): TwinPage => ({ at: "paste", note: "Claude reads them once.", read: "Let Claude read them", texts: [], most: 3, problem: "", ...more });

  it("lie down as they are pasted; two empty lines stand between two of them, one is a paragraph", () => {
    const { meeting } = show(page());
    expect(button("Let Claude read them").disabled).toBe(true);
    expect(paste("Hi Tom,\r\n\r\nSunday works.\r\n\r\n\r\nHi Eva,\nthe car is ready.")).toBe(true);
    expect(lie()).toEqual(["Hi Tom,\n\nSunday works.", "Hi Eva,\nthe car is ready."]);
    expect(screen.getByText("2 messages")).toBeTruthy();
    fireEvent.click(button("Let Claude read them"));
    const texts = ["Hi Tom,\n\nSunday works.", "Hi Eva,\nthe car is ready."];
    // she knows what lies there, and only then that it may be read
    expect(meeting.deck.mock.calls).toEqual([[{ do: "lie", texts }], [{ do: "texts", texts }]]);
  });

  it("lie there once, however often they are pasted, and can be taken out again", () => {
    const { meeting } = show(page());
    paste("Sunday works.");
    paste("Sunday works.");
    paste("The car is ready.");
    fireEvent.click(button("Take it out: Sunday works."));
    expect(lie()).toEqual(["The car is ready."]);
    expect(meeting.deck.mock.lastCall).toEqual([{ do: "lie", texts: ["The car is ready."] }]);
  });

  it("can be typed too, and what stands in the field goes with them", () => {
    const { meeting } = show(page());
    paste("Sunday works.");
    fireEvent.input(field(), { target: { value: "See you there." } });
    expect(screen.getByText("2 messages")).toBeTruthy();
    // into the middle of something that is being written a paste goes where the cursor is
    expect(paste("at eight")).toBe(false);
    fireEvent.click(button("Let Claude read them"));
    expect(meeting.deck.mock.lastCall).toEqual([{ do: "texts", texts: ["Sunday works.", "See you there."] }]);
  });

  it("beyond the ones that are read say so", () => {
    show(page());
    paste("One.\n\n\nTwo.\n\n\nThree.\n\n\nFour.");
    expect(screen.getByText("The first 3 are enough")).toBeTruthy();
    expect([...document.querySelectorAll("li")].map((l) => l.dataset.over)).toEqual([undefined, undefined, undefined, ""]);
  });

  it("that were written into her line lie down with the others", () => {
    const { now } = show(page());
    paste("Sunday works.");
    now(page({ texts: ["The car is ready."] }));
    expect(lie()).toEqual(["Sunday works.", "The car is ready."]);
  });

  it("are there again when it is asked once more, and the reason stands beside them", () => {
    show(page({ texts: ["Sunday works."], problem: "Claude did not answer." }));
    expect(lie()).toEqual(["Sunday works."]);
    expect(screen.getByRole("alert").textContent).toBe("Claude did not answer.");
    expect(document.activeElement).toBe(field());
  });

  it("are no pictures: an empty paste does nothing", () => {
    show(page());
    expect(paste("  \n ")).toBe(false);
    expect(lie()).toEqual([]);
  });
});

describe("what they sent", () => {
  const items = [
    { id: "m0", text: "Quick one, are we still on?", about: "Friday", to: "Mira", day: "18 Dec", on: true },
    { id: "m1", text: "On it.", about: "", to: "#studio", day: "17 Dec", on: false },
  ];
  const page = (more: Partial<Extract<TwinPage, { at: "sent" }>> = {}): TwinPage => ({ at: "sent", note: "Claude reads these once and whole.", read: "Let Claude read them", items, ...more });

  it("stands there before anything has read it: what, to whom, and when", () => {
    const { meeting, now } = show(page());
    expect([...document.querySelectorAll(".lm-mt-twin__sent li")].map((l) => l.textContent)).toEqual(["To Mira, 18 DecFridayQuick one, are we still on?", "To #studio, 17 DecOn it."]);
    expect(button("Leave it out: To Mira, 18 Dec. Friday. Quick one, are we still on?").getAttribute("aria-pressed")).toBe("true");
    expect(button("Keep it: To #studio, 17 Dec. On it.").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("1 message")).toBeTruthy();
    expect(screen.getByText("Claude reads these once and whole.", { exact: false })).toBeTruthy();
    fireEvent.click(button("Keep it: To #studio, 17 Dec. On it."));
    fireEvent.click(button("Let Claude read them"));
    fireEvent.click(button("Not now"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "letter", id: "m1" }], [{ do: "keep" }], [{ do: "other" }]]);
    // with none left there is nothing to read
    now(page({ items: items.map((i) => ({ ...i, on: false })) }));
    expect(button("Let Claude read them").disabled).toBe(true);
  });
});

describe("habits", () => {
  const page = (more: Partial<Extract<TwinPage, { at: "read" }>> = {}): TwinPage => ({
    at: "read",
    busy: false,
    problem: "",
    items: [{ id: "m1", read: true, parts: [{ text: "Hey Tom", habit: "h1" }, { text: ", Sunday works. ", habit: "" }, { text: "Cheers", habit: "h2" }] }],
    habits: [
      { id: "h1", title: "You begin with Hey", seen: "In 3 of 4", words: "", on: true, lit: true },
      { id: "h2", title: "You end with Cheers", seen: "In 2 of 4", words: "Cheers, A.", on: true, lit: true },
    ],
    ...more,
  });
  const lit = () => [...document.querySelectorAll("mark[data-lit]")].map((m) => m.textContent);

  it("stand in the person's own words, and one under the hand stands alone", () => {
    show(page());
    expect(document.querySelector("p[data-read]")!.textContent).toBe("Hey Tom, Sunday works. Cheers");
    expect(lit()).toEqual(["Hey Tom", "Cheers"]);
    const h2 = button("Leave it out: You end with Cheers");
    expect(h2.textContent).toBe("You end with Cheers“Cheers, A.”");
    fireEvent.pointerEnter(h2);
    expect(lit()).toEqual(["Cheers"]);
    fireEvent.pointerLeave(h2);
    expect(lit()).toEqual(["Hey Tom", "Cheers"]);
  });

  it("can be left out and taken back, each by itself, and only then she goes on", () => {
    const { meeting, now } = show(page());
    fireEvent.click(button("Leave it out: You begin with Hey"));
    const { habits } = page() as Extract<TwinPage, { at: "read" }>;
    now(page({ habits: [{ ...habits[0]!, on: false }, habits[1]!] }));
    expect(button("Keep it: You begin with Hey").getAttribute("aria-pressed")).toBe("false");
    expect(lit()).toEqual(["Cheers"]);
    fireEvent.click(button("That's me"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "habit", id: "h1" }], [{ do: "keep" }]]);
  });

  it("are not there while the messages are being read", () => {
    show(page({ busy: true, habits: [] }));
    expect(screen.getByRole("status").textContent).toBe("Reading how you write");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("a draft", () => {
  const page = (more: Partial<Extract<TwinPage, { at: "draft" }>> = {}): TwinPage => ({ at: "draft", asks: "Can you come on Sunday?", draft: "Hey, sure.", busy: false, problem: "", ...more });

  it("says that the question is made up and that nothing was sent, and can be changed", () => {
    const { meeting } = show(page());
    expect(screen.getByRole("heading", { name: "A made-up message to you" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Your twin's draft not sent" })).toBeTruthy();
    fireEvent.click(button("Shorter"));
    fireEvent.click(button("Warmer"));
    fireEvent.click(button("That's me"));
    expect(meeting.deck.mock.calls).toEqual([[{ do: "draft", how: "short" }], [{ do: "draft", how: "warm" }], [{ do: "keep" }]]);
  });

  it("is not touched while it is being written, and a failure says why", () => {
    const { now } = show(page({ busy: true }));
    expect(screen.getAllByRole<HTMLButtonElement>("button").every((b) => b.disabled)).toBe(true);
    now(page({ problem: "The network is down." }));
    expect(screen.getByRole("alert").textContent).toBe("The network is down.");
  });
});

it("a page that comes in later is a page of its own", () => {
  const { now } = show({ at: "paste", note: "", read: "Read them on this computer", texts: [], most: 12, problem: "" });
  paste("Sunday works.");
  act(() => now({ at: "draft", asks: "", draft: "", busy: true, problem: "" }));
  expect(lie()).toEqual([]);
});
