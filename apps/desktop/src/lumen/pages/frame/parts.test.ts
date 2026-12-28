// What the frame is made of, piece by piece: who may speak on the private line and what is taken off it, which press
// counts, when a page hangs, whose the keyboard is, and the files that leave.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { slotsOf } from "../../locale/check";
import { frame as ar } from "../../locale/ar.frame";
import { frame as en } from "../../locale/en.frame";
import { hangs, pulse, SILENT_MS } from "./alive";
import { MARKS } from "./door";
import { calendarFile, tableFile, wordsOf } from "./files";
import { keepKeyboard, keepWindow, typeInto } from "./guard";
import { rebuilt } from "./paper";
import { lineTo, MANY, Presses, read, type Heard } from "./line";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("what a page may say", () => {
  const act = { id: 1, type: "act", press: 3, put: [{ kind: "exam", key: "law", fields: { done: 8 }, more: 1 }] };
  it("is read by its shape and nothing beside it comes along", () => {
    expect(read(act)).toEqual({ type: "act", id: 1, press: 3, put: [{ kind: "exam", key: "law", fields: { done: 8 } }], keep: [], remove: [], asks: [] });
    expect(read({ ...act, put: [{ kind: "exam:law", key: "x\ny" }] })).toBeNull();
    for (const no of [null, "act", [], {}, { type: "act" }, { id: 1, type: "daemon_info" }, { id: "1", type: "alive" }, { id: 1, type: "act", put: [] }, { id: 1, type: "stray", key: "F5" }, { id: 1, type: "past", of: "x", x: 1, y: 1 }]) expect(read(no)).toBeNull();
  });
  it("where it stands is one short text, and a sheet belongs to what is printed alone", () => {
    expect(read({ id: 1, type: "view", at: "tenant:novak", html: "<b>" })).toEqual({ type: "view", id: 1, at: "tenant:novak" });
    expect([read({ id: 1, type: "view", at: "" }), read({ id: 1, type: "view", at: {} })]).toEqual([null, null]);
    expect(read({ id: 1, type: "view", at: "x".repeat(900) })).toMatchObject({ at: "x".repeat(260) });
    const out = (as: string, sheet: unknown) => (read({ id: 1, type: "out", press: 1, as, name: "n", body: "b", sheet }) as { leaving?: object } | null)?.leaving;
    expect([out("print", "<p>b</p>"), out("print", 7), out("text", "<p>b</p>")]).toEqual([{ as: "print", name: "n", body: "b", sheet: "<p>b</p>" }, { as: "print", name: "n", body: "b" }, { as: "text", name: "n", body: "b" }]);
  });
  it("a calendar holds days and no other words where a day stands", () => {
    const m = read({ id: 1, type: "out", press: 1, as: "calendar", name: "Rounds", days: [{ title: "Eva", day: "2027-01-12", time: "08:30", minutes: 20 }, { title: "x", day: "tomorrow" }, { title: "y", day: "2027-99-99" }, { title: "z", day: "2027-01-13", time: "99:00" }] });
    expect(m).toMatchObject({ leaving: { days: [{ title: "Eva", day: "2027-01-12", time: "08:30", minutes: 20 }, { title: "z", day: "2027-01-13" }] } });
  });
});

describe("a press", () => {
  const live = (active: boolean) => new Presses(() => active, () => performance.now());
  it("is good once for an act and once for a wish", async () => {
    const p = live(true);
    p.heard(1);
    expect([await p.take(1, "act"), await p.take(1, "act"), await p.take(1, "wish"), await p.take(1, "wish")]).toEqual([true, false, true, false]);
  });
  it("counts only when the browser vouches for it, and no number counts twice", async () => {
    const no = live(false);
    no.heard(1);
    expect(await no.take(1, "act")).toBe(false);
    const p = live(true);
    p.heard(5);
    p.heard(4);
    p.heard(5);
    expect([await p.take(4, "act"), await p.take(5, "act"), await p.take(5, "act"), await p.take(6, "act")]).toEqual([false, true, false, false]);
  });
  it("is over after a minute", async () => {
    let now = 0;
    const p = new Presses(() => true, () => now);
    p.heard(1);
    now = 61_000;
    expect(await p.take(1, "act")).toBe(false);
  });
});

describe("the private line", () => {
  const door = (frame: HTMLIFrameElement, over: Partial<MessageEventInit> = {}) => {
    const c = new MessageChannel();
    const e = new MessageEvent("message", { data: { athena: 1, type: "door", bridge: 1 }, origin: "null", source: frame.contentWindow, ...over });
    Object.defineProperty(e, "ports", { value: [c.port2] });
    window.dispatchEvent(e);
    return c.port1;
  };
  it("belongs to the first door of its own frame, from a page that has no origin", async () => {
    const [mine, other] = [document.createElement("iframe"), document.createElement("iframe")];
    document.body.append(mine, other);
    const heard: Heard[] = [];
    const line = lineTo(mine, (m) => heard.push(m));
    const stranger = door(other), open = door(mine, { origin: "http://localhost" }), port = door(mine), second = door(mine);
    for (const [n, p] of [stranger, open, port, second].entries()) p.postMessage(JSON.stringify({ id: n, type: "alive" }));
    port.postMessage(JSON.stringify({ id: 9, type: "nothing we know" }));
    await vi.waitFor(() => expect(heard).toEqual([{ type: "alive", id: 2 }]));
    line.end();
    for (const p of [stranger, open, port, second]) p.close();
  });
  it("takes texts only, looks at how long one is before it is read, and never writes out what came", async () => {
    const mine = document.createElement("iframe");
    document.body.append(mine);
    const heard: Heard[] = [], line = lineTo(mine, (m) => heard.push(m)), port = door(mine);
    const written = vi.spyOn(JSON, "stringify"), parsed = vi.spyOn(JSON, "parse");
    const wide: unknown[] = [];
    wide.length = 60_000_000;
    port.postMessage({ id: 1, type: "alive", wide });
    port.postMessage(`{"id":2,"type":"alive","x":"${"x".repeat(2_000_000)}"}`);
    port.postMessage("{not a message");
    port.postMessage('{"id":3,"type":"alive"}');
    await vi.waitFor(() => expect(heard).toEqual([{ type: "alive", id: 3 }]));
    expect(written).not.toHaveBeenCalled();
    expect(parsed).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
    line.end();
    port.close();
  });
  it("closes on a page that says too much, on the line or past it, and does not look at what came past it", async () => {
    for (const past of [false, true]) {
      const mine = document.createElement("iframe"), flood = vi.fn(), hear = vi.fn();
      document.body.append(mine);
      const line = lineTo(mine, hear, undefined, flood), port = door(mine);
      const data = vi.fn(() => ({}));
      for (let i = 0; i < 1000; i++) {
        if (past) {
          const e = new MessageEvent("message", { origin: "null", source: mine.contentWindow });
          Object.defineProperty(e, "data", { get: data });
          window.dispatchEvent(e);
        } else port.postMessage('{"id":1,"type":"alive"}');
      }
      await vi.waitFor(() => expect(flood).toHaveBeenCalledTimes(1));
      await new Promise((done) => setTimeout(done, 20));
      expect(data).not.toHaveBeenCalled();
      expect(hear.mock.calls.length).toBeLessThanOrEqual(MANY);
      expect(flood).toHaveBeenCalledTimes(1);
      line.end();
      port.close();
    }
  });
});

describe("a page that hangs", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] }));
  it("is noticed within three seconds of its last sign, once", () => {
    const said = vi.fn();
    const p = pulse(said);
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(500);
      p.beat();
    }
    expect(said).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SILENT_MS + 500);
    expect(said).toHaveBeenCalledTimes(1);
    expect(SILENT_MS + 500).toBeLessThan(3000);
    vi.advanceTimersByTime(10_000);
    expect(said).toHaveBeenCalledTimes(1);
  });
  it("is not said to hang while the window is hidden", () => {
    const said = vi.fn(), hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    pulse(said);
    vi.advanceTimersByTime(60_000);
    expect(said).not.toHaveBeenCalled();
    hidden.mockRestore();
  });
  it("is opened again the first time, and given up the second time within ten minutes", () => {
    expect([hangs("a:1", 0), hangs("b:1", 0), hangs("a:1", 60_000), hangs("a:1", 120_000)]).toEqual([false, false, true, false]);
    expect(hangs("b:1", 11 * 60_000)).toBe(false);
  });
});

describe("whose the keyboard is", () => {
  let active = true;
  beforeEach(() => {
    active = true;
    Object.defineProperty(navigator, "userActivation", { value: { get isActive() { return active; } }, configurable: true });
  });
  const setUp = () => {
    const box = document.createElement("input"), frame = document.createElement("iframe");
    document.body.append(box, frame);
    const yours = vi.fn(), k = keepKeyboard(frame, yours);
    // the browser tells the window itself too when it has the keyboard again
    const taken = () => (frame.focus(), window.dispatchEvent(new Event("blur")), document.activeElement !== frame && window.dispatchEvent(new Event("focus")));
    return { box, frame, yours, k, taken };
  };
  it("goes back to where it was when the page takes it, at the latest after a second, and a letter that went astray with it", () => {
    vi.useFakeTimers();
    const { box, frame, k, taken } = setUp();
    box.value = "wher";
    box.focus();
    const typed = vi.fn();
    box.addEventListener("input", typed);
    taken();
    expect(document.activeElement).toBe(frame);
    vi.advanceTimersByTime(1000);
    expect(document.activeElement).toBe(box);
    taken();
    k.stray("e");
    expect(document.activeElement).toBe(box);
    expect([box.value, typed.mock.calls.length]).toEqual(["where", 1]);
    k.stray("Backspace");
    expect(box.value).toBe("wher");
    k.stray("Enter"); // nothing is ever sent by a letter that went astray
    expect(box.value).toBe("wher");
    k.end();
  });
  it("loses no letter where the browser says first that the window lost the keyboard, and then who has it", async () => {
    const { box, frame, k } = setUp();
    box.focus();
    window.dispatchEvent(new Event("blur")); // the box still counts as the one that has it
    frame.focus();
    k.stray("a");
    expect(box.value).toBe("a");
    expect(document.activeElement).toBe(box);
    window.dispatchEvent(new Event("blur"));
    frame.focus();
    k.stray("b");
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("ab");
    k.end();
  });
  it("is the page's also where the window goes on naming its own field, and not after a press on the window", () => {
    const { box, k } = setUp();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(window, "focus").mockImplementation(() => {});
    box.focus();
    expect(k.hers()).toBe(false);
    k.pressed();
    window.dispatchEvent(new Event("blur"));
    expect([document.activeElement, k.hers()]).toEqual([box, true]);
    k.stray("a");
    expect(box.value).toBe("a");
    box.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(k.hers()).toBe(false);
    k.end();
    vi.restoreAllMocks();
  });
  it("types nothing that came without a key: long after, with nothing pressed, or faster than a hand", () => {
    const { box, k, taken } = setUp();
    let at = performance.now();
    const clock = vi.spyOn(performance, "now").mockImplementation(() => at);
    box.focus();
    k.stray("x"); // the page never had the keyboard
    taken();
    box.focus(); // it went back
    window.dispatchEvent(new Event("focus"));
    at += 1000;
    k.stray("x");
    taken();
    active = false;
    k.stray("x");
    at += 1000;
    expect(box.value).toBe("");
    active = true;
    taken();
    for (let i = 0; i < 200; i++) k.stray("x");
    expect(box.value.length).toBeLessThanOrEqual(40);
    clock.mockRestore();
    k.end();
  });
  it("is the page's after Tab and after a press on it", () => {
    const { box, frame, yours, k, taken } = setUp();
    box.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    taken();
    expect(document.activeElement).toBe(frame);
    expect(yours).toHaveBeenLastCalledWith(true);
    k.end();
    document.body.replaceChildren();
    const next = setUp();
    next.box.focus();
    vi.useFakeTimers();
    next.taken();
    next.k.pressed(); // the browser says nothing of a mouse over a page of another process, the page's side of the line does
    vi.advanceTimersByTime(60_000);
    expect(document.activeElement).toBe(next.frame);
    next.k.end();
  });
  it("comes to the page again when it was too busy to say at once that a hand pressed, unless something was done out here since", () => {
    vi.useFakeTimers();
    const { box, frame, k, taken } = setUp();
    const late = () => (box.focus(), window.dispatchEvent(new Event("focus")), taken(), vi.advanceTimersByTime(1500));
    late();
    expect(document.activeElement).toBe(box);
    k.pressed();
    expect(document.activeElement).toBe(frame);
    vi.advanceTimersByTime(10_000);
    late();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    k.pressed();
    expect(document.activeElement).toBe(box);
    k.end();
  });
  it("types where the cursor stands, and not into what cannot be typed in", () => {
    const f = document.createElement("textarea");
    document.body.append(f);
    f.value = "ac";
    f.setSelectionRange(1, 1);
    expect([typeInto(f, "b"), f.value, typeInto(document.body, "b"), typeInto(null, "b")]).toEqual([true, "abc", false, false]);
  });
});

describe("a sheet to print", () => {
  const html = (sheet: string) => {
    const box = document.createElement("div");
    box.append(rebuilt(sheet).drawn);
    return box.innerHTML;
  };
  it("is built anew of what draws: words, tables, lines and their dress", () => {
    const sheet = `<div class="sheet" lang="en"><h1>All steps</h1><table><tbody><tr><td colspan="2">Dig</td></tr></tbody></table><p style="color: red;">by <b>Eva</b></p></div>`;
    expect(html(sheet)).toBe(sheet);
    const drawn = rebuilt(`<svg viewBox="0 0 9 9"><path d="M0 0h9" stroke="red"/></svg>`).drawn.querySelector("svg")!;
    expect([drawn.namespaceURI, drawn.getAttribute("viewBox"), drawn.firstElementChild!.getAttribute("d")]).toEqual(["http://www.w3.org/2000/svg", "0 0 9 9", "M0 0h9"]);
  });
  it.each([
    `<script>x</script>`, `<img src="//x">`, `<iframe src="//x"></iframe>`, `<object data="//x"></object>`, `<embed src="//x">`, `<link rel="stylesheet" href="//x">`, `<meta http-equiv="refresh" content="0;url=//x">`,
    `<base href="//x">`, `<video src="//x"></video>`, `<form action="//x"><input autofocus onfocus="x"></form>`, `<svg><image href="//x"/><use href="//x"/><foreignObject><img src="//x"></foreignObject><a href="//x"/></svg>`, `<template><img src="//x"></template>`,
  ])("takes nothing that runs, fetches or leads away: %s", (bad) => {
    expect(html(bad)).not.toMatch(/x|<(?!\/?svg>)/);
  });
  it("leaves out what a style or an attribute would fetch, and every handler", () => {
    expect(html(`<p onclick="x" id="a" style="background: url(//x); color: red;" class="b">w</p>`)).toBe(`<p class="b" style="color: red;">w</p>`);
    expect(html(`<svg><path fill="url(//x)" onload="x" d="M0"/></svg>`)).toBe(`<svg><path d="M0"></path></svg>`);
    expect(rebuilt(`<div><style>.a{color:red}</style></div>`).styles).toEqual([".a{color:red}"]);
  });
});

describe("a file let go in the wrong place", () => {
  const drop = (type: string, types: string[]) => {
    const e = new Event(type, { cancelable: true, bubbles: true });
    Object.defineProperty(e, "dataTransfer", { value: { types, dropEffect: "copy" } });
    document.body.dispatchEvent(e);
    return e;
  };
  it("opens nothing, and leaves what the window's own parts take and what is dragged within", () => {
    const end = keepWindow();
    expect([drop("dragover", ["Files"]).defaultPrevented, drop("drop", ["Files"]).defaultPrevented, drop("drop", ["text/plain"]).defaultPrevented]).toEqual([true, true, false]);
    const takes = (e: Event) => e.preventDefault();
    document.body.addEventListener("dragover", takes);
    const e = drop("dragover", ["Files"]) as Event & { dataTransfer: { dropEffect: string } };
    expect(e.dataTransfer.dropEffect).toBe("copy");
    document.body.removeEventListener("dragover", takes);
    end();
    expect(drop("drop", ["Files"]).defaultPrevented).toBe(false);
  });
});

describe("the files that leave", () => {
  it("a calendar opens everywhere: whole days end the day after, long lines are folded, nothing ends a line early", () => {
    let n = 0;
    const ics = calendarFile([{ title: "Eva, at home; 2nd floor\nBEGIN:VEVENT", day: "2027-01-31" }, { title: "ž".repeat(60), day: "2027-01-12", time: "23:30", minutes: 60 }], new Date("2027-01-11T08:00:00Z"), () => String(++n));
    const lines = ics.split("\r\n");
    expect(lines).toContain("DTSTART;VALUE=DATE:20270131");
    expect(lines).toContain("DTEND;VALUE=DATE:20270201");
    expect(lines).toContain("DTSTART:20270112T233000");
    expect(lines).toContain("DTEND:20270113T003000");
    expect(lines).toContain("SUMMARY:Eva\\, at home\\; 2nd floor\\nBEGIN:VEVENT");
    expect(lines.filter((l) => l === "BEGIN:VEVENT").length).toBe(2);
    expect(Math.max(...lines.map((l) => new TextEncoder().encode(l).length))).toBeLessThanOrEqual(75);
    expect(ics.replaceAll("\r\n ", "")).toContain("ž".repeat(60));
  });
  it("a table keeps words as words: no formula, no broken row, and numbers the way they are written there", () => {
    const csv = tableFile(["name", "owes"], [["=1+1", 1.5], ['Ann "A"\nLee', -3], ["+420 777 123 456", 2], ["@x", 0], ["-5", 1]], ",");
    expect(csv).toBe('\ufeffname;owes\r\n\'=1+1;1,5\r\n"Ann ""A""\nLee";-3\r\n+420 777 123 456;2\r\n\'@x;0\r\n-5;1\r\n');
    expect(tableFile(["a"], [["1,5"]])).toBe('\ufeffa\r\n"1,5"\r\n');
  });
});

describe("a sheet read as words", () => {
  it("a line for each block, the cells of a row beside each other, and nothing of its code", () => {
    expect(wordsOf(`<style>p{color:red}</style><h1>Rounds</h1><table><tr><th>Who</th><th>When</th></tr><tr><td>Eva</td><td>8:30</td></tr></table><p>Bring <b>the key</b></p><script>x()</script>`)).toBe("Rounds\nWho  When\nEva  8:30\nBring the key");
  });
});

describe("the words inside a page", () => {
  const bridge = readFileSync(resolve("../../src/athena/pages/frame/bridge.js"), "utf8");
  const [, body] = /const MARKS = (\{[\s\S]*?\});\n/.exec(bridge)!;
  const theirs = Object.fromEntries([...body!.matchAll(/(\w+): "([^"]*)"/g)].map((m) => [m[1], m[2]]));
  it("are the same in the catalog and in the bridge, and each has its Arabic", () => {
    expect(Object.keys(theirs).sort()).toEqual([...MARKS].sort());
    for (const name of MARKS) {
      const key = `frame.page.${name}` as keyof typeof en;
      expect(en[key], name).toBe(theirs[name]);
      expect(slotsOf(ar[key as keyof typeof ar] as string), name).toEqual(slotsOf(theirs[name]!));
    }
  });
});
