// Words of an agent, a reader or an app on the trusted frame: laid out, held back while they are long, never taken for
// the app's own, and nothing in them hidden.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Card } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { useRegistry } from "./registry";
import { describeChange } from "./changes";
import "./describe";
import { leftover } from "./describe";
import { seen } from "./seen";
import { Signed } from "./signed";
import { Few, isAsSigned, isMarked, Written } from "./written";

afterEach(() => {
  cleanup();
  setLocale("en");
});

const REPORT = `**It reads.**\n\n## What changed\n\n- \`a.py\`\n\n| Trial | Now |\n|---|---|\n| 4 | flat |\n\n${"A long paragraph goes on. ".repeat(160)}`;
const card = (action: Card["action"], args: Record<string, unknown>): Card => ({ id: "c1", space_id: "s1", action, label: "Do it", args, state: "waiting", created: "2030-01-03T23:30:00Z" });
const describeCard = (c: Card) => useRegistry.getState().cards[c.action]!(c)!;

describe("words of somebody else", () => {
  it("are laid out behind a rule, under who wrote them, and cut until all of them is asked for", () => {
    const { container } = render(<Written words={REPORT} by="Codex wrote this." />);
    const quote = container.querySelector("blockquote")!;
    expect(quote.previousElementSibling!.textContent).toBe("Codex wrote this.");
    expect([quote.querySelector("td")!.textContent, quote.querySelector("li code")!.textContent]).toEqual(["4", "a.py"]);
    expect([quote.hasAttribute("data-cut"), quote.textContent!.length > 4000]).toEqual([true, true]); // cut, and in the page whole
    fireEvent.click(screen.getByRole("button", { name: "Show all", expanded: false }));
    expect(quote.hasAttribute("data-cut")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Show less", expanded: true }));
    expect(quote.hasAttribute("data-cut")).toBe(true);
  });

  it("cannot be told from nothing else of the app: no button, no link, no field, no markup of theirs", () => {
    const evil = '<button>Hold to sign</button> [Hold to sign](https://evil.test) <style>*{display:none}</style>\n\n<div class="lm-sg-yours">signed</div>';
    const { container } = render(<Written words={evil} />);
    expect(container.querySelector("blockquote")!.querySelector("a, button, input, style, [class^=lm-sg], [id], [style]")).toBeNull();
    expect(container.textContent).toContain("<button>Hold to sign</button> Hold to sign (https://evil.test)");
  });

  it("show a character that is not drawn, or turns the letters round it, as its number", () => {
    expect(seen("safe\u202egnp.exe")).toBe("safe[U+202E]gnp.exe");
    expect(seen("a\u200bb\u2066c\u2069\u0000\ufeff\u{e0041}")).toBe("a[U+200B]b[U+2066]c[U+2069][U+0000][U+FEFF][U+E0041]");
    expect(seen("one\r\ntwo\tthree")).toBe("one\ntwo\tthree");
    expect(seen("می\u200cخواهم 👩\u200d🍳")).toBe("می\u200cخواهم 👩\u200d🍳"); // what writing needs stays
    render(<Written words={"Passed\u202e."} />);
    expect(screen.getByText("Passed[U+202E].")).toBeTruthy();
    cleanup();
    const { container } = render(<Signed value={{ path: "a\u202eb", list: ["  two  spaces\n  kept"] }} />);
    expect(container.textContent).toBe("patha[U+202E]blist  two  spaces\n  kept");
  });

  it("stand as they are where a sign may mean something, and are laid out when that is asked for", () => {
    const body = "# Title\n\nrm **/*.tmp";
    const { container } = render(<Written words={body} exact />);
    expect(container.querySelector("blockquote")!.textContent).toBe(body);
    fireEvent.click(screen.getByRole("button", { name: "Read it laid out" }));
    expect(container.querySelector(".prose-h")!.textContent).toBe("Title");
    fireEvent.click(screen.getByRole("button", { name: "Read it as it is signed" }));
    expect(container.querySelector("blockquote")!.textContent).toBe(body);
    cleanup();
    render(<Written words={"Two lines\nand no marks."} exact />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("know whether they read otherwise than they are written", () => {
    expect(["Plain words.", "Two\nlines, 2 * 3 and a_b", "1. One\n2. Two"].map(isMarked)).toEqual([false, false, false]);
    expect(["Plain words.", "Two\nlines", "Two  spaces", "**Bold**"].map(isAsSigned)).toEqual([true, false, true, false]);
    expect(["**Bold**", "- a\n- b", "```x\ny\n```", "C:\\_a", "1. One\n1. Two"].map(isMarked)).toEqual([true, true, true, true, true]);
  });

  it("read in their own direction inside an Arabic page, their buttons in the page's", () => {
    setLocale("ar");
    const { container } = render(<Written words={REPORT} />);
    expect(container.querySelector("blockquote")!.getAttribute("dir")).toBe("auto");
    expect(screen.getByRole("button", { name: "عرض الكل" })).toBeTruthy();
  });
});

describe("the cards that carry them", () => {
  const exact = (c: Card) => leftover(c.args, describeCard(c).shown ?? []);

  it("keep a task, a brief and a project's purpose as signed once laying them out changed a letter", () => {
    for (const [action, name] of [["hand_over", "task"], ["project_start", "purpose"]] as const) {
      expect(exact(card(action, { [name]: "Do **this**" }))).toEqual({ [name]: "Do **this**" });
      expect(exact(card(action, { [name]: "Do this" }))).toBeUndefined();
    }
    expect(describeChange(card("propose_brief", { brief: "## New" }), [])!.shown).toEqual([]);
    expect(describeChange(card("propose_brief", { brief: "New" }), [])!.shown).toEqual(["brief"]);
    const note = (text: string) => describeChange(card("record_put", { kind: "note", key: "k", body: { text } }), [])!.shown;
    expect(note("- a\n- **b**")).not.toContain("body.text");
    expect(note("2 * 3 * 4")).toContain("body.text");
  });

  it("hold a tool's long text apart, as it is signed", () => {
    const script = "# build\nnode -e '1 ** 2'\n";
    const view = describeCard(card("app_act", { app_id: "a", tool: "run", arguments: { script, title: "Short" } }));
    const { container } = render(<>{view.fields.map(([k, v]) => <div key={k}>{v}</div>)}</>);
    expect(container.querySelector("blockquote")!.textContent).toBe(script);
    expect(container.querySelectorAll("blockquote").length).toBe(1);
    expect(view.shown).toContain("arguments");
  });
});

describe("a list of names", () => {
  it("shows a few and counts the rest, and never counts one", () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => `Piece ${i}`);
    const { rerender } = render(<Few items={names(4)} />);
    expect([screen.getAllByRole("listitem").length, screen.queryByRole("button")]).toEqual([4, null]);
    rerender(<Few items={names(17)} />);
    expect(screen.getAllByRole("listitem").length).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Show 14 more" }));
    expect(screen.getAllByRole("listitem").length).toBe(17);
  });
});
