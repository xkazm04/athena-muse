import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, RecordItem, ReportView, SpaceSummary, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { parseHash, toHash } from "../../main/route";
import { useMain } from "../../main/store";
import { FIXTURE } from "../../main/report/reportStates";
import { setLocale } from "../locale/t";
import { PREF_KEYS, useLocalPrefs } from "../prefs";
import { openSheet, resetShell, useSheet } from "./state";
import { resetTurn } from "./turn";
import { resetVoice } from "./words";
import { aProject } from "../../testing/made";
import { deferred } from "../../testing/hands";
import { openShell, type MainState } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (over: Partial<SpaceSummary> = {}) => aProject({ kinds: ["creator", "track", "thread", "file", "stat"], ...over });

const A = space();
const B = space({ id: "spc_b", name: "Shop", brief: "", hue: 30, kinds: [] });

const card = (over: Partial<Card> = {}): Card => ({
  id: "card_1",
  space_id: "spc_a",
  action: "twin_send",
  label: "Reply to Mara",
  args: { to: "Mara", text: "Thanks, the mix is on its way." },
  state: "waiting",
  created: "2026-12-21T10:00:00Z",
  ...over,
});

const track = (id: string, title: string): RecordItem => ({
  id,
  space_id: "spc_a",
  kind: "track",
  key: id,
  rev: 2,
  body: { title, genre: "lo-fi" },
  by: "athena",
  created: "2026-12-20T09:00:00Z",
});

async function open(hash: string, over: MainState = {}) {
  await openShell(hash, { spaces: [A, B], active: "spc_a", ...over });
}

const frame = () => document.querySelector<HTMLElement>("[data-lumen]")!;
const press = (key: string, target: Window | Element = window) => act(() => void fireEvent.keyDown(target, { key }));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.spaceReport).mockResolvedValue(FIXTURE);
  vi.mocked(api.spaceRecords).mockResolvedValue([track("rec_1", "Night drive"), track("rec_2", "Rain on tin")]);
  vi.mocked(api.reportEvidence).mockResolvedValue({ items: [{ record: track("rec_1", "Night drive") }, { record: track("rec_2", "Rain on tin") }], total: 2, region_rev: 1 });
  vi.mocked(api.recordHistory).mockImplementation(async (id) => [track(id, id === "rec_1" ? "Night drive" : "Rain on tin")]);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  setLocale("en");
  document.documentElement.removeAttribute("data-motion");
  document.documentElement.removeAttribute("dir");
  document.documentElement.removeAttribute("lang");
});

describe("Lumen's addresses", () => {
  it("reads and writes a project's phase and the setup's step", () => {
    expect(parseHash("#p/spc_a/develop")).toEqual({ view: "lumen", id: "spc_a", phase: "develop" });
    expect(parseHash("#p/spc_a")).toEqual({ view: "lumen", id: "spc_a", phase: null });
    expect(parseHash("#p/spc_a/sideways")).toEqual({ view: "lumen", id: "spc_a", phase: null });
    expect(parseHash("#setup/tone")).toEqual({ view: "setup", step: "tone" });
    expect(parseHash("#lumen")).toEqual({ view: "lumen", id: null, phase: null });
    expect(toHash({ view: "lumen", id: "spc_a", phase: "use" })).toBe("#p/spc_a/use");
    expect(toHash({ view: "setup", step: null })).toBe("#setup");
  });
});

describe("Lumen in the booted app", () => {
  it("opens a project: the bar names it, the stepper stands on Use, the report's parts stand as panels", async () => {
    await open("#p/spc_a/use");
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    for (const b of FIXTURE.spec.blocks) expect(within(parts).getByRole("region", { name: b.title })).toBeTruthy();
    expect(api.spaceReport).toHaveBeenCalledWith("spc_a");

    const rail = screen.getByRole("navigation", { name: "Your projects" });
    expect(within(rail).getByRole("button", { name: /Music channel/ }).getAttribute("aria-current")).toBe("page");
    expect(within(rail).getByRole("button", { name: /Shop/ }).getAttribute("aria-current")).toBeNull();

    const steps = screen.getByRole("navigation", { name: "Project phases" });
    expect(within(steps).getByRole("button", { name: /Use/ }).getAttribute("aria-current")).toBe("step");
    expect(within(steps).getAllByRole("button").map((b) => b.textContent)).toEqual([
      expect.stringContaining("Build-up"),
      expect.stringContaining("Use"),
      expect.stringContaining("Develop"),
      expect.stringContaining("Its page"),
    ]);
    // the scripted engine is said in the bar
    expect(screen.getByTitle(/scripted engine/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(FIXTURE.spec.title);
    expect(frame().dataset.palette).toBe("lumen");
  });

  it("reserves dashed outlines while it reads, says a refusal with a retry, and offers to arrange an empty report", async () => {
    const first = deferred<ReportView>();
    vi.mocked(api.spaceReport).mockReturnValueOnce(first.promise);
    await open("#p/spc_a/use");
    const parts = screen.getByRole("region", { name: "The report's parts" });
    expect(parts.querySelectorAll('[data-state="loading"]').length).toBe(4);
    expect(within(parts).getAllByText("Reading the report…").length).toBe(4);

    await act(async () => first.reject(new DaemonError(500, "bad_request", "The report could not be read")));
    expect(within(parts).getByRole("alert").textContent).toContain("The report could not be read");

    vi.mocked(api.spaceReport).mockResolvedValueOnce({ ...FIXTURE, spec: { ...FIXTURE.spec, blocks: [] }, values: {} });
    await act(async () => void fireEvent.click(within(parts).getByRole("button", { name: "Try again" })));
    const arrange = await within(parts).findByRole("button", { name: "Ask Athena to arrange it" });
    vi.mocked(api.composeReport).mockResolvedValue(FIXTURE);
    await act(async () => void fireEvent.click(arrange));
    expect(api.composeReport).toHaveBeenCalledWith("spc_a");
    await within(parts).findByRole("region", { name: "Latest tracks" });
  });

  it("says plainly when a project keeps no records, and reads no report for it", async () => {
    await open("#p/spc_b/use");
    expect(await screen.findByText(/keeps no records yet/)).toBeTruthy();
    expect(api.spaceReport).not.toHaveBeenCalled();
  });

  it("steps through the layers and back with Escape: a panel at L1 with its records, one record at L2", async () => {
    await open("#p/spc_a/use");
    await screen.findByRole("region", { name: "Tracks waiting for you" });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Open Tracks waiting for you" })));

    const crumbs = screen.getByRole("navigation", { name: "Layers" });
    expect(within(crumbs).getByRole("button", { name: "Overview" })).toBeTruthy();
    const column = screen.getByRole("complementary", { name: "About Tracks waiting for you" });
    const row = await within(column).findByRole("button", { name: /Night drive/ });
    expect(api.reportEvidence).toHaveBeenCalledWith("spc_a", expect.objectContaining({ kind: "track" }));

    await act(async () => void fireEvent.click(row));
    const record = screen.getByRole("region", { name: "Night drive" });
    expect(within(record).getByText("lo-fi")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Layers" })).getByText("Night drive").getAttribute("aria-current")).toBe("location");

    await press("Escape");
    expect(screen.queryByRole("region", { name: "Night drive" })).toBeNull();
    expect(screen.getByRole("navigation", { name: "Layers" })).toBeTruthy();
    await press("Escape");
    expect(screen.queryByRole("navigation", { name: "Layers" })).toBeNull();
  });

  it("lists the project's waiting card on the sheet, says what was checked and that it is simulated, and signs only on a full hold", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    const signed = { ...card(), state: "approved" as const, outcome: "Sent to Mara." };
    vi.mocked(api.decide).mockResolvedValue(signed);
    await open("#p/spc_a/use", { waiting: [card(), card({ id: "card_2", space_id: "spc_b", label: "Elsewhere" })] });

    const sig = screen.getByRole("button", { name: "1 waiting for your signature: review and sign" });
    await act(async () => void fireEvent.click(sig));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    expect(within(sheet).getByText("Reply to Mara")).toBeTruthy();
    expect(within(sheet).queryByText("Elsewhere")).toBeNull();
    const checks = within(sheet).getByRole("list", { name: "What was checked" });
    expect(checks.textContent).toContain("Athena stopped and asked");
    expect(checks.textContent).toContain("Simulated");
    expect((within(sheet).getByRole("textbox", { name: "Message text" }) as HTMLTextAreaElement).value).toBe("Thanks, the mix is on its way.");
    expect(api.decide).not.toHaveBeenCalled();

    // A twin's draft is described by the twins track: to whom and where, and the send rule that held it.
    expect(within(sheet).getByText("Mara")).toBeTruthy();
    expect(checks.textContent).toContain("The one send rule held it");
    const hold = within(sheet).getByRole("button", { name: "Hold to send" });
    await act(async () => {
      fireEvent.pointerDown(hold);
      await new Promise((r) => setTimeout(r, 40));
    });
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith("card_1", "approve", undefined));
    expect((await within(sheet).findByRole("status")).textContent).toContain("Sent to Mara.");

    await press("Escape");
    expect(screen.queryByRole("dialog", { name: "Review and sign" })).toBeNull();
  });

  it("says why a signature was refused beside the button, outside the sheet's scrolling body", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    vi.mocked(api.decide).mockRejectedValue(new DaemonError(400, "bad_request", "Your folder has changes that are not committed."));
    // the daemon leaves a refused card waiting
    vi.mocked(api.cards).mockImplementation(async (which) => (which === "waiting" ? [card()] : []));
    await open("#p/spc_a/use", { waiting: [card()] });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "1 waiting for your signature: review and sign" })));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    await act(async () => {
      fireEvent.pointerDown(within(sheet).getByRole("button", { name: "Hold to send" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    const why = await within(sheet).findByRole("alert");
    expect(why.textContent).toContain("not committed");
    expect(why.closest(".lm-sb")).toBeNull();
    expect(within(sheet).getByRole("button", { name: "Hold to send" })).toBeTruthy();
  });

  it("says a signature that takes its time is running, keeps its card, and offers the hold again when it is refused", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    let refuse!: (e: Error) => void;
    vi.mocked(api.decide).mockImplementation(() => new Promise((_, no) => (refuse = no)));
    await open("#p/spc_a/use", { waiting: [card()] });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "1 waiting for your signature: review and sign" })));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    await act(async () => {
      fireEvent.pointerDown(within(sheet).getByRole("button", { name: "Hold to send" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    // read again meanwhile, the daemon no longer lists it as waiting
    vi.mocked(api.cards).mockResolvedValue([]);
    await act(async () => void (await useMain.getState().loadCards()));
    await waitFor(() => expect(within(sheet).getByRole("status").textContent).toContain("It is running now"), { timeout: 2000 });
    expect(within(sheet).queryByRole("button", { name: "Hold to send" })).toBeNull();
    expect(within(sheet).getByText("Mara")).toBeTruthy();
    vi.mocked(api.cards).mockImplementation(async (which) => (which === "waiting" ? [card()] : []));
    await act(async () => refuse(new DaemonError(400, "bad_request", "main moved while the checks ran.")));
    expect((await within(sheet).findByRole("alert")).textContent).toContain("main moved");
    expect(within(sheet).getByRole("button", { name: "Hold to send" })).toBeTruthy();
  });

  it("shows a structured body on the sheet as its fields, every key and value as signed, in order, nothing cut", async () => {
    const long = "Pay the deposit back within thirty days of the keys being returned, as the lease says. ".repeat(3).trim();
    const body = {
      promised_by: "You",
      promised_to: "Buyer (simulated)",
      what: long,
      due: "2026-12-31",
      amount: 1250.5,
      signed: false,
      note: null,
      blank: "",
      papers: ["Energy certificate", "Floor plan"],
      source: { kind: "mail", thread: "buyer-1" },
    };
    const commitment = card({ id: "card_9", action: "card_status", label: "Keep a promise", args: { kind: "commitment", key: "deposit", body } });
    await open("#p/spc_a/use", { waiting: [commitment] });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "1 waiting for your signature: review and sign" })));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    const meta = sheet.querySelector<HTMLElement>(".lm-meta")!;
    // no JSON of the body anywhere, and the body as its own fields
    expect(meta.textContent).not.toContain('{"');
    const inner = meta.querySelector<HTMLElement>(".lm-meta--in")!;
    const keys = [...inner.querySelectorAll(":scope > div > dt")].map((d) => d.textContent);
    expect(keys).toEqual(Object.keys(body));
    // every value appears whole, as the wire carries it, in the body's order
    const leaves: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v !== null && typeof v === "object") Object.entries(v).forEach(([k, x]) => (leaves.push(k), walk(x)));
      else leaves.push(typeof v === "string" ? (v === "" ? '""' : v) : JSON.stringify(v));
    };
    walk(commitment.args);
    let at = 0;
    const text = meta.textContent!;
    for (const leaf of leaves) {
      const found = text.indexOf(leaf, at);
      expect(found, leaf).toBeGreaterThanOrEqual(0);
      at = found + leaf.length;
    }
    expect(within(sheet).getByText(long)).toBeTruthy();
    expect(within(inner).getByRole("list").querySelectorAll("li")).toHaveLength(2);
  });

  const onSheet = async (c: Card, spaces: SpaceSummary[] = [A, B]) => {
    await open("#p/spc_a/use", { waiting: [c], spaces });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "1 waiting for your signature: review and sign" })));
    return screen.getByRole("dialog", { name: "Review and sign" }).querySelector<HTMLElement>(".lm-meta")!;
  };
  const request = (over: Record<string, unknown> = {}) =>
    card({
      id: "card_7",
      action: "record_put",
      label: "Keep: request from Mara",
      args: {
        kind: "request",
        key: "quote",
        body: { asked_by: "Mara", what: "A quote", status: "open", due: "2026-12-24" },
        named: { due: "2026-12-22" },
        kept: true,
        ...over,
      },
    });
  const rows = (meta: HTMLElement) =>
    [...meta.querySelectorAll(":scope > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]);

  it("shows a record card as what it changes, in words: what it was and what is proposed", async () => {
    const meta = await onSheet(request());
    expect(rows(meta).map((r) => r[0])).toEqual(["Project", "Kind", "Due"]);
    const due = rows(meta)[2]![1]!;
    expect(due).toContain("When the card was made");
    expect(due).toContain("Dec 22");
    expect(due).toContain("Proposed");
    expect(due).toContain("Dec 24");
    expect(meta.textContent).not.toMatch(/named|kept|asked_by|Mara/);
  });

  it("says a record changed after its card was made, with what it is now", async () => {
    const meta = await onSheet(request({ named: { due: "2026-12-30" }, moved: true }));
    expect(rows(meta)[2]![1]).toContain("Now");
    expect(rows(meta)[2]![1]).toContain("Dec 30");
    expect(meta.textContent).not.toContain("moved");
    expect(screen.getByRole("list", { name: "What was checked" }).textContent).toContain("changed after this card was made");
  });

  it("shows a new record's card, or one filed before, as its fields in words", async () => {
    const meta = await onSheet(request({ named: { asked_by: null, status: null }, kept: false }));
    expect(rows(meta).slice(2)).toEqual([
      ["Asked by", "Mara"],
      ["Status", "open"],
    ]);
  });

  it("shows a proposed brief beside the brief there is now", async () => {
    const meta = await onSheet(card({ action: "propose_brief", label: "Change the brief", args: { brief: "Two tracks a week", was: "A track a week" } }));
    expect(rows(meta).slice(1)).toEqual([
      ["Brief now", "A channel that releases a track a week"],
      ["Proposed brief", "Two tracks a week"],
    ]);
    expect(screen.getByRole("list", { name: "What was checked" }).textContent).toContain("changed after this card was made");
  });

  it("lists none of a card's own bookkeeping as a field", async () => {
    const meta = await onSheet(card({ action: "card_status", label: "Run the tool", args: { tool: "post", interrupted: { at: "2026-12-21T10:00:00Z" }, pending: { key: "k" }, resend: true, idempotency_key: "k", turn_id: "turn_1", replaces: "mem_1", replaces_sha: "ab" } }));
    expect(rows(meta).map((r) => r[0])).toEqual(["Project", "Action", "tool"]);
  });

  const holdDown = async (name: string) => {
    await act(async () => {
      fireEvent.pointerDown(screen.getByRole("button", { name }));
      await new Promise((r) => setTimeout(r, 40));
    });
  };

  it("says above the hold that the action may already have happened, when, and that this is a second try", async () => {
    await onSheet(card({ id: "card_8", action: "app_act", label: "Post it", args: { tool: "post", interrupted: { at: "2026-12-21T10:00:00Z", why: "closed" } } }));
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("may already have happened");
    expect(note.textContent).toContain("Dec 21");
    expect(note.closest(".lm-sb")).toBeNull();
    expect(screen.getByRole("button", { name: "Hold to try a second time" })).toBeTruthy();
  });

  it("says the same of a twin's message whose send went unanswered", async () => {
    await onSheet(card({ args: { to: "Mara", text: "Hi", pending: { key: "k", at: "2026-12-21T10:00:00Z" }, resend: true } }));
    expect(screen.getByRole("note").textContent).toContain("may already have happened");
    expect(screen.getByRole("button", { name: "Hold to send again" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hold to send" })).toBeNull();
  });

  it("shows the card as it is now before another hold after a failed signature, keeping the reason and the person's words", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    const after = card({ args: { to: "Mara", text: "My own words.", pending: { key: "k", at: "2026-12-21T10:00:00Z" } } });
    const reload = deferred<Card[]>();
    vi.mocked(api.decide).mockRejectedValue(new DaemonError(400, "bad_request", "Nobody heard whether it went."));
    await onSheet(card());
    vi.mocked(api.cards).mockImplementation(async (which) => (which === "waiting" ? reload.promise : []));
    await act(async () => void fireEvent.change(screen.getByRole("textbox", { name: "Message text" }), { target: { value: "My own words." } }));
    await holdDown("Hold to send");
    // until the card is read again, nothing can be held
    expect((screen.getByRole("button", { name: "Hold to send" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => reload.resolve([after]));
    expect((await screen.findByRole("alert")).textContent).toContain("Nobody heard");
    expect(screen.getByRole("note").textContent).toContain("may already have happened");
    expect((screen.getByRole("textbox", { name: "Message text" }) as HTMLTextAreaElement).value).toBe("My own words.");
    expect((screen.getByRole("button", { name: "Hold to send again" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says a card set aside sent nothing and why, without a tick and not as signed", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    vi.mocked(api.decide).mockResolvedValue({ ...card(), state: "superseded", outcome: "They wrote again since." });
    await onSheet(card());
    vi.mocked(api.cards).mockResolvedValue([]);
    await holdDown("Hold to send");
    const said = await screen.findByRole("status");
    expect(said.textContent).toContain("nothing was sent");
    expect(said.textContent).toContain("They wrote again since.");
    expect(said.textContent).not.toContain("✓");
    expect(said.textContent).not.toContain("Signed");
    expect(useSheet.getState().receipts).toEqual({});
  });

  it("names the paired computer an app's action runs on", async () => {
    vi.mocked(api.spaceApps).mockResolvedValue([
      { app_id: "app_1", kind: "mcp", label: "Studio", slug: "studio", address: "", status: "ok", tools: [], sealed: false, remotes: [{ peer_id: "peer_1", device: "Office PC", remote_app_id: "app_9", status: "ok", tools: [] }] },
    ] as never);
    await onSheet(card({ action: "app_act", label: "Post it", args: { app_id: "app_1", tool: "post", arguments: {}, peer_id: "peer_1" } }));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    await waitFor(() => expect(sheet.querySelector(".lm-note")!.textContent).toContain("Office PC"));
    expect(sheet.querySelector(".lm-note")!.textContent).not.toContain("this computer");
    expect(sheet.querySelector(".lm-meta")!.textContent).not.toContain("peer_1");
  });

  it("streams a question's reply into the floating bubble, with the project's id, and refuses another turn's words", async () => {
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      const ev = (e: TurnEvent) => on(e);
      ev({ type: "start", turn_id: "t1", engine: "scripted", simulated: true, seq: 1 });
      ev({ type: "text", delta: "Two tracks wait ", turn_id: "t1", seq: 2 });
      ev({ type: "text", delta: "for your verdict.", turn_id: "t1", seq: 3 });
      ev({ type: "text", delta: " Not mine.", turn_id: "t0", seq: 4 });
      ev({ type: "text", delta: " Again.", turn_id: "t1", seq: 3 });
      ev({ type: "done", turn_id: "t1", waiting: false, seq: 5 });
    });
    await open("#p/spc_a/use");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    fireEvent.change(box, { target: { value: "What waits on me?" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));

    expect(daemon.streamRun).toHaveBeenCalledWith({ text: "What waits on me?", space_id: "spc_a" }, expect.any(Function), expect.any(AbortSignal));
    const bubble = screen.getByRole("status", { name: "Athena's reply" });
    expect(bubble.textContent).toContain("You: What waits on me?");
    expect(bubble.textContent).toContain("Two tracks wait for your verdict.");
    expect(bubble.textContent).not.toContain("Not mine");
    expect(bubble.textContent).not.toContain("Again");
    expect(within(bubble).getByText("Simulated")).toBeTruthy();
  });

  it("keeps a project's reply and its open sheet with that project: not shown in another, shown again on return", async () => {
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      on({ type: "start", turn_id: "t1", engine: "scripted", simulated: true, seq: 1 });
      on({ type: "text", delta: "Two tracks wait.", turn_id: "t1", seq: 2 });
      on({ type: "done", turn_id: "t1", waiting: false, seq: 3 });
    });
    await open("#p/spc_a/use");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    fireEvent.change(box, { target: { value: "What waits on me?" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(screen.getByRole("status", { name: "Athena's reply" }).textContent).toContain("Two tracks wait.");
    act(() => openSheet());
    const go = (hash: string) =>
      act(async () => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
    await go("#p/spc_b/use");
    expect(screen.queryByRole("status", { name: "Athena's reply" })).toBeNull();
    expect(useSheet.getState().open).toBe(false);
    await go("#p/spc_a/use");
    expect(screen.getByRole("status", { name: "Athena's reply" }).textContent).toContain("Two tracks wait.");
  });

  it("says why when her turn cannot be reached", async () => {
    vi.mocked(daemon.streamRun).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#p/spc_a/use");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    fireEvent.change(box, { target: { value: "Hello?" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(screen.getByRole("status", { name: "Athena's reply" }).textContent).toContain("not reachable");
  });

  it("moves her replies where the Replies chip says, and keeps the choice on this computer", async () => {
    await open("#p/spc_a/use");
    expect(frame().dataset.reply).toBe("float");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Replies: Floating" })));
    const pop = screen.getByRole("dialog", { name: "Where Athena's replies appear" });
    await act(async () => void fireEvent.click(within(pop).getByRole("button", { name: /Corner/ })));
    expect(frame().dataset.reply).toBe("corner");
    expect(localStorage.getItem(PREF_KEYS.reply)).toBe("corner");
    expect(document.querySelector(".lm-corner")).toBeTruthy();

    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Replies: Corner" })));
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Header/ })));
    expect(frame().dataset.reply).toBe("header");
    expect(document.querySelector("[data-lm-bar] .lm-island")).toBeTruthy();
  });

  it("holds the whole list behind More in the window, whatever its length", () => {
    const css = readFileSync(resolve(process.cwd(), "src/lumen/shell/frame.css"), "utf8");
    const pop = /\[data-lumen\] \.lm-pop \{([^}]*)\}/.exec(css)![1]!;
    expect(pop).toMatch(/max-block-size: calc\(100vh - var\(--lm-bar\)/);
    expect(pop).toMatch(/overflow-y: auto/);
  });

  it("orders the rail by use and keeps closed projects out of it", async () => {
    const used = (id: string, name: string, day: number, over: Partial<SpaceSummary> = {}) => space({ id, name, used: `2026-12-${10 + day}T10:00:00Z`, ...over });
    const spaces = [used("spc_1", "One", 1), used("spc_2", "Two", 2), used("spc_3", "Three", 3), used("spc_4", "Four", 4), used("spc_5", "Five", 5), used("spc_6", "Six", 6), used("spc_c", "Shut", 9, { phase: "closed" })];
    await open("#projects", { spaces, active: "" });
    const rail = screen.getByRole("navigation", { name: "Your projects" });
    expect([...rail.querySelectorAll(".lm-proj__nm")].map((n) => n.textContent)).toEqual(["Six", "Five", "Four", "Three", "Two"]);
    await act(async () => void fireEvent.click(within(rail).getByRole("button", { name: "1 more" })));
    const more = screen.getByRole("dialog", { name: /./ });
    expect(within(more).getByRole("button", { name: /^One/ })).toBeTruthy();
    expect(within(more).queryByRole("button", { name: /^Shut/ })).toBeNull();
  });

  it("names every project in the rail: a dot has its project's name as its label, and shows it while hovered or focused", async () => {
    localStorage.setItem(PREF_KEYS.reply, "header");
    useLocalPrefs.getState().reread();
    const C = space({ id: "spc_c", name: "Ledger", brief: "", hue: 90 });
    await open("#p/spc_a/use", { spaces: [A, B, C] });
    expect(frame().dataset.reply).toBe("header");
    const rail = screen.getByRole("navigation", { name: "Your projects" });
    const names = within(rail)
      .getAllByRole("button")
      .map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-current")]);
    expect(names).toEqual([
      ["Music channel", "page"],
      ["Shop", null],
      ["Ledger", null],
    ]);
    // a dot (replies in the header, or a rail too narrow for the names) shows its name as a tag on hover and on keyboard focus
    const css = readFileSync(resolve(process.cwd(), "src/lumen/shell/frame.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const shown = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(([, sel, body]) => sel!.includes(".lm-proj__nm") && /display:\s*block/.test(body!))
      .flatMap(([, sel]) => sel!.split(/,\s*\n/).map((x) => x.trim()));
    for (const dots of [".lm-proj[data-dot]", '[data-reply="header"]']) {
      expect(shown.some((sel) => sel.includes(dots) && sel.includes(":hover") && sel.includes(":focus-visible")), dots).toBe(true);
    }
  });

  it("shows the Look chip only on the setup, and every place wears what is chosen there", async () => {
    await open("#p/spc_a/use");
    expect(screen.queryByRole("button", { name: /^Look:/ })).toBeNull();

    expect(screen.queryByRole("button", { name: "Setup" })).toBeNull(); // no button of its own in the bar
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Pages" })));
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Setup" })));
    expect(window.location.hash).toBe("#setup");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Look: Lumen" })));
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog", { name: "The look of every page" })).getByRole("button", { name: /Pearl/ })));
    expect(frame().dataset.palette).toBe("pearl");
    expect(screen.getByRole("navigation", { name: "Setup steps" })).toBeTruthy();
    expect(document.querySelector(".lm-su")).toBeTruthy();

    await act(async () => useMain.getState().navigate({ view: "lumen", id: "spc_a", phase: "use" }));
    expect(frame().dataset.palette).toBe("pearl");
  });

  it("tints a project's own stages with its hue, and leaves the setup the palette's own", async () => {
    await open("#p/spc_a/use");
    expect(frame().dataset.tint).toBe("");
    expect(frame().style.getPropertyValue("--lm-hue")).toBe("210");
    await act(async () => useMain.getState().navigate({ view: "lumen", id: "spc_b", phase: "develop" }));
    expect(frame().style.getPropertyValue("--lm-hue")).toBe("30");
    await act(async () => useMain.getState().navigate({ view: "setup", step: null }));
    expect(frame().dataset.tint).toBeUndefined();
    expect(frame().style.getPropertyValue("--lm-hue")).toBe("");
  });

  it("wears a project's character on its frame, its hue the character's; none wears the core look, and the setup the palette's own", async () => {
    const character = { preset: "ledger", warmth: "cool", voice: "sans", density: "compact", shape: "crisp", material: "paper", tempo: "brisk", hue: 215, by: "person" } as const;
    await open("#p/spc_a/use", { spaces: [{ ...A, character }, B] });
    const worn = () => ["warmth", "voice", "density", "shape", "material", "tempo"].map((a) => frame().getAttribute(`data-${a}`));
    expect(worn()).toEqual(["cool", "sans", "compact", "crisp", "paper", "brisk"]);
    expect(frame().style.getPropertyValue("--lm-hue")).toBe("215");
    expect(screen.getByRole("button", { name: "This page's look: Ledger" })).toBeTruthy();
    await act(async () => useMain.getState().navigate({ view: "lumen", id: "spc_b", phase: "develop" }));
    expect(worn()).toEqual([null, null, null, null, null, null]);
    expect(frame().style.getPropertyValue("--lm-hue")).toBe("30");
    await act(async () => useMain.getState().navigate({ view: "setup", step: null }));
    expect(frame().hasAttribute("data-material")).toBe(false);
  });

  it("owns the keys: B, U and D step the phases, / focuses the question box, a field keeps its own keys", async () => {
    await open("#p/spc_a/use");
    await press("d");
    expect(window.location.hash).toBe("#p/spc_a/develop");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("After delivery");
    await press("b");
    expect(window.location.hash).toBe("#p/spc_a/build");
    await press("u");
    expect(window.location.hash).toBe("#p/spc_a/use");

    await press("/");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    expect(document.activeElement).toBe(box);
    await press("d", box);
    expect(window.location.hash).toBe("#p/spc_a/use");
  });

  it("starts Tab at the bar again when the focused thing went with its stage, and leaves a focus that stayed alone", async () => {
    await open("#p/spc_a/use");
    const root = document.querySelector<HTMLElement>(".lm-frame")!;
    const restarts = vi.fn();
    root.addEventListener("focus", restarts);
    // a click in the stage that opens another stage: the focused button goes with the stage it stood in
    const inStage = document.querySelector<HTMLElement>("[data-lm-panel] button")!;
    inStage.focus();
    await act(async () => useMain.getState().navigate({ view: "lumen", id: "spc_b", phase: "use" }));
    expect(inStage.isConnected).toBe(false);
    expect(restarts).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(document.body);
    expect(root.hasAttribute("tabindex")).toBe(false);
    // a stage opened from the bar keeps the focus on the bar
    const rail = screen.getByRole("button", { name: /^Music channel/ });
    rail.focus();
    await act(async () => void fireEvent.click(rail));
    expect(window.location.hash).toMatch(/^#p\/spc_a/);
    expect(document.activeElement).toBe(rail);
    expect(restarts).toHaveBeenCalledTimes(1);
  });

  it("opens the active project at #lumen, and says so when the project in the address is gone", async () => {
    await open("#lumen", { active: "spc_b" });
    expect(window.location.hash).toBe("#p/spc_b");
    cleanup();
    await open("#p/spc_gone/use");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("This project is gone");
    expect(screen.getByRole("button", { name: "All projects" })).toBeTruthy();
  });

  it("reaches every place that is not one project from the bar's Pages, and a project's own page from its stepper", async () => {
    await open("#p/spc_a/use");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Pages" })));
    const pages = screen.getByRole("dialog", { name: "Pages" });
    expect([...pages.querySelectorAll(".lm-popitem")].map((b) => b.textContent)).toEqual(["Projects", "Athena", "Think lab", "Twins", "Devices", "Monitoring", "Theming", "Setup", "Settings"]);
    await act(async () => void fireEvent.click(within(pages).getByRole("button", { name: "Twins" })));
    expect(useMain.getState().route).toEqual({ view: "twins" });
    cleanup();
    vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "Erasing it removes it for good." });
    vi.mocked(api.spaceRoutines).mockResolvedValue([]);
    vi.mocked(api.spaceSites).mockResolvedValue([]);
    vi.mocked(api.spaceApps).mockResolvedValue([]);
    vi.mocked(api.listAgents).mockResolvedValue([]);
    await open("#p/spc_a/use");
    const steps = screen.getByRole("navigation", { name: "Project phases" });
    await act(async () => void fireEvent.click(within(steps).getByRole("button", { name: /Its page/ })));
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_a" });
    expect(within(screen.getByRole("navigation", { name: "Project phases" })).getByRole("button", { name: /Its page/ }).getAttribute("aria-current")).toBe("page");
  });

  // the spark app-pages-adjustments: a project is begun where projects are, and the setup is one of the pages
  it.each([
    ["no project", []],
    ["one", [A]],
    ["many", [A, ...Array.from({ length: 11 }, (_, i) => space({ id: `spc_n${i}`, name: `Number ${i}` }))]],
  ])("starts nothing and sets nothing up from the bar with %s, and has the setup among the Pages", async (_, spaces) => {
    await open("#home", { spaces, active: spaces[0]?.id });
    const bar = document.querySelector<HTMLElement>("[data-lm-bar]")!;
    const offers = within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.title ?? b.textContent);
    expect(offers.concat(within(bar).getAllByRole("button").map((b) => b.textContent ?? "")).filter((x) => /start a project|set ?up|settings/i.test(x))).toEqual([]);
    await act(async () => void fireEvent.click(within(bar).getByRole("button", { name: "Pages" })));
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog", { name: "Pages" })).getByRole("button", { name: "Setup" })));
    expect(window.location.hash).toBe("#setup");
  });

  it("sets lang and dir on the root from the chosen locale", async () => {
    localStorage.setItem(PREF_KEYS.locale, "ar");
    useLocalPrefs.getState().reread();
    await open("#p/spc_a/use");
    expect(document.documentElement.getAttribute("dir")).toBe("rtl");
    expect(document.documentElement.getAttribute("lang")).toBe("ar");
  });
});
