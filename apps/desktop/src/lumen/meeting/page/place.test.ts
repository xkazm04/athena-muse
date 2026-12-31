// The page as the conversation sees it: where its cards are, and the two ways out of the meeting.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { useWalk } from "../../setup/walk";
import { dirFor } from "./part";
import { atHome, createPage, dress } from "./place";

vi.mock("../../../lib/api");

function page(html: string) {
  const root = document.body.appendChild(document.createElement("main"));
  root.innerHTML = html;
  const input = root.querySelector("input");
  return { root, input, page: createPage(root, () => input) };
}
beforeEach(() => {
  window.location.hash = "#meet";
  // jsdom has none
  vi.stubGlobal("CSS", { escape: (s: string) => s });
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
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

describe("the way home", () => {
  it("is the app's own Home", () => {
    const { page: p } = page("");
    p.leave();
    expect(useMain.getState().route.view).toBe("home");
  });

  it("leads to the plain pages of the setup, too, and nobody whom she has met is greeted there again", () => {
    const { page: p } = page("");
    p.plain(false);
    expect(useMain.getState().route).toEqual({ view: "setup", step: "engine" });
    expect(useWalk.getState().walk.seen).toBe(false);
    p.plain(true);
    expect(useWalk.getState().walk.seen).toBe(true);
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
