// The map as a person uses it (MapView.tsx): everything there or counted, one thing read in the middle, what falls shown
// before it falls, and nothing lost of what is written, whatever the daemon says to it.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lab, LabChange, LabRound } from "../../../lib/contract";
import { marksOf } from "../model";
import labs from "../testing/labs.json";
import designs from "./map.designs.json";
import { COUNT, DO, LOOK, PEN, SAY } from "./map.words";
import { MapView } from "./MapView";
import { reachOf } from "./reach";
import { wouldOf } from "./would";

const { whole, empty } = labs as unknown as Record<string, Lab>;
const took = (changes: LabChange[]): LabRound => ({ changed: changes.flatMap((c) => ("id" in c && c.do.endsWith("_add") ? [{ id: `real:${c.id}`, name: "", what: "new" }] : [])) }) as unknown as LabRound;

function Held({ lab, onChange, over }: { lab: Lab; onChange: (c: LabChange[]) => Promise<LabRound | null>; over: Partial<Parameters<typeof MapView>[0]> }) {
  const [picked, onPick] = useState<string | null>(null);
  const [pointed, onPoint] = useState<string | null>(null);
  const back = useRef<string | null>(null);
  return <MapView lab={lab} reach={reachOf(lab)} marks={marksOf(lab, { asking: null, fresh: null })} ask={null} would={null} fresh={null} again={new Map()} room={{ width: 1000, height: 665 }} floor={12} turn="" docked={false} under={false} waits={false} drafts={false} back={back} pointed={pointed} onPoint={onPoint} picked={picked} onPick={onPick} onOpen={vi.fn()} onChange={onChange} onUndo={vi.fn()} onRedo={vi.fn()} onKeep={vi.fn()} onIdea={vi.fn()} onAbout={vi.fn()} onHolds={vi.fn()} onList={vi.fn()} {...over} />;
}
function shown(lab: Lab = whole!, over: Partial<Parameters<typeof MapView>[0]> = {}) {
  const onChange = (over.onChange as ReturnType<typeof vi.fn>) ?? vi.fn(async (c: LabChange[]) => took(c));
  render(<Held lab={lab} onChange={onChange} over={over} />);
  return { onChange };
}
/** The clinics of the studies: ninety decisions, more than have room in the smallest window. */
const clinic = (() => {
  const lab = (designs as unknown as Record<string, Lab>).clinic!;
  return { ...lab, points: lab.points.map((p) => ({ ...p, text: p.name })), out: [], doing: [] } as unknown as Lab;
})();

/** Takes changes as the daemon does: each step is the last one until another comes or it is taken back. */
function Lives({ from, hand, over = {} }: { from: Lab; hand: { current: { lab: Lab; change: (c: LabChange[]) => Promise<LabRound>; undo: () => void } | null }; over?: Partial<Parameters<typeof MapView>[0]> }) {
  const [lab, setLab] = useState(from);
  const past = useRef<Lab[]>([]);
  const now = useRef(lab);
  const to = (next: Lab) => setLab((now.current = next));
  const change = async (changes: LabChange[]) => {
    const was = now.current;
    const n = was.rev + 1;
    const ids = new Map<string, string>();
    const real = (id: string) => ids.get(id) ?? id;
    const next = { ...was, rev: n, areas: [...was.areas], points: [...was.points], links: [...was.links], out: [...was.out] };
    const changed: LabRound["changed"] = [];
    for (const c of changes) {
      if (c.do === "area_add" || c.do === "point_add") {
        ids.set(c.id, `${c.id}_${n}`);
        changed.push({ id: real(c.id), name: c.name, what: "new" } as LabRound["changed"][number]);
        if (c.do === "area_add") next.areas.push({ id: real(c.id), name: c.name, about: c.about, state: "kept", hue: 90 });
        else next.points.push({ id: real(c.id), area: real(c.area), name: c.name, text: c.text, state: "kept", origin: "person", at_rev: n });
      } else if (c.do === "link") next.links.push({ point: real(c.point), on: real(c.on), why: c.why });
      else if (c.do === "point_out") {
        const p = next.points.find((x) => x.id === c.id)!;
        next.points = next.points.filter((x) => x !== p);
        next.links = next.links.filter((l) => l.point !== c.id && l.on !== c.id);
        next.out.push({ id: c.id, name: p.name } as Lab["out"][number]);
        changed.push({ id: c.id, name: p.name, what: "out" } as LabRound["changed"][number]);
      }
    }
    const round = { id: `r_${n}`, n, at: "2026-12-28T10:00:00Z", source: "hand", changed } as LabRound;
    past.current.push(was);
    to({ ...next, last: round } as Lab);
    return round;
  };
  const undo = () => {
    const was = past.current.pop();
    if (was) to({ ...was, rev: now.current.rev + 1 });
  };
  hand.current = { lab, change, undo };
  return <Held lab={lab} onChange={change} over={{ onUndo: undo, ...over }} />;
}
function lives(from: Lab, over: Partial<Parameters<typeof MapView>[0]> = {}) {
  const hand: Parameters<typeof Lives>[0]["hand"] = { current: null };
  const { rerender } = render(<Lives from={from} hand={hand} over={over} />);
  return { now: () => hand.current!.lab, change: (c: LabChange[]) => act(async () => void (await hand.current!.change(c))), undo: () => act(async () => hand.current!.undo()), again: (more: typeof over) => rerender(<Lives from={from} hand={hand} over={more} />) };
}
const map = () => document.querySelector<HTMLElement>(".lm-map")!;
const lit = () => document.querySelectorAll(".lm-map-word[data-on]").length;
const word = (id: string) => document.querySelector<HTMLElement>(`[data-rove="${id}"]`)!;
const middle = () => document.querySelector<HTMLElement>(".lm-map-middle")!;
const pen = () => document.querySelector<HTMLTextAreaElement>(".lm-map-pen textarea");
const heaviest = [...reachOf(whole!).weight].sort((a, b) => b[1] - a[1])[0]![0];
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

beforeEach(() => {
  localStorage.clear();
  // jsdom draws nothing, so a name is measured as half an em a letter
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("at rest", () => {
  it("shows every area, and every decision or that it is folded", () => {
    shown();
    for (const a of whole!.areas) expect(word(a.id).textContent).toContain(a.name.split(" ")[0]);
    const all = [...whole!.points, ...whole!.ideas];
    const there = all.filter((p) => word(p.id)).length;
    const folded = [...document.querySelectorAll(".lm-map-word--more .lm-map-word__words")].reduce((n, e) => n + Number(/(\d+)/.exec(e.textContent!)![1]), 0);
    expect(there + folded).toBe(all.length);
    expect(middle().textContent).toContain(COUNT.points(whole!.points.length));
  });

  it("begins with nothing but the sentence", () => {
    shown(empty!);
    expect(screen.getByRole("heading").textContent).toBe(empty!.sentence);
  });
});

describe("one thing", () => {
  it("is read in the middle, and stands where it stood", () => {
    shown();
    const p = whole!.points.find((x) => x.id === heaviest)!;
    fireEvent.click(word(p.id));
    expect(middle().textContent).toContain(p.name);
    expect(middle().textContent).toContain(p.text);
    expect(word(p.id).getAttribute("aria-current")).toBe("true");
  });

  it("much rests on goes only after what falls with it was shown", async () => {
    const { onChange } = shown();
    fireEvent.click(word(heaviest));
    fireEvent.click(screen.getByText(DO.out));
    expect(middle().textContent).toContain(SAY.drop);
    expect(document.querySelectorAll(".lm-map-word[data-on]").length).toBeGreaterThan(3);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(DO.stay));
    expect(middle().textContent).not.toContain(SAY.drop);
    fireEvent.click(screen.getByText(DO.out));
    fireEvent.click(screen.getByText(DO.yes));
    await settle();
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ do: "point_out", id: heaviest })]);
  });
});

describe("an answer that is pointed at", () => {
  const does = (changes: LabChange[]) => {
    render(<Held lab={whole!} onChange={vi.fn(async () => null)} over={{ would: wouldOf(whole!, reachOf(whole!), changes) }} />);
    return middle().textContent;
  };

  it("says so when nothing follows from it", () => {
    expect(does([])).toContain(SAY.same);
  });

  it("says what it ties when it only ties", () => {
    const [a, b] = whole!.points;
    const said = does([{ do: "link", point: a!.id, on: b!.id, why: "" }]);
    expect(said).toContain(SAY.ties(1));
    expect(said).not.toContain(SAY.same);
  });

  it("claims nothing about a change the map has no sign for", () => {
    expect(does([{ do: "hold", id: whole!.points[0]!.id } as LabChange])).not.toContain(SAY.same);
  });
});

describe("what comes by itself", () => {
  it("is said in the ring until the person takes a step, and what they do themselves is not", () => {
    const lab = whole!;
    const [first, ...others] = lab.points;
    const before = { ...lab, points: others, links: lab.links.filter((l) => l.point !== first!.id && l.on !== first!.id) } as Lab;
    const props = (l: Lab) => <Held lab={l} onChange={vi.fn(async () => null)} over={{}} />;
    const { rerender } = render(props(before));
    expect(middle().textContent).not.toContain("came in");
    rerender(props({ ...lab, rev: before.rev + 1 }));
    expect(middle().textContent).toContain(SAY.cameIn(1, 0));
    rerender(props({ ...lab, rev: before.rev + 2, last: { ...lab.last!, id: "another" } }));
    expect(middle().textContent).not.toContain("came in");
  });
});

describe("a press", () => {
  const twigs = () => [...document.querySelectorAll<HTMLElement>("button.lm-map-word--twig")];
  it("is not taken by what has come under a pointer that rests, and is once the pointer has moved", () => {
    shown();
    const [a, b] = twigs().map((e) => e.dataset.rove!);
    // jsdom has no place in its pointer events
    const moves = (id: string, x: number) => fireEvent(word(id), new MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: 5 }));
    const reads = (id: string) => word(id).getAttribute("aria-current") === "true";
    moves(a!, 5);
    fireEvent.click(word(a!), { detail: 1 });
    expect(reads(a!)).toBe(true);
    fireEvent.click(word(b!), { detail: 1 });
    expect(reads(a!)).toBe(true);
    moves(b!, 40);
    fireEvent.click(word(b!), { detail: 1 });
    expect(reads(b!)).toBe(true);
  });

  it("and nothing that has come under a resting pointer lights anything, until the pointer moves", () => {
    shown();
    const chip = document.querySelector<HTMLElement>(".lm-map-chip[data-kind]")!;
    const at = (el: Element, type: string, x: number) => fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: x, clientY: 5 }));
    const lit = () => document.querySelectorAll(".lm-map-word[data-on]").length;
    at(middle(), "pointermove", 5);
    at(chip, "pointerover", 5);
    expect(lit()).toBe(0);
    at(chip, "pointermove", 6);
    expect(lit()).toBeGreaterThan(0);
  });

  it("nor what comes under one that rests there since before the map was opened", () => {
    shown();
    const lit = () => document.querySelectorAll(".lm-map-word[data-on]").length;
    const at = (el: Element, type: string, x: number) => fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: x, clientY: 5 }));
    at(word(heaviest), "pointerover", 5);
    expect(lit()).toBe(0);
    at(word(heaviest), "pointermove", 6);
    expect(lit()).toBeGreaterThan(0);
  });

  it("leaves the hints for the keys until it is over: a button they stand above does not move from under it", async () => {
    shown();
    const map = document.querySelector(".lm-map")!;
    fireEvent.keyDown(word(heaviest), { key: "Enter" });
    await act(async () => {});
    expect(map.hasAttribute("data-keys")).toBe(true);
    fireEvent(map, new MouseEvent("pointerdown", { bubbles: true, clientX: 5, clientY: 5 }));
    expect(map.hasAttribute("data-keys")).toBe(true);
    fireEvent(map, new MouseEvent("pointerup", { bubbles: true, clientX: 5, clientY: 5 }));
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(map.hasAttribute("data-keys")).toBe(false);
  });

  it("of Enter on a name opens its card and settles nothing", async () => {
    const { onChange } = shown();
    const p = word(heaviest);
    p.focus();
    fireEvent.keyDown(p, { key: "Enter" });
    await settle();
    expect(document.activeElement?.textContent).toContain(DO.read);
    expect(pen()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("what is being written", () => {
  const SAID = [
    "A child under six is never put on a list, and whoever rings for one is asked to come at once with both parents if that can be done",
    "The same nurse calls back whoever could not come that day, before the desk closes and without being asked for it by anybody",
    "Nobody pays twice for the same thing, whichever house they come to and whoever of us happens to stand at the desk",
  ];
  /** The smallest window, with her question open: every branch it may bring has its place kept. */
  const small = { room: { width: 840, height: 485 }, ask: clinic.asks[0]! };
  const types = (all: string) => {
    let typed = "";
    for (const next of all.split(/(?<= )/)) {
      typed += next;
      expect(pen(), `the field is gone at "${typed}"`).not.toBeNull();
      fireEvent.change(pen()!, { target: { value: typed } });
    }
    expect(pen()?.value).toBe(all);
  };

  it.each(["a_booking", ""])("stays in its field to the last letter, and every sentence is put down: %s", async (area) => {
    const { now } = lives(clinic, small);
    const at = area ? word(area) : middle().querySelector("button")!;
    act(() => at.focus());
    fireEvent.keyDown(at, { key: "f" });
    for (const all of SAID) {
      types(all);
      fireEvent.keyDown(pen()!, { key: "Enter" });
      await settle();
    }
    const home = area || now().areas.find((a) => a.name === SAY.loose)!.id;
    expect(now().points.filter((p) => p.area === home).map((p) => p.text)).toEqual(expect.arrayContaining(SAID));
    fireEvent.keyDown(pen()!, { key: "Escape" });
    expect(pen()).toBeNull();
    expect(middle().textContent).not.toContain(PEN.keys[2]);
  });

  it("has its place inside an area too, before the first letter", async () => {
    const { now } = lives(clinic, small);
    const area = clinic.areas.find((a) => a.id === "a_booking")!;
    act(() => word(area.id).focus());
    fireEvent.click(word(area.id));
    fireEvent.click([...middle().querySelectorAll("button")].find((b) => b.textContent === DO.add || b.textContent === DO.addShort)!);
    expect(pen()?.closest(".lm-map-word")).not.toBeNull();
    for (const all of SAID) {
      types(all);
      expect(pen()!.closest(".lm-map-word")).not.toBeNull();
      fireEvent.keyDown(pen()!, { key: "Enter" });
      await settle();
    }
    expect(now().points.filter((p) => p.area === area.id).map((p) => p.text)).toEqual(expect.arrayContaining(SAID));
  });

  it("goes on in the middle where its branch has no room for three of its lines, and stays there to its end", async () => {
    const school = (designs as unknown as Record<string, Lab>).school!;
    const lab = { ...school, points: school.points.map((p) => ({ ...p, text: p.name })), out: [], doing: [] } as unknown as Lab;
    const count = (id: string) => lab.points.filter((p) => p.area === id).length;
    const fullest = [...lab.areas].sort((a, b) => count(b.id) - count(a.id))[0]!;
    const { now } = lives(lab, { room: { width: 640, height: 400 }, ask: lab.asks[0]! });
    fireEvent.click(word(fullest.id));
    fireEvent.click([...middle().querySelectorAll("button")].find((b) => b.textContent === DO.add || b.textContent === DO.addShort)!);
    let went = 0;
    for (const all of SAID) {
      let [typed, inRing] = ["", false];
      for (const next of all.split(/(?<= )/)) {
        typed += next;
        fireEvent.change(pen()!, { target: { value: typed } });
        const here = middle().contains(pen());
        expect(here || !inRing, `it went back to its branch at "${typed}"`).toBe(true);
        if (here && !inRing) went += 1;
        inRing = here;
        expect(document.activeElement).toBe(pen());
      }
      expect(pen()!.value).toBe(all);
      fireEvent.keyDown(pen()!, { key: "Enter" });
      await settle();
    }
    expect(went).toBeGreaterThan(0);
    expect(now().points.filter((p) => p.area === fullest.id).map((p) => p.text)).toEqual(expect.arrayContaining(SAID));
  });

  it("goes on in the middle when its place is folded, with its words and where the caret was", () => {
    shown();
    const p = whole!.points.find((x) => x.id === heaviest)!;
    fireEvent.keyDown(word(p.id), { key: "F2" });
    fireEvent.change(pen()!, { target: { value: "Quite another name" } });
    act(() => pen()!.setSelectionRange(5, 5));
    fireEvent.select(pen()!);
    fireEvent.click(screen.getByLabelText(LOOK.fold(whole!.areas.find((a) => a.id === p.area)!.name)));
    expect(word(p.id)).toBeNull();
    expect(middle().contains(pen())).toBe(true);
    expect(pen()!.value).toBe("Quite another name");
    expect(pen()!.selectionStart).toBe(5);
    expect(document.activeElement).toBe(pen());
  });

  it.each(["Escape", "Enter", "a press on the middle", "a press on the map"])("is put down by %s though its field is gone", async (how) => {
    const { now } = lives(whole!);
    fireEvent.keyDown(middle().querySelector("button")!, { key: "f" });
    fireEvent.change(pen()!, { target: { value: "The ladder never leaves our street" } });
    // whatever took it: the words are kept outside of it
    act(() => pen()!.remove());
    const on = how === "a press on the middle" ? middle() : map();
    if (how === "Escape" || how === "Enter") fireEvent.keyDown(map(), { key: how });
    else {
      fireEvent.pointerDown(on);
      fireEvent.click(on);
    }
    await settle();
    expect(now().points.map((p) => p.name)).toContain("The ladder never leaves our street");
    if (how !== "Enter") expect(middle().textContent).not.toContain(PEN.keys[2]);
  });

  it("begins with F and is not begun by its letter, wherever the keys stand", async () => {
    lives(whole!);
    const first = () => middle().querySelector("button")!;
    for (const at of [first, () => word(heaviest), () => document.body]) {
      act(() => at().focus());
      fireEvent.keyDown(at(), { key: "f" });
      expect(pen()?.value).toBe("");
      fireEvent.keyDown(pen()!, { key: "Escape" });
      await settle();
    }
    // beside a field that is not of the map it is a letter
    const other = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(other, { key: "f" });
    expect(pen()).toBeNull();
    other.remove();
    // and any other letter begins a thought as it did
    fireEvent.keyDown(first(), { key: "F", shiftKey: true });
    expect(pen()?.value).toBe("F");
  });

  it("keeps two sentences apart that begin alike", async () => {
    const { now } = lives(whole!);
    const [a, b] = ["at noon in every house we have", "at eight in every house we have"].map((x) => `Whoever comes without having rung before is asked to come again ${x}`);
    fireEvent.keyDown(middle().querySelector("button")!, { key: "f" });
    for (const all of [a!, b!]) {
      fireEvent.change(pen()!, { target: { value: all } });
      fireEvent.keyDown(pen()!, { key: "Enter" });
      await settle();
    }
    const both = now().points.filter((p) => [a, b].includes(p.text));
    expect(both).toHaveLength(2);
    expect(new Set(both.map((p) => p.name)).size).toBe(2);
  });

  it("finds a place when its area goes meanwhile", async () => {
    const { now, change } = lives(whole!);
    await change([{ do: "area_add", id: "a_new", name: "Short lived", about: "Short lived" }]);
    const area = now().areas.find((a) => a.name === "Short lived")!.id;
    fireEvent.keyDown(word(area), { key: "f" });
    fireEvent.change(pen()!, { target: { value: "Still worth saying" } });
    const { undo } = { undo: () => fireEvent.keyDown(map(), { key: "z", ctrlKey: true }) };
    undo();
    await settle();
    expect(now().areas.some((a) => a.id === area)).toBe(false);
    expect(pen()!.value).toBe("Still worth saying");
    fireEvent.keyDown(pen()!, { key: "Enter" });
    await settle();
    const p = now().points.find((x) => x.name === "Still worth saying")!;
    expect(now().areas.find((a) => a.id === p.area)!.name).toBe(SAY.loose);
  });
});

describe("the card of a step", () => {
  /** Taken out by the keys: once to be asked, once more to say so. */
  const goes = async () => {
    act(() => word(heaviest).focus());
    fireEvent.keyDown(word(heaviest), { key: "Delete" });
    expect(middle().textContent).toContain(SAY.drop);
    fireEvent.keyDown(word(heaviest), { key: "Delete" });
    await settle();
    expect(screen.getByText(DO.undo)).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(DO.look);
  };

  it("takes back that step, and nothing that is older", async () => {
    const { now, change } = lives(whole!);
    await change([{ do: "point_add", id: "p_older", area: whole!.areas[0]!.id, name: "An older thought", text: "An older thought" }]);
    await goes();
    fireEvent.click(screen.getByText(DO.undo));
    await settle();
    expect(now().points.some((p) => p.id === heaviest)).toBe(true);
    expect(now().points.some((p) => p.name === "An older thought")).toBe(true);
  });

  it("is over when it is taken back by its key, and the keys stand on what is there again", async () => {
    const { now } = lives(whole!);
    await goes();
    fireEvent.keyDown(document.activeElement!, { key: "z", ctrlKey: true });
    await settle();
    expect(now().points.some((p) => p.id === heaviest)).toBe(true);
    expect(document.querySelector(".lm-map-plate")).toBeNull();
    expect(document.activeElement).toBe(word(heaviest));
    expect(lit()).toBe(0);
  });

  it("is over when it is taken back from beside the map, and takes no keys from there", async () => {
    const { undo } = lives(whole!);
    await goes();
    const panel = document.body.appendChild(document.createElement("button"));
    act(() => panel.focus());
    await undo();
    await settle();
    expect(document.querySelector(".lm-map-plate")).toBeNull();
    expect(document.activeElement).toBe(panel);
    panel.remove();
  });

  it("is over when something is done after it", async () => {
    const { change } = lives(whole!);
    await goes();
    await change([{ do: "point_add", id: "p_later", area: whole!.areas[0]!.id, name: "Said later", text: "Said later" }]);
    await settle();
    expect(screen.queryByText(DO.undo)).toBeNull();
    expect(screen.queryByText(DO.look)).toBeNull();
  });

  it("ends the look at what rested on it, too", async () => {
    const { undo } = lives(whole!);
    await goes();
    fireEvent.click(screen.getByText(DO.look));
    await settle();
    expect(screen.getByText(DO.later)).toBeTruthy();
    await undo();
    await settle();
    expect(screen.queryByText(DO.later)).toBeNull();
    expect(document.querySelector(".lm-map-plate")).toBeNull();
  });
});

describe("the keys", () => {
  it("ask what falls and keep asking, however soon after a name was come to", async () => {
    shown();
    act(() => word(heaviest).focus());
    fireEvent.keyDown(word(heaviest), { key: "Delete" });
    await act(async () => void (await new Promise((r) => setTimeout(r, 200))));
    expect(middle().textContent).toContain(SAY.drop);
  });
});

describe("Escape", () => {
  it("leaves the keys where they are and the whole map in its ordinary light, until they go on", async () => {
    shown();
    act(() => word(heaviest).focus());
    await act(async () => void (await new Promise((r) => setTimeout(r, 200))));
    expect(document.querySelector(".lm-map-plate")).not.toBeNull();
    expect(lit()).toBeGreaterThan(0);
    fireEvent.keyDown(word(heaviest), { key: "Escape" });
    await act(async () => void (await new Promise((r) => setTimeout(r, 200))));
    expect(document.querySelector(".lm-map-plate")).toBeNull();
    expect(document.activeElement).toBe(word(heaviest));
    expect(lit()).toBe(0);
    expect(map().hasAttribute("data-lit")).toBe(false);
    act(() => word(whole!.areas[0]!.id).focus());
    expect(map().hasAttribute("data-lit")).toBe(true);
  });
});

describe("by hand", () => {
  it("takes a thought without a place, and brings the area for those with the first", async () => {
    const { onChange } = shown();
    fireEvent.keyDown(middle().querySelector("button")!, { key: "L" });
    expect(pen()!.value).toBe("L");
    fireEvent.change(pen()!, { target: { value: "Lunch is at noon" } });
    fireEvent.keyDown(pen()!, { key: "Enter" });
    await settle();
    expect(onChange.mock.calls[0]![0]).toMatchObject([{ do: "area_add", name: SAY.loose }, { do: "point_add", name: "Lunch is at noon" }]);
    // and goes on with the next
    expect(pen()!.value).toBe("");
  });

  it("gives back the words the daemon did not take", async () => {
    const { onChange } = shown(whole!, { onChange: vi.fn(async () => null) });
    const p = whole!.points[0]!;
    fireEvent.keyDown(word(p.id) ?? word(heaviest), { key: "F2" });
    fireEvent.change(pen()!, { target: { value: "Quite another name" } });
    fireEvent.keyDown(pen()!, { key: "Enter" });
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(pen()!.value).toBe("Quite another name");
  });

  it("says when a name is there already, and keeps what was typed", () => {
    const { onChange } = shown();
    fireEvent.keyDown(word(heaviest), { key: "F2" });
    const other = whole!.points.find((p) => p.id !== heaviest)!;
    fireEvent.change(pen()!, { target: { value: other.name } });
    fireEvent.keyDown(pen()!, { key: "Enter" });
    expect(screen.getByRole("alert").textContent).toContain(other.name);
    expect(pen()!.value).toBe(other.name);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("puts down what was written when the person clicks elsewhere", async () => {
    const { onChange } = shown();
    fireEvent.keyDown(word(heaviest), { key: "x" });
    fireEvent.change(pen()!, { target: { value: "Written, then left" } });
    fireEvent.blur(pen()!);
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(pen()).toBeNull();
  });

  it("takes back the last step with one key, and folds with another", () => {
    const onUndo = vi.fn();
    shown(whole!, { onUndo });
    fireEvent.keyDown(word(heaviest), { key: "z", ctrlKey: true });
    expect(onUndo).toHaveBeenCalledTimes(1);
    const area = whole!.points.find((p) => p.id === heaviest)!.area;
    fireEvent.keyDown(word(area), { key: " " });
    expect(word(heaviest)).toBeNull();
    fireEvent.keyDown(word(area), { key: " " });
    expect(word(heaviest)).not.toBeNull();
  });

  it("steps into an area and out again", () => {
    shown();
    const area = whole!.areas[0]!;
    fireEvent.click(word(area.id));
    expect(document.querySelector(".lm-map")!.getAttribute("data-in")).toBe(area.id);
    expect(screen.getByRole("heading").textContent).toBe(area.name);
    fireEvent.click(screen.getByLabelText(DO.back));
    expect(document.querySelector(".lm-map")!.getAttribute("data-in")).toBeNull();
  });
});
