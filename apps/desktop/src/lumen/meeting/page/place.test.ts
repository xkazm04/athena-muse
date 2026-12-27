// The page as the conversation sees it: where its cards are, and the two ways out of the meeting.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { useMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { resetNeeds, takeFirst } from "../../needs/store";
import { useWalk } from "../../setup/walk";
import { dirFor } from "./part";
import { atHome, createPage, dress } from "./place";

vi.mock("../../../lib/api");
const written: string[] = [];
vi.mock("../../shell/state", () => ({ writeAsk: (words: string) => void written.push(words) }));

function page(html: string) {
  const root = document.body.appendChild(document.createElement("main"));
  root.innerHTML = html;
  const input = root.querySelector("input");
  return { root, input, page: createPage(root, () => input) };
}
beforeEach(() => {
  written.length = 0;
  window.location.hash = "#meet";
  // jsdom has none
  vi.stubGlobal("CSS", { escape: (s: string) => s });
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLocale("en");
});

describe("the page", () => {
  it("puts on a light, for its colours and for its parts", () => {
    const { root } = page("");
    dress(root, "day");
    expect([root.dataset.light, root.dataset.palette]).toEqual(["day", "pearl"]);
  });

  it("knows where a card hangs, and that one without a place hangs nowhere", () => {
    const made = page(`<button data-card="glass"></button><button data-card="sky"></button>`);
    const [glass, sky] = [...made.root.querySelectorAll("button")];
    vi.spyOn(glass!, "getBoundingClientRect").mockReturnValue({ left: 10, top: 20, right: 110, bottom: 220, width: 100 } as DOMRect);
    expect(made.page.box("glass")).toEqual({ left: 10, top: 20, right: 110, bottom: 220 });
    expect(sky).toBeTruthy();
    expect([made.page.box("sky"), made.page.box("nobody")]).toEqual([null, null]);
  });

  it("goes along the cards that hang there, round and round, and not along the buttons in them", () => {
    const { page: p } = page(`
      <div class="lm-mt-deck" data-hang="gone"><button data-card="old"></button></div>
      <div class="lm-mt-deck" data-hang="down"><button data-card="a"></button><button data-card="b"></button><button>why</button></div>`);
    const at = () => (document.activeElement as HTMLElement).dataset.card;
    p.step(-1);
    expect(at()).toBe("b");
    p.step(1);
    expect(at()).toBe("a");
    p.step(1);
    expect(at()).toBe("b");
  });

  it("gives the field at the foot into her hands", () => {
    const { page: p, input } = page(`<input />`);
    p.field.set("Alex");
    p.field.focus();
    expect([p.field.text(), document.activeElement]).toEqual(["Alex", input]);
    p.field.blur();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("the page of the wish", () => {
  const need = (id: string) => ({ id, name: "", counts: { episodes: 0, facts: 0 } }) as never;
  beforeEach(() => {
    resetNeeds();
    vi.mocked(api.startNeed).mockReset().mockResolvedValue({ need: need("spc_new") } as never);
    vi.mocked(api.needs).mockReset().mockResolvedValue({ needs: [need("spc_old")] } as never);
  });

  it("is made with what was said, and asks it when it opens", async () => {
    const { page: p } = page("");
    const id = await p.begin("I want to sell my car. You asked: which one?", "I want to sell my car.");
    expect(api.startNeed).toHaveBeenCalledWith({ text: "I want to sell my car. You asked: which one?", title: "I want to sell my car." });
    expect(useMain.getState().route.view).not.toBe("lumen");
    p.open({ id, words: "I want to sell my car. You asked: which one?" });
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: "spc_new" });
    expect(takeFirst("spc_new")).toBe("I want to sell my car. You asked: which one?");
  });

  it("is not asked a second time when she is on it already, and anything new they said is asked there", () => {
    const { page: p } = page("");
    p.open({ id: "spc_new", words: "My car.", begun: true });
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: "spc_new" });
    expect(takeFirst("spc_new")).toBeNull();
    p.open({ id: "spc_new", words: "The clutch is new." });
    expect(takeFirst("spc_new")).toBe("The clutch is new.");
  });

  it("is the one that was made before, when it is still there", async () => {
    const { page: p } = page("");
    expect(await p.begin("My car.", "My car.", "spc_old")).toBe("spc_old");
    expect(api.startNeed).not.toHaveBeenCalled();
    expect(await p.begin("My car.", "My car.", "spc_gone")).toBe("spc_new");
    vi.mocked(api.needs).mockRejectedValue(new Error("offline"));
    expect(await p.begin("My car.", "My car.", "spc_old")).toBe("spc_new");
  });
});

describe("the way home", () => {
  it("puts what was said into the field there, once it is there", async () => {
    vi.useFakeTimers();
    const { page: p } = page("");
    p.leave("I want to sell my car.");
    expect(useMain.getState().route.view).toBe("home");
    await vi.advanceTimersByTimeAsync(300);
    expect(written).toEqual([]);
    document.body.insertAdjacentHTML("beforeend", "<div data-lm-dock><input></div>");
    await vi.advanceTimersByTimeAsync(100);
    expect(written).toEqual(["I want to sell my car."]);
  });

  it("leads to the plain pages of the setup, too, and nobody whom she has met is greeted there again", () => {
    const { page: p } = page("");
    p.plain(false);
    expect(useMain.getState().route).toEqual({ view: "setup", step: "engine" });
    expect(useWalk.getState().walk.seen).toBe(false);
    p.plain(true);
    expect(useWalk.getState().walk.seen).toBe(true);
  });

  it("carries nothing when there is nothing to carry, and does not wait for ever", async () => {
    vi.useFakeTimers();
    const { page: p } = page("");
    p.leave("");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(vi.getTimerCount()).toBe(0);
    p.leave("I want to sell my car.");
    await vi.advanceTimersByTimeAsync(10_000);
    expect([written, vi.getTimerCount()]).toEqual([[], 0]);
  });
});

it("a name gets its marks where Czech or Slovak is spoken, and nowhere else", () => {
  expect(atHome(["en-GB", "cs-CZ"], "Europe/London")).toBe(true);
  expect(atHome(["sk"], "UTC")).toBe(true);
  expect(atHome(["en-US"], "Europe/Prague")).toBe(true);
  expect(atHome(["en-US", "de"], "Europe/Berlin")).toBe(false);
});

it("words turn around only where the page reads the other way and they are not in its script", () => {
  expect([dirFor("Tom"), dirFor("توم"), dirFor("")]).toEqual(["auto", "auto", "auto"]);
  setLocale("ar");
  expect([dirFor("Tom"), dirFor("Tom توم"), dirFor("توم")]).toEqual(["auto", undefined, undefined]);
});
