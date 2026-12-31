// The commands of the question box and the panel for a key (ADR 0223): all of it by keyboard, and no key in anything
// the window keeps, says or sends to Athena.
import { act, cleanup, createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { KeyList, KeyRow, KeyTried } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { aProject } from "../../../testing/made";
import { deferred } from "../../../testing/hands";
import { openShell } from "../../../testing/shell";
import { setLocale } from "../../locale/t";
import { keepUnsent, setDraft, useDrafts } from "../drafts";
import { writeAsk } from "../state";
import { heldRuns, runs } from "../testing/runs";
import { resetTurn, runTurn } from "../turn";
import { useKeys } from "./store";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const MARK = "zq7Marker7qz";
const KEY = `sk-ant-sample-${MARK}-01`;

const row = (over: Partial<KeyRow> = {}): KeyRow => ({ provider: "anthropic", kind: "model", source: "absent", variable: "ANTHROPIC_API_KEY", ...over });
const list = (over: Partial<KeyList> = {}, ...rows: KeyRow[]): KeyList => ({ keys: rows, sealed: true, local_only: false, ...over });
const tried = (over: Partial<KeyTried> = {}): KeyTried => ({ provider: "anthropic", kind: "model", check: "works", kept: true, ...over });

const box = () => document.querySelector<HTMLInputElement>("[data-lm-ask] input")!;
const field = () => document.querySelector<HTMLInputElement>('.lm-keys input[type="password"]');
const panel = () => screen.queryByRole("dialog");
const title = () => document.querySelector("#lm-ky-title")?.textContent;
const type = (text: string, into: HTMLInputElement = box()) => act(async () => void fireEvent.change(into, { target: { value: text } }));
const key = (name: string, over: object = {}) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...over }));
/** Enter in a field sends its form, which this DOM does not do by itself. */
const send = (from: HTMLInputElement) => act(async () => void fireEvent.submit(from.closest("form")!));
async function command(text: string) {
  await type(text);
  await send(box());
}
async function giveKey(k = KEY) {
  await type(k, field()!);
  await send(field()!);
}

/** Everything the window holds or shows, as one text; the masked field's own value is in none of it. */
function everything(): string {
  const stores = [useDrafts.getState(), useKeys.getState(), useMain.getState()].map((s) => JSON.stringify(s));
  const attributes = [...document.querySelectorAll("*")].flatMap((el) => [...el.attributes].map((a) => a.value));
  return [...stores, document.body.textContent, ...attributes, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), window.location.href, document.title].join("\n");
}

beforeEach(async () => {
  heldRuns();
  vi.mocked(api.keys).mockResolvedValue(list({}, row(), row({ provider: "openai", variable: "OPENAI_API_KEY" })));
  vi.mocked(api.closeKeys).mockResolvedValue({ ok: true });
  await openShell("#p/spc_a/use", { spaces: [aProject({ id: "spc_a", name: "Music", brief: "", kinds: [] })], active: "spc_a" });
  act(() => box().focus());
});

afterEach(() => {
  cleanup();
  resetTurn();
  vi.useRealTimers();
  vi.resetAllMocks();
  setLocale("en");
});

describe("the commands", () => {
  const lit = () => document.querySelector('[role="option"][aria-selected="true"] code')?.textContent;

  it("are offered from the first slash, and gone through by keyboard", async () => {
    await type("/");
    expect(screen.getAllByRole("option").map((o) => o.querySelector("code")!.textContent)).toEqual(["/key-add", "/key-view", "/key-remove"]);
    expect(box().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[0]!.id);
    await key("ArrowDown");
    expect(lit()).toBe("/key-view");
    await key("ArrowUp");
    await key("ArrowUp");
    expect(lit()).toBe("/key-remove");
    await key("Tab");
    expect(box().value).toBe("/key-remove ");
    expect(screen.queryByRole("listbox")).toBeNull();
    await type("/key-v");
    await key("Enter");
    expect(box().value).toBe("");
    expect(title()).toBe("There is no key yet.");
  });

  it("go away with Escape, which leaves what is typed", async () => {
    await type("/key");
    await key("Escape");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box().value).toBe("/key");
    expect(document.activeElement).toBe(box());
    await type("");
    await type("/");
    expect(screen.queryByRole("listbox")).toBeTruthy();
  });

  it("never go to her, and any other word after a slash does", async () => {
    await command("/key-add OpenAI");
    expect(title()).toBe("Your OpenAI key");
    await key("Escape");
    await command("/key-add anthropic admin");
    expect(title()).toBe("Your Anthropic admin key");
    await key("Escape");
    await command("/key-add muse admin"); // Meta has none for spending
    expect(title()).toBe("Your Meta key");
    await key("Escape");
    expect(runs).toHaveLength(0);
    await command("/key-ring, what is that?");
    await command("/summary of the week");
    expect(runs.map((r) => (r.body as { text: string }).text)).toEqual(["/key-ring, what is that?", "/summary of the week"]);
  });
});

describe("a key", () => {
  it("goes from its field to the daemon, and stands nowhere else", async () => {
    const answer = deferred<KeyTried>();
    vi.mocked(api.tryKey).mockReturnValue(answer.promise);
    await command("/key-add claude");
    expect(document.activeElement).toBe(field());
    expect(field()!.getAttribute("autocomplete")).toBe("off");
    expect(panel()!.textContent).toContain("api.anthropic.com");
    const held = field()!;
    await giveKey();
    expect(api.tryKey).toHaveBeenCalledWith({ provider: "anthropic", kind: "model" }, KEY);
    expect(held.value).toBe("");
    expect(everything()).not.toContain(MARK);
    vi.mocked(api.keys).mockResolvedValue(list({}, row({ source: "sealed" })));
    await act(async () => answer.resolve(tried()));
    expect(title()).toBe("It works.");
    expect(document.activeElement?.textContent).toBe("Done");
    expect(everything()).not.toContain(MARK);
    act(() => (document.activeElement as HTMLElement).click());
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(box());
  });

  it("that was refused is not kept, and another can be tried", async () => {
    vi.mocked(api.tryKey).mockResolvedValue(tried({ check: "refused", kept: false }));
    await command("/key-add claude");
    await giveKey();
    expect(title()).toBe("Anthropic refused it.");
    expect(screen.queryByRole("button", { name: "Keep it anyway" })).toBeNull();
    act(() => (document.activeElement as HTMLElement).click());
    expect(title()).toBe("Your Anthropic key");
    expect(field()!.value).toBe("");
  });

  it("that nobody could check may be kept all the same, by what the daemon holds", async () => {
    vi.mocked(api.tryKey).mockResolvedValue(tried({ check: "unchecked", kept: false, why: "no_answer", held: "tok" }));
    vi.mocked(api.keepKey).mockResolvedValue(tried({ check: "unchecked" }));
    await command("/key-add claude");
    await giveKey();
    expect(panel()!.textContent).toContain("No answer came from Anthropic.");
    await act(async () => screen.getByRole("button", { name: "Keep it anyway" }).click());
    expect(api.keepKey).toHaveBeenCalledWith("tok");
    expect(title()).toBe("Kept, not checked.");
  });

  it("the daemon turns away brings the field back empty, with why", async () => {
    vi.mocked(api.tryKey).mockRejectedValue(new DaemonError(400, "bad_request", "That is a key of OpenAI, so it was sent nowhere."));
    await command("/key-add claude");
    await giveKey();
    expect(screen.getByRole("alert").textContent).toBe("That is a key of OpenAI, so it was sent nowhere.");
    expect(document.activeElement).toBe(field());
    expect(field()!.value).toBe("");
  });

  it("whose answer comes after the panel closed opens nothing", async () => {
    const answer = deferred<KeyTried>();
    vi.mocked(api.tryKey).mockReturnValue(answer.promise);
    await command("/key-add claude");
    await giveKey();
    await key("Escape");
    expect(api.closeKeys).toHaveBeenCalled();
    await act(async () => answer.resolve(tried({ kept: false })));
    expect(panel()).toBeNull();
  });

  it("is not asked for where the environment holds one", async () => {
    vi.mocked(api.keys).mockResolvedValue(list({}, row({ source: "env" })));
    await command("/key-add claude");
    expect(field()).toBeNull();
    expect(panel()!.textContent).toContain("ANTHROPIC_API_KEY");
  });

  it("of Leonardo is one to draw with, and may draw for her from then on", async () => {
    await command("/key-add leonardo admin"); // it has the one kind
    expect(title()).toBe("Your Leonardo key");
    expect(panel()!.textContent).toContain("cloud.leonardo.ai");
    vi.mocked(api.tryKey).mockResolvedValue(tried({ provider: "leonardo", kind: "drawing" }));
    vi.mocked(api.setUsageSetting).mockResolvedValue([]);
    await giveKey(`0b6f-${MARK}`);
    expect(vi.mocked(api.tryKey).mock.calls[0]![0]).toEqual({ provider: "leonardo", kind: "drawing" });
    fireEvent.click(screen.getByText("Let Leonardo draw for her"));
    expect(api.setUsageSetting).toHaveBeenCalledWith("pictures_generator", "leonardo");
    expect(panel()).toBeNull();
  });

  it("is asked nobody about while local only is on, and that is said", async () => {
    vi.mocked(api.keys).mockResolvedValue(list({ local_only: true }, row()));
    await command("/key-add claude");
    expect(panel()!.textContent).toContain("Local only is on, so nobody is asked about it.");
    expect(panel()!.textContent).not.toContain("api.anthropic.com");
  });
});

describe("a key in the question box", () => {
  it("is caught as it is pasted, and stands in its own field", async () => {
    await type("Please use this: ");
    const paste = createEvent.paste(box(), { clipboardData: { getData: () => KEY } });
    await act(async () => void fireEvent(box(), paste));
    expect(paste.defaultPrevented).toBe(true);
    expect(box().value).toBe("");
    expect(field()!.value).toBe(KEY);
    expect(panel()!.textContent).toContain("That was a key, so it was not sent to Athena.");
    expect(everything()).not.toContain(MARK);
    await send(field()!);
    expect(api.tryKey).toHaveBeenCalledWith({ provider: "anthropic", kind: "model" }, KEY);
    expect(runs).toHaveLength(0);
  });

  it.each([
    ["typed or dropped", () => type(`key ${KEY}`)],
    ["written there by a stage or a voice", () => act(async () => writeAsk(KEY))],
    ["after a command", () => type(`/key-add ${KEY}`)],
    ["put back unsent", () => act(async () => keepUnsent("spc_a", `use ${KEY}`))],
    ["put into any draft", () => act(async () => setDraft("spc_b", KEY))],
    ["on its way to her", () => act(async () => void runTurn(`use ${KEY}`, "spc_a"))],
  ])("%s is caught too", async (_how, come) => {
    await come();
    expect(field()!.value).toBe(KEY);
    expect(box().value).toBe("");
    expect(everything()).not.toContain(MARK);
    expect(runs).toHaveLength(0);
  });

  it("is forgotten when the panel closes", async () => {
    await type(KEY);
    await key("Escape");
    await command("/key-add claude");
    expect(field()!.value).toBe("");
  });
});

describe("the panel", () => {
  it("keeps Tab inside, and Escape gives the keyboard back", async () => {
    await command("/key-add claude");
    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    await key("Tab");
    expect(document.activeElement).toBe(field());
    await key("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(close);
    await key("Escape");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(box());
  });

  it("does not stand open behind a window that is hidden for long", async () => {
    await command("/key-add claude");
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    act(() => void vi.advanceTimersByTime(59_000));
    expect(panel()).toBeTruthy();
    act(() => void vi.advanceTimersByTime(2_000));
    expect(panel()).toBeNull();
    hidden.mockRestore();
  });

  it("shows what there is and what it cost, never a part of a key", async () => {
    vi.mocked(api.keys).mockResolvedValue(
      list(
        {},
        row({ source: "sealed", saved: "2026-12-12T09:00:00Z", spent_usd: 4.2 }),
        row({ provider: "openai", source: "env", variable: "OPENAI_API_KEY", spent_usd: 0 }),
        row({ kind: "admin", variable: "ANTHROPIC_ADMIN_KEY", source: "locked", real: { state: "locked", tried: false } }),
        row({ provider: "openai", kind: "admin", variable: "OPENAI_ADMIN_KEY", source: "sealed", real: { state: "ok", tried: true, usd: 214.3 } }),
      ),
    );
    await command("/key-view");
    const said = screen.getAllByRole("listitem").filter((li) => panel()!.contains(li)).map((li) => li.textContent);
    expect(said[0]).toMatch(/^Anthropicsealed on this computer, (December 12|12 December)\$4\.20Athena this month, est\.$/);
    expect(said[1]).toContain("OPENAI_API_KEY");
    expect(said[2]).toContain("locked by this computer");
    expect(said[3]).toContain("$214.30the organisation this month");
  });

  it("asks once before a key goes, and says what goes with it", async () => {
    const there = row({ source: "sealed", engine: "claude_api", projects: 2 });
    vi.mocked(api.keys).mockResolvedValue(list({}, there, row({ kind: "admin", source: "sealed" })));
    vi.mocked(api.removeKey).mockResolvedValue(list({}, row()));
    await command("/key-remove");
    await act(async () => (document.activeElement as HTMLElement).click());
    expect(title()).toBe("Remove the Anthropic key?");
    expect(panel()!.textContent).toContain("Athena thinks on it now.");
    expect(panel()!.textContent).toContain("2 projects run on it.");
    expect(document.activeElement?.textContent).toBe("Keep it");
    expect(api.removeKey).not.toHaveBeenCalled();
    await act(async () => screen.getByRole("button", { name: "Remove it" }).click());
    expect(api.removeKey).toHaveBeenCalledWith(there);
    expect(title()).toBe("It is gone from this computer.");
  });

  it("names the variable of a key it cannot remove", async () => {
    vi.mocked(api.keys).mockResolvedValue(list({}, row({ source: "env" })));
    await command("/key-remove claude");
    expect(panel()!.textContent).toContain("ANTHROPIC_API_KEY");
    expect(screen.queryByRole("button", { name: "Remove it" })).toBeNull();
  });
});

describe("a field Athena opened", () => {
  const asks = async () => {
    vi.mocked(api.keys).mockResolvedValue(list({ asked: { provider: "openai", kind: "admin" } }, row()));
    await act(async () => useMain.getState().handleEvent({ type: "keys" }));
  };

  it("says that she asked, in our words, and tells her when it is put away", async () => {
    await asks();
    await waitFor(() => expect(title()).toBe("Your OpenAI admin key"));
    expect(panel()!.textContent).toContain("Athena asked for this. She does not see it.");
    expect(document.activeElement).toBe(field());
    await key("Escape");
    expect(api.closeKeys).toHaveBeenCalled();
  });

  it("takes the keyboard from nobody who is writing", async () => {
    await type("And then I thought");
    await asks();
    await waitFor(() => expect(field()).toBeTruthy());
    expect(document.activeElement).toBe(box());
  });

  it("does not take the place of what the person has open", async () => {
    await command("/key-add claude");
    await asks();
    expect(title()).toBe("Your Anthropic key");
  });
});

it("speaks Arabic, with the commands as they are", async () => {
  await act(async () => setLocale("ar"));
  await waitFor(() => expect(document.querySelector("[data-lm-ask] input")).toBeTruthy());
  const input = document.querySelector<HTMLInputElement>("[data-lm-ask] input")!;
  await type("/", input);
  expect(screen.getAllByRole("option")[0]!.textContent).toContain("/key-add");
  await type("/key-add claude", input);
  await send(input);
  await waitFor(() => expect(title()).toMatch(/^مفتاحك/));
});
