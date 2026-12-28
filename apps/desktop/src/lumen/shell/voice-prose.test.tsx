// Her words in the voice (a real walk: the bubble showed "**Venue:**", "- " and "| a | b |" as typed).
// They come through the prose door, laid out as one run of lines inside the line's own paragraph, so the
// bubble's whole-line fit and the island's and the corner's clamps count every line; a table is a line per
// row; and while she types, the rest of the reply holds its place unseen.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { proseText } from "../../ui/Prose";
import { setLocale } from "../locale/t";
import { VoiceBody } from "./Voice";
import { resetVoice, useVoice } from "./words";

const REPLY = [
  "**Venue:** the old mill, *booked*.",
  "",
  "- flowers from `Bloom`",
  "- a cake",
  "",
  "| Item | Cost |",
  "|---|---|",
  "| Venue | €1,200 |",
  "| Flowers | €700 |",
].join("\n");

function line(): HTMLElement {
  return document.querySelector<HTMLElement>(".lm-line")!;
}

/** The words a reader sees: hidden rest left out, each <br> a line break. */
function seen(el: Element): string {
  let out = "";
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent;
    else if (n instanceof HTMLBRElement) out += "\n";
    else if (n instanceof HTMLElement && !n.classList.contains("lm-rest") && !n.classList.contains("lm-you")) out += seen(n);
  });
  return out;
}

beforeEach(() => {
  setLocale("en");
  resetVoice();
});

afterEach(() => {
  cleanup();
  resetVoice();
});

describe("her words in the voice", () => {
  it("reads bold, lists and a table, with none of their marks left, as lines in the line's own paragraph", () => {
    act(() => useVoice.setState({ full: REPLY, shown: REPLY.length, seq: 1 }));
    render(<VoiceBody />);
    const el = line();
    expect(el.tagName).toBe("P");
    expect(el.textContent).not.toMatch(/\*\*|\||^- |\n- |`/);
    expect(el.querySelector("strong")!.textContent).toBe("Venue:");
    expect(el.querySelector("em")!.textContent).toBe("booked");
    expect(el.querySelector("code")!.textContent).toBe("Bloom");
    // nothing that starts a block of its own, so a clamp and a whole-line fit count every line
    expect(el.querySelector("p, div, ul, ol, li, table, blockquote, pre")).toBeNull();
    // a list item is led by its mark (kept on its line), a table in a bubble is a line per row, its cells
    // side by side, its header row bold
    expect(seen(el).split("\n")).toEqual(["Venue: the old mill, booked.", "•\u00a0flowers from Bloom", "•\u00a0a cake", "Item · Cost", "Venue · €1,200", "Flowers · €700"]);
    expect([...el.querySelectorAll("strong")].map((s) => s.textContent)).toContain("Item · Cost");
  });

  it("while she types, the reply is already read and the rest holds its place unseen", () => {
    act(() => useVoice.setState({ full: REPLY, shown: 14, speaking: true, seq: 1 }));
    render(<VoiceBody />);
    const el = line();
    // the first 14 characters of the source are "**Venue:** the": its marks are never shown, its words are
    expect(seen(el).trimEnd()).toBe("Venue: the");
    expect(el.textContent).not.toContain("**");
    const rest = [...el.querySelectorAll(".lm-rest")];
    expect(rest.length).toBeGreaterThan(0);
    rest.forEach((r) => expect(r.getAttribute("aria-hidden")).toBe("true"));
    expect(rest.map((r) => r.textContent).join("")).toContain("old mill");
    // the layout already holds every line, typed or not
    expect(el.querySelectorAll("br")).toHaveLength(5);
    act(() => useVoice.setState({ shown: REPLY.length, speaking: false }));
    expect(el.querySelector(".lm-rest")).toBeNull();
  });

  it("leaves the lines already read as they are while the next ones come", () => {
    const start = "First line, **said**.\n\n- one\n- two\n\nLast ";
    act(() => useVoice.setState({ full: start, shown: start.length, speaking: true, seq: 1 }));
    render(<VoiceBody />);
    const before = [...line().childNodes].slice(0, 6);
    act(() => useVoice.setState({ full: `${start}words here`, shown: start.length + 10 }));
    expect([...line().childNodes].slice(0, 6)).toEqual(before);
    expect(seen(line()).split("\n")).toEqual(["First line, said.", "•\u00a0one", "•\u00a0two", "Last words here"]);
  });

  it("says a plain line as it is, and her question before it", () => {
    act(() => useVoice.setState({ full: "Two venues are free on the 14th.", shown: 32, you: "Which venues?", seq: 1 }));
    render(<VoiceBody />);
    expect(seen(line())).toBe("Two venues are free on the 14th.");
    expect(line().querySelector(".lm-you")!.textContent).toContain("Which venues?");
  });

  it("shows no half-typed mark while a turn streams, and her words without marks where they are a tooltip", () => {
    act(() => useVoice.setState({ full: "Booked **Ven", shown: 12, speaking: true, seq: 1 }));
    render(<VoiceBody />);
    expect(line().textContent).toBe("Booked Ven");
    expect(line().querySelector("strong")!.textContent).toBe("Ven");
    act(() => useVoice.setState({ full: "Booked **", shown: 9 }));
    expect(line().textContent).toBe("Booked ");
    // the corner's tooltip for a reply longer than its three lines
    expect(proseText(REPLY)).toBe("Venue: the old mill, booked.\n• flowers from Bloom\n• a cake\nItem · Cost\nVenue · €1,200\nFlowers · €700");
  });
});
