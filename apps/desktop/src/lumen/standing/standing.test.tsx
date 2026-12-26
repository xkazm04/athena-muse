// Static projects (LIFECYCLE.md, 5): the strip of what changed is absent when there is nothing, newest
// first, folds past its lines and clears once seen; the backstop is asked once; a schedule is added and
// removed (held) from the project's page, and a refusal is said in the daemon's words.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { ChangeItem, RecordItem, Routine, SinceAnswer, SpaceSummary, StandingView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { runLine, toneOf } from "../places/project/routineWords";
import { PanelGrid } from "../shell/Panel";
import { focusPanel, resetShell, useSheet } from "../shell/state";
import { setHere } from "../shell/words";
import { resetSince, SinceStrip } from "./SinceStrip";
import { BackstopOffer } from "./Backstop";
import { describeTrustCard } from "./card";
import { useFindsPanel } from "./Finds";
import { useSchedulesPanel } from "./Schedules";
import { useStanding } from "./state";
import { LifeStage } from "../use/LifeStage";

vi.mock("../../lib/api");
vi.mock("../openwork/WorkStage", () => ({ WorkStage: () => <p>the work</p> }));

// --- fixtures (invented) ---

const SITE = "https://listings.example";
const project: SpaceSummary = {
  id: "spc_a",
  name: "Flat hunting",
  brief: "",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-10T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
};
const routine = (over: Partial<Routine> = {}): Routine => ({
  id: "rtn_1",
  space_id: "spc_a",
  kind: "fetch",
  name: "New listings",
  cadence_s: 3600,
  ceiling_usd: 0.25,
  state: "on",
  can_wait: false,
  url: `${SITE}/flats`,
  ask: "two-room flats",
  ...over,
});
const changes: ChangeItem[] = [
  { at: "2026-12-22T10:00:00Z", kind: "note", title: "Flat by the park" },
  { at: "2026-12-22T09:00:00Z", kind: "run", title: "New listings", code: { code: "standing.since.ran", values: { n: 2, new: 1 } } },
  { at: "2026-12-21T09:00:00Z", kind: "due", title: "Viewing", code: { code: "standing.since.event", values: {} } },
  { at: "2026-12-20T09:00:00Z", kind: "note", title: "Attic flat" },
];
const standing = (over: Partial<StandingView["backstop"]> = {}, active = 1): StandingView => ({
  active,
  night: 0,
  backstop: { available: true, registered: false, ...over },
  awake: { available: true, plugged: true, held: false },
});

const AT = "2026-12-22T10:30:00Z";
const answer = (over: Partial<SinceAnswer> = {}): SinceAnswer => ({ since: "2026-12-19T09:00:00Z", at: AT, changes, lines: 3, ...over });
/** Three changes: all on screen, none folded. */
const whole = (over: Partial<SinceAnswer> = {}) => answer({ changes: changes.slice(0, 3), ...over });
const away = () => act(async () => window.dispatchEvent(new Event("athena:away")));
const back = () => act(async () => window.dispatchEvent(new Event("athena:back")));

async function strip() {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<SinceStrip spaceId="spc_a" />);
  });
  return view;
}

beforeEach(() => {
  resetMain();
  resetShell();
  resetSince();
  setHere(null);
  useStanding.setState({ view: null });
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.changesSince).mockResolvedValue(answer());
  vi.mocked(api.markSeen).mockResolvedValue({});
  vi.mocked(api.standing).mockResolvedValue(standing({}, 0));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  document.documentElement.removeAttribute("data-motion");
});

describe("what changed, above a project", () => {
  it("is absent when there is nothing", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(answer({ changes: [] }));
    const view = await strip();
    expect(view.container.textContent).toBe("");
    await act(async () => view.unmount());
    expect(api.markSeen).not.toHaveBeenCalled();
  });

  it("shows the newest first, folds past its lines, and clears once marked", async () => {
    await strip();
    const region = screen.getByRole("region", { name: "Since you last looked" });
    const titles = () => [...region.querySelectorAll("li b")].map((b) => b.textContent);
    expect(titles()).toEqual(["Flat by the park", "New listings", "Viewing"]);
    expect(region.textContent).toContain("Checked 2 times, new: 1");
    expect(region.textContent).toContain("On the calendar");
    expect(region.textContent).toContain("New find");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "1 more" })));
    expect(titles()).toHaveLength(4);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mark as seen" })));
    expect(api.markSeen).toHaveBeenCalledTimes(1);
    expect(api.markSeen).toHaveBeenCalledWith("spc_a", AT);
    expect(screen.queryByRole("region", { name: "Since you last looked" })).toBeNull();
  });

  it("is seen on leaving the project and on putting the window away, once", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(whole());
    const view = await strip();
    await away();
    await act(async () => view.unmount());
    expect(api.markSeen).toHaveBeenCalledTimes(1);
    expect(api.markSeen).toHaveBeenCalledWith("spc_a", AT);
  });

  it("keeps folded changes new until they were opened", async () => {
    const first = await strip();
    await away();
    await act(async () => first.unmount());
    expect(api.markSeen).not.toHaveBeenCalled();
    await back();
    const view = await strip();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "1 more" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show fewer" })));
    await act(async () => view.unmount());
    expect(api.markSeen).toHaveBeenCalledWith("spc_a", AT);
  });

  it("does not count what arrived while the window was away", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(whole());
    const view = await strip();
    await away();
    vi.mocked(api.changesSince).mockResolvedValue(whole({ at: "2026-12-22T11:00:00Z" }));
    await act(async () => useMain.setState({ reports: { spc_a: { view: undefined } } as never }));
    await act(async () => view.unmount());
    expect(vi.mocked(api.markSeen).mock.calls).toEqual([["spc_a", AT]]);
  });

  it("is not left by going to another page of the same project", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(whole());
    setHere("spc_a");
    const view = await strip();
    await act(async () => view.unmount());
    expect(api.markSeen).not.toHaveBeenCalled();
    await act(async () => setHere("spc_b"));
    expect(api.markSeen).toHaveBeenCalledWith("spc_a", AT);
  });

  it("never shows one project's changes under another, nor marks the other", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(whole());
    setHere("spc_a");
    const view = await strip();
    vi.mocked(api.changesSince).mockReturnValue(new Promise(() => undefined));
    await act(async () => {
      setHere("spc_b");
      view.rerender(<SinceStrip spaceId="spc_b" />);
    });
    expect(screen.queryByText("Flat by the park")).toBeNull();
    await away();
    expect(vi.mocked(api.markSeen).mock.calls).toEqual([["spc_a", AT]]);
  });

  it("says a later read that failed over the older answer, and marks nothing", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(whole());
    const view = await strip();
    vi.mocked(api.changesSince).mockRejectedValue(new DaemonError(500, "engine_unavailable", "down"));
    await back();
    expect(screen.getByRole("alert").textContent).toContain("What changed could not be read.");
    expect(screen.getByRole("region", { name: "Since you last looked" })).toBeTruthy();
    await act(async () => view.unmount());
    expect(api.markSeen).not.toHaveBeenCalled();
  });

  it("reads again when the window comes back", async () => {
    await strip();
    await act(async () => window.dispatchEvent(new Event("athena:back")));
    expect(api.changesSince).toHaveBeenCalledTimes(2);
  });

  it("says a read that failed, with a retry", async () => {
    vi.mocked(api.changesSince).mockRejectedValueOnce(new DaemonError(500, "engine_unavailable", "down"));
    await strip();
    expect(screen.getByRole("alert").textContent).toContain("What changed could not be read.");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(screen.getByRole("region", { name: "Since you last looked" })).toBeTruthy();
  });

  it("asks once about the Task Scheduler entry, and takes the answer", async () => {
    vi.mocked(api.spaceRoutines).mockResolvedValue([routine()]);
    vi.mocked(api.standing).mockResolvedValue(standing());
    vi.mocked(api.answerBackstop).mockResolvedValue(standing({ answer: "yes", registered: true }));
    vi.mocked(api.changesSince).mockResolvedValue(answer({ changes: [] }));
    await strip();
    const offer = screen.getByRole("region", { name: "Running after you quit" });
    expect(offer.textContent).toContain("closing the window keeps Athena running in the tray");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add the Task Scheduler entry" })));
    expect(api.answerBackstop).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("region", { name: "Running after you quit" })).toBeNull();
  });
});

describe("the trust card on the sheet", () => {
  it("names the site, the page and the schedule in words", () => {
    const args = { origin: "https://shop.example", url: "https://shop.example/offers", schedule: "Offers" };
    expect(describeTrustCard({ args } as unknown as Parameters<typeof describeTrustCard>[0]).fields).toEqual([
      ["Site", "https://shop.example"],
      ["Page", "https://shop.example/offers"],
      ["Schedule", "Offers"],
    ]);
  });
});

describe("the Task Scheduler offer for night work", () => {
  it("is made with no schedule at all, and not when nothing is scheduled", () => {
    useStanding.setState({ view: standing({}, 0) });
    const view = render(<BackstopOffer />);
    expect(view.container.textContent).toBe("");
    act(() => useStanding.setState({ view: { ...standing({}, 0), night: 1 } }));
    expect(screen.getByRole("region", { name: "Running after you quit" }).textContent).toContain("the night's work begins");
  });
});

function Page() {
  const panel = useSchedulesPanel(project);
  return <PanelGrid panels={[panel]} />;
}

async function page(list: Routine[]) {
  vi.mocked(api.spaceRoutines).mockResolvedValue(list);
  useMain.setState({ sites: { spc_a: [{ origin: SITE, label: "Listings", probe_url: `${SITE}/me`, access: "signed_in", blocks: [] }] } });
  await act(async () => {
    render(<Page />);
  });
  await act(async () => {
    await useMain.getState().loadRoutines("spc_a");
  });
  await act(async () => focusPanel("schedules"));
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("the schedules on a project's page", () => {
  it("adds one with what the form holds, and shows a refusal in the daemon's words", async () => {
    await page([]);
    vi.mocked(api.addSchedule).mockRejectedValueOnce(
      new DaemonError(400, "bad_request", "A schedule runs at most every 15 minutes.", { code: "standing.every", values: { least: 15 } }),
    );
    type("Name", "New listings");
    type(/^Page address/, `${SITE}/flats`);
    type("What to keep", "two-room flats");
    type(/^Minutes/, "5");
    const form = screen.getByRole("form", { name: "Add a schedule" });
    await act(async () => fireEvent.submit(form));
    expect(screen.getByRole("alert").textContent).toBe("A schedule runs at most every 15 minutes.");
    vi.mocked(api.addSchedule).mockResolvedValue({ routine: routine() });
    fireEvent.click(screen.getByRole("radio", { name: "Every day at a time" }));
    type("Time", "07:30");
    await act(async () => fireEvent.submit(form));
    expect(api.addSchedule).toHaveBeenLastCalledWith("spc_a", { name: "New listings", url: `${SITE}/flats`, ask: "two-room flats", at: "07:30" });
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it("says in the schedule's line that only part of its page was read", async () => {
    const code = (c: string) => ({ code: c, values: {} });
    const last = { id: "run_1", routine_id: "rtn_1", started: "2026-12-22T09:00:00Z", ended: "2026-12-22T09:00:30Z", outcome: "ran" as const, found: 3, kept: 2, cards: 0 };
    const both = { code: "common.sentences", values: { sentences: [code("routines.fetch.cut"), code("routines.fetch.capped")] } };
    await page([routine({ last_run: { ...last, note_code: both } })]);
    expect(document.querySelector(".lm-st-detail")!.textContent).toContain("part of the page was not read");
    expect(runLine(routine(), { ...last, note_code: code("routines.fetch.cut") })).toBe("ran: found 3, kept 2 · part of the page was not read");
    expect(runLine(routine(), last)).toBe("ran: found 3, kept 2");
    expect(toneOf(routine({ last_run: { ...last, note_code: code("routines.fetch.cut") } }))).toBe("warn");
  });

  it("says one may have stopped working, past a later skip, and stops once it lists again", async () => {
    const run = { id: "run_1", routine_id: "rtn_1", started: "2026-12-22T09:00:00Z", outcome: "ran" as const, found: 0, kept: 0, cards: 0 };
    const note = "This may have stopped working: it used to list items and the last 3 runs saw none.";
    const blind = { ...run, note, note_code: { code: "routines.fetch.blind", values: { n: 3 } } };
    const skipped = { ...run, id: "run_2", outcome: "skipped" as const, reason: "no_browser" as const };
    await page([routine({ last_run: skipped, last_success: blind })]);
    expect(document.querySelector(".lm-st-detail .lm-st-blind")!.textContent).toContain("stopped working");
    cleanup();
    await page([routine({ last_run: { ...run, found: 2 }, last_success: { ...run, found: 2 } })]);
    expect(document.querySelector(".lm-st-blind")).toBeNull();
  });

  it("shows the strip above an open-ended project's own work", async () => {
    vi.mocked(api.changesSince).mockResolvedValue(whole());
    await act(async () => {
      render(<LifeStage {...({ project: { ...project, life: "open" } } as unknown as Parameters<typeof LifeStage>[0])} />);
    });
    const strip = screen.getByRole("region", { name: "Since you last looked" });
    expect(strip.compareDocumentPosition(screen.getByText("the work")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names both addresses on the card for a page that moved", () => {
    const view = describeTrustCard({ args: { origin: "https://www.a.example", url: "https://www.a.example/l", was: "https://a.example/l", schedule: "Flats" } } as never);
    expect(view.fields).toContainEqual(["Moved from", "https://a.example/l"]);
    expect(view.fields).toContainEqual(["Page", "https://www.a.example/l"]);
  });

  it("says one waits on a signature and opens its card", async () => {
    await page([routine({ trust: "waiting", trust_card: "card_9" })]);
    expect(document.body.textContent).toContain("Waiting on your signature");
    expect(document.body.textContent).toContain("1 waiting on you");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Review and sign" })));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_9" });
  });

  it("says one whose site is not trusted reads nothing, and takes a site not yet trusted", async () => {
    await page([routine({ trust: "missing" })]);
    expect(document.body.textContent).toContain("This project does not trust listings.example, so nothing is read.");
    expect(screen.queryByRole("button", { name: "Review and sign" })).toBeNull();
    useMain.setState({ sites: { spc_a: [] } });
    vi.mocked(api.addSchedule).mockResolvedValue({ routine: routine() });
    type("Name", "Flats");
    type(/^Page address/, "https://other.example/flats");
    type("What to keep", "two-room flats");
    await act(async () => fireEvent.submit(screen.getByRole("form", { name: "Add a schedule" })));
    expect(api.addSchedule).toHaveBeenCalledWith("spc_a", expect.objectContaining({ url: "https://other.example/flats" }));
  });

  it("lists each with when it runs, removes it on a hold, and says what closing does", async () => {
    vi.mocked(api.standing).mockResolvedValue(standing({ answer: "no" }));
    vi.mocked(api.removeRoutine).mockResolvedValue({ ok: true });
    await page([routine({ at: "09:00" })]);
    expect(document.body.textContent).toContain("Every day at 09:00");
    expect(document.body.textContent).toContain("Keeps: two-room flats");
    expect(document.body.textContent).toContain("No Task Scheduler entry");
    await act(async () => {
      fireEvent.pointerDown(screen.getByRole("button", { name: "Hold to remove" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(api.removeRoutine).toHaveBeenCalledWith("rtn_1");
  });
});

function Finds() {
  const panel = useFindsPanel(project);
  return panel ? <PanelGrid panels={[panel]} /> : <p>none</p>;
}

const note = (key: string, title: string, created: string, ref: string, tags = ["found"]): RecordItem => ({
  id: `rec_${key}`,
  space_id: "spc_a",
  kind: "note",
  key,
  rev: 1,
  body: { title, text: title, tags },
  by: "routine",
  created,
  origin: { kind: "site", ref },
});

describe("the schedules and their finds on a static project's own report", () => {
  it("keeps what was found before the site moved to www", async () => {
    vi.mocked(api.spaceRoutines).mockResolvedValue([routine({ url: "https://www.listings.example/flats" })]);
    vi.mocked(api.spaceRecords).mockResolvedValue([note("o", "Kept before", "2026-12-20T09:00:00Z", SITE)]);
    await act(async () => {
      render(<Finds />);
    });
    expect(document.querySelector(".lm-st-find b")?.textContent).toBe("Kept before");
  });

  it("shows a changed figure as was and now, each named for a screen reader", async () => {
    const changed = { ...note("f", "Flat", "2026-12-22T09:00:00Z", SITE), rev: 2 };
    changed.body = { ...changed.body, figure: "8.7M EGP", figure_was: "9.4M EGP" };
    vi.mocked(api.spaceRoutines).mockResolvedValue([routine()]);
    vi.mocked(api.spaceRecords).mockResolvedValue([changed]);
    await act(async () => {
      render(<Finds />);
    });
    const figure = document.querySelector(".lm-st-figure")!;
    expect(figure.textContent!.replace(/[\u2066-\u2069]/g, "")).toBe("was9.4M EGP → now8.7M EGP");
    expect(figure.querySelector("s")!.textContent).toContain("9.4M");
  });

  it("shows each schedule with when it runs and its latest finds, newest first, and only its own", async () => {
    // Played on Sonnet (22 Dec 2026): a kept flat sale's schedule and what it found stood only on "Its
    // page"; the page the person kept showed neither.
    const ran = { id: "run_1", routine_id: "rtn_1", started: "2026-12-22T09:00:00Z", ended: "2026-12-22T09:00:30Z", outcome: "ran" as const, found: 3, kept: 2, cards: 0 };
    vi.mocked(api.spaceRoutines).mockResolvedValue([routine({ last_run: ran })]);
    vi.mocked(api.spaceRecords).mockResolvedValue([
      note("b", "Flat by the park", "2026-12-22T09:00:20Z", SITE),
      note("x", "From elsewhere", "2026-12-22T09:00:10Z", "https://other.example"),
      note("m", "My own note", "2026-12-22T08:00:00Z", SITE, []),
      note("a", "Attic flat", "2026-12-21T09:00:00Z", SITE),
    ]);
    await act(async () => {
      render(<Finds />);
    });
    await act(async () => {
      await useMain.getState().loadRoutines("spc_a");
    });
    const box = screen.getByRole("region", { name: "What the schedules found" });
    expect(box.textContent).toContain("New listings");
    expect(box.textContent).toContain("Every 60 minutes");
    expect([...box.querySelectorAll(".lm-st-find b")].map((b) => b.textContent)).toEqual(["Flat by the park", "Attic flat"]);
    expect(api.spaceRecords).toHaveBeenCalledWith("spc_a", "note");
  });

  it("is absent while the project has no schedule", async () => {
    await act(async () => {
      render(<Finds />);
    });
    await act(async () => {
      await useMain.getState().loadRoutines("spc_a");
    });
    expect(screen.getByText("none")).toBeTruthy();
  });
});
