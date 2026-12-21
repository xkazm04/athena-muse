import { afterEach, describe, expect, it } from "vitest";
import { callSite, chainOf, describe as name, distinct, parseLoc, reference } from "./locate";

afterEach(() => {
  document.body.innerHTML = "";
});

// A page as the inspect dev server stamps it: a stage file uses a shared card, whose button is inside.
function page(): HTMLElement {
  document.body.innerHTML = `
    <main data-loc="apps/desktop/src/main/stage/Stage.tsx:40:5">
      <section data-loc="apps/desktop/src/ui/CardView.tsx:12:3">
        <div data-loc="apps/desktop/src/ui/CardView.tsx:12:3">
          <button data-loc="apps/desktop/src/ui/CardView.tsx:30:9" aria-label="Sign this card"><span>Sign</span></button>
        </div>
      </section>
    </main>`;
  return document.querySelector("span")!;
}

describe("parseLoc", () => {
  it("reads a path, its line and the reference Claude Code opens", () => {
    expect(parseLoc("apps/desktop/src/main/App.tsx:88:7")).toEqual({
      path: "apps/desktop/src/main/App.tsx",
      line: 88,
      ref: "apps/desktop/src/main/App.tsx:88",
    });
  });

  it("refuses what is not a location", () => {
    expect(parseLoc("apps/desktop/src/main/App.tsx")).toBeNull();
    expect(parseLoc("")).toBeNull();
  });
});

describe("the chain under the pointer", () => {
  it("walks the stamped elements outwards, innermost first", () => {
    const refs = chainOf(page()).map((l) => l.ref);
    expect(refs).toEqual([
      "apps/desktop/src/ui/CardView.tsx:30",
      "apps/desktop/src/ui/CardView.tsx:12",
      "apps/desktop/src/ui/CardView.tsx:12",
      "apps/desktop/src/main/stage/Stage.tsx:40",
    ]);
  });

  it("lands a plain copy on the file that used the shared part", () => {
    const chain = chainOf(page());
    expect(chain[callSite(chain)]?.ref).toBe("apps/desktop/src/main/stage/Stage.tsx:40");
  });

  it("falls back to the innermost element when every file is shared", () => {
    document.body.innerHTML = `<div data-loc="apps/desktop/src/theme/Seal.tsx:4:1"><i data-loc="apps/desktop/src/lib/x.tsx:2:1"></i></div>`;
    const chain = chainOf(document.querySelector("i"));
    expect(callSite(chain)).toBe(0);
  });

  it("is empty where nothing carries its source", () => {
    document.body.innerHTML = "<div><p>plain</p></div>";
    expect(chainOf(document.querySelector("p"))).toEqual([]);
    expect(chainOf(null)).toEqual([]);
  });

  it("lists each file and line once, in order", () => {
    expect(distinct(chainOf(page())).map((l) => l.ref)).toEqual([
      "apps/desktop/src/ui/CardView.tsx:30",
      "apps/desktop/src/ui/CardView.tsx:12",
      "apps/desktop/src/main/stage/Stage.tsx:40",
    ]);
  });
});

describe("what is copied", () => {
  it("is the reference alone, or with the element pointed at named", () => {
    const span = page();
    const button = span.closest("button")!;
    const [first] = chainOf(span);
    expect(reference(first!, button, false)).toBe("apps/desktop/src/ui/CardView.tsx:30");
    expect(reference(first!, button, true)).toBe('apps/desktop/src/ui/CardView.tsx:30 <button> "Sign this card"');
  });

  it("names an element by its words, shortened, or by its tag alone", () => {
    document.body.innerHTML = `<p>${"word ".repeat(20)}</p><hr>`;
    expect(name(document.querySelector("p")!)).toBe(`<p> "${"word ".repeat(8).trimEnd()}…"`);
    expect(name(document.querySelector("hr")!)).toBe("<hr>");
  });
});
