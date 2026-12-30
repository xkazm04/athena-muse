// The one list of all the person's projects (ADR 0189): the folder, the look, and what one press does.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Many, ManyNote, ManyPaper, ManyProject, SpaceLooked, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { t } from "../locale/t";
import * as shell from "../../lib/windows";
import { resetMany } from "./data";
import { List, ManyPlace } from "./ManyPlace";
import { ManyStart } from "./ManyStart";
import { Prose } from "../../ui/Prose";
import { Named } from "./named";
import { lookedPanel } from "./panel";
import { ageOf, groupOf } from "./Where";
import { noteOf, signOf, whatOf, whenOf } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows", async (real) => ({ ...(await real<object>()), isTauri: vi.fn(() => false), takesDrops: vi.fn(() => false), pickFolder: vi.fn(), droppedFolder: vi.fn() }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const project = (id: string, over: Partial<ManyProject> = {}): ManyProject => ({
  id,
  name: id,
  folder: id.toLowerCase(),
  last: "2026-12-20T10:00:00Z",
  unsaved: 0,
  listed: 0,
  group: "going",
  by: "dates",
  ticked: false,
  parts: [],
  ...over,
});

const LIST: Many = {
  state: "ready",
  folder: "D:\\Work\\My projects",
  at: "2026-12-29T10:00:00Z",
  projects: [
    project("Harbor", { ticked: true, line: "A logbook for a small harbor.", unsaved: 1, listed: 4 }),
    project("Lantern", { ticked: true, parts: [{ folder: "lantern-api", name: "Lantern api", why: "half" }] }),
    project("Garden", { group: "asleep" }),
    project("Sudoku", { group: "done", by: "guess", sign: "version" }),
  ],
  left: [
    { kind: "copy", n: 3, names: [{ folder: "harbor-2", name: "Harbor 2" }] },
    { kind: "private", n: 1, names: [{ folder: "passwords", name: "Passwords" }] },
  ],
  files: 2,
};

const answer = (many: Many) => vi.mocked(api.many).mockResolvedValue(many);
const group = (name: string) => screen.getByRole("region", { name: new RegExp(`^${name}`) });
const press = async (el: HTMLElement) => act(async () => void fireEvent.click(el));

async function shown(many: Many = LIST) {
  answer(many);
  vi.mocked(api.changeMany).mockResolvedValue(many);
  await act(async () => void render(<ManyPlace />));
}

beforeEach(resetMany);
tidy();

describe("the folder", () => {
  it("is asked for when nothing was looked at, and the look begins", async () => {
    await shown({ state: "none", projects: [], left: [] });
    vi.mocked(api.lookOverMany).mockResolvedValue(LIST);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Look" }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Folder your projects lie in"), { target: { value: " D:\\Work " } });
    await press(screen.getByRole("button", { name: "Look" }));
    expect(api.lookOverMany).toHaveBeenCalledWith({ path: "D:\\Work" });
    expect(group("Going on")).toBeTruthy();
  });

  it("that cannot be looked at says why, and keeps what was typed", async () => {
    await shown({ state: "none", projects: [], left: [] });
    vi.mocked(api.lookOverMany).mockRejectedValue(new DaemonError(400, "bad_request", "There is no such folder."));
    fireEvent.change(screen.getByLabelText("Folder your projects lie in"), { target: { value: "D:\\Nowhere" } });
    await press(screen.getByRole("button", { name: "Look" }));
    expect(await screen.findByText("There is no such folder.")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Folder your projects lie in").value).toBe("D:\\Nowhere");
  });

  it("is chosen in the system's own dialog, let go of over the window, or the one their other projects lie in", async () => {
    vi.mocked(shell.isTauri).mockReturnValue(true);
    vi.mocked(shell.takesDrops).mockReturnValue(true);
    await shown({ state: "none", projects: [], left: [], near: "D:\\Work\\Mine" });
    vi.mocked(api.lookOverMany).mockRejectedValue(new DaemonError(400, "bad_request", "No."));
    vi.mocked(shell.pickFolder).mockResolvedValueOnce(null).mockResolvedValueOnce("D:\\Chosen");
    const place = screen.getByRole("button", { name: /^Choose the folder/ });
    await press(place);
    expect(api.lookOverMany).not.toHaveBeenCalled(); // closed without one
    await press(place);
    expect(api.lookOverMany).toHaveBeenLastCalledWith({ path: "D:\\Chosen" });
    await press(screen.getByRole("button", { name: "Look in Mine" }));
    expect(api.lookOverMany).toHaveBeenLastCalledWith({ path: "D:\\Work\\Mine" });
    const drop = () => act(async () => void fireEvent.drop(place, { dataTransfer: { types: ["Files"], files: [] } }));
    vi.mocked(shell.droppedFolder).mockResolvedValueOnce("D:\\Dropped").mockResolvedValueOnce(null);
    await drop();
    expect(api.lookOverMany).toHaveBeenLastCalledWith({ path: "D:\\Dropped" });
    await drop();
    expect(screen.getByText(/^That was no folder/)).toBeTruthy();
    vi.mocked(shell.isTauri).mockReturnValue(false);
    vi.mocked(shell.takesDrops).mockReturnValue(false);
  });

  it("where a project begins leads to the list there is", async () => {
    answer(LIST);
    const navigate = vi.fn();
    useMain.setState({ navigate });
    await act(async () => void render(<ManyStart />));
    expect(screen.getByText(/^4 projects in My projects/)).toBeTruthy();
    await press(screen.getByRole("button", { name: "Open the list" }));
    expect(navigate).toHaveBeenCalledWith({ view: "many" });
  });
});

it("says how far she is, that a folder is slow, and stops when told", async () => {
  await shown({ state: "looking", seen: 12, of: 40, slow: true, projects: [], left: [] });
  vi.mocked(api.stopMany).mockResolvedValue({ state: "none", projects: [], left: [] });
  expect(screen.getByText("12 of 40 folders looked at")).toBeTruthy();
  expect(screen.getByText(/^Still looking/)).toBeTruthy();
  await press(screen.getByRole("button", { name: "Stop here" }));
  expect(api.stopMany).toHaveBeenCalled();
});

it("is read again while she looks, until the list is there", async () => {
  vi.useFakeTimers();
  vi.mocked(api.many).mockResolvedValueOnce({ state: "looking", projects: [], left: [] }).mockResolvedValue(LIST);
  await act(async () => void render(<ManyPlace />));
  expect(screen.getByText("She is seeing what is there.")).toBeTruthy();
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
  expect(group("Going on")).toBeTruthy();
  await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
  expect(api.many).toHaveBeenCalledTimes(2);
});

it("brings a forgotten list back with one press", async () => {
  await shown({ state: "none", projects: [], left: [], away: true });
  await press(screen.getByRole("button", { name: "Undo" }));
  expect(api.changeMany).toHaveBeenCalledWith({ act: "back" });
});

it("takes in all that was made under another name of theirs", async () => {
  await shown({ ...LIST, left: [{ kind: "others", n: 1, names: [{ folder: "old", name: "Old", by: "Night Owl" }] }] });
  await press(screen.getByRole("button", { name: /^Night Owl was me/, hidden: true }));
  expect(api.changeMany).toHaveBeenCalledWith({ act: "mine", folder: "old" });
});

describe("the list", () => {
  it("lays the projects out in three groups, and marks what is guessed", async () => {
    await shown();
    expect(within(group("Going on")).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(group("Asleep")).getByText("Garden")).toBeTruthy();
    expect(within(group("Probably finished")).getByText("guess")).toBeTruthy();
    expect(within(group("Asleep")).queryByText("guess")).toBeNull();
    expect(screen.getByText("2 folders · guess")).toBeTruthy();
    expect(screen.getByText("5 open")).toBeTruthy();
  });

  it("goes on with what is ticked", async () => {
    await shown();
    expect(screen.getByRole("button", { name: "Look after these 2" })).toBeTruthy();
    const onGo = vi.fn();
    cleanup();
    render(<List many={LIST} refusal="" onOther={() => undefined} onGo={onGo} />);
    await press(screen.getByRole("button", { name: "Look after these 2" }));
    expect(onGo).toHaveBeenCalled();
  });

  it("moves, leaves out and takes in with one press", async () => {
    await shown();
    await press(screen.getByRole("button", { name: `${t("many.act.asleep")}: Harbor` }));
    expect(api.changeMany).toHaveBeenLastCalledWith({ act: "group", ids: ["Harbor"], group: "asleep" });
    await press(screen.getByRole("button", { name: `${t("many.act.out")}: Garden` }));
    expect(api.changeMany).toHaveBeenLastCalledWith({ act: "out", ids: ["Garden"] });
    await press(screen.getByRole("button", { name: t("many.take.of", { name: "Harbor 2" }), hidden: true }));
    expect(api.changeMany).toHaveBeenLastCalledWith({ act: "take", folder: "harbor-2" });
  });

  it("never offers to take in what holds passwords", async () => {
    await shown();
    expect(screen.queryByRole("button", { name: t("many.take.of", { name: "Passwords" }), hidden: true })).toBeNull();
  });

  it("shows a tick at once, and takes it back when it was refused", async () => {
    await shown();
    let refuse: (e: unknown) => void = () => undefined;
    vi.mocked(api.changeMany).mockReturnValue(new Promise((_, no) => (refuse = no)));
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: t("many.tick", { name: "Garden" }) });
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    await act(async () => refuse(new DaemonError(409, "bad_request", "She is looking again.")));
    await waitFor(() => expect(box.checked).toBe(false));
    expect(screen.getByText("She is looking again.")).toBeTruthy();
  });

  it("gives another name, and Escape keeps the old one", async () => {
    await shown();
    const pen = () => screen.getByRole("button", { name: `${t("many.act.name")}: Harbor` });
    await press(pen());
    fireEvent.change(screen.getByLabelText(t("many.name.label")), { target: { value: "Port" } });
    await act(async () => void fireEvent.keyDown(screen.getByLabelText(t("many.name.label")), { key: "Escape" }));
    expect(api.changeMany).not.toHaveBeenCalled();
    await press(pen());
    fireEvent.change(screen.getByLabelText(t("many.name.label")), { target: { value: " Port " } });
    await act(async () => void fireEvent.keyDown(screen.getByLabelText(t("many.name.label")), { key: "Enter" }));
    expect(api.changeMany).toHaveBeenCalledTimes(1);
    expect(api.changeMany).toHaveBeenCalledWith({ act: "name", ids: ["Harbor"], name: "Port" });
  });

  it("joins two by pressing the one and then the other, and Escape leaves it", async () => {
    await shown();
    const link = () => screen.getByRole("button", { name: `${t("many.act.join")}: Harbor` });
    await press(link());
    expect(screen.getByText("What belongs to Harbor? Press it.")).toBeTruthy();
    const shell = vi.fn(); // its Escape goes a page back
    window.addEventListener("keydown", shell);
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", shell);
    expect(shell).not.toHaveBeenCalled();
    expect(screen.queryByText("What belongs to Harbor? Press it.")).toBeNull();
    await press(link());
    await press(screen.getByRole("button", { name: t("many.join.this", { name: "Garden" }) }));
    expect(api.changeMany).toHaveBeenCalledWith({ act: "join", ids: ["Harbor", "Garden"] });
  });

  it("opened says what is known, and takes a joined one apart", async () => {
    await shown();
    await press(screen.getByRole("button", { name: /^Lantern/ }));
    expect(screen.getByText(t("many.part.half", { name: "Lantern api" }))).toBeTruthy();
    await press(screen.getByRole("button", { name: "Take them apart" }));
    expect(api.changeMany).toHaveBeenCalledWith({ act: "split", ids: ["Lantern"] });
  });
});

describe("the words", () => {
  const made_of = { texts: 11, tables: 0, slides: 0, pictures: 1, code: 3 };
  it("are its own line, else what its files are", () => {
    expect(whatOf(project("a", { line: "Its line.", made_of }))).toBe("Its line.");
    expect(whatOf(project("a", { made_of, newest: "Chapter 11.docx" }))).toBe("11 texts, 3 files of code. Newest: Chapter 11.docx");
    expect(whatOf(project("a"))).toBe("");
  });
  it("name a sign only where she guesses", () => {
    expect(signOf(project("a", { by: "guess", sign: "file", newest: "Final.pdf" }))).toBe("Its newest file: Final.pdf");
    expect(signOf(project("a", { by: "you", sign: "file", newest: "Final.pdf" }))).toBe("");
  });
  it("say the year only when it is another one", () => {
    const now = new Date(2026, 11, 29, 12);
    expect(whenOf(new Date(2026, 9, 15, 12).toISOString(), now)).toBe("Oct 15");
    expect(whenOf(new Date(2025, 9, 15, 12).toISOString(), now)).toBe("Oct 2025");
    expect(whenOf("no day", now)).toBe("");
  });
});

const PAPER: ManyPaper = { n: 2, folder: "D:\\Work", engine: "Claude Code", model: "a-model", provider: "Anthropic", calls: 2, tokens: 8000, limits: [{ label: "5 hours", used_pct: 41.2 }] };
const space = (name: string, looked?: Partial<SpaceLooked>): SpaceSummary =>
  ({ id: `space_${name}`, name, hue: 1, phase: "active", used: "2026-12-20T10:00:00Z", updated: "2026-12-20T10:00:00Z", counts: { facts: 0, episodes: 0 }, ...(looked ? { looked: { folder: `D:\\Work\\${name}`, group: "going", by: "dates", last: "2026-12-28T10:00:00Z", unsaved: 0, listed: 0, versions: true, state: "read", ...looked } } : {}) }) as unknown as SpaceSummary;
const READ = { stands: "Two chapters stand.", next: "Write the third.", read: "2026-12-27T10:00:00Z" };

describe("the signature", () => {
  it("says what she reads, where the words go and what it uses, before it is held", async () => {
    vi.mocked(api.manyPaper).mockResolvedValue(PAPER);
    await shown();
    await press(screen.getByRole("button", { name: "Look after these 2" }));
    expect(screen.getByText(/go to .*Anthropic/)).toBeTruthy();
    expect(screen.getByText(/2.* short questions .*8,000/)).toBeTruthy();
    expect(screen.getByText(/41.*% used/)).toBeTruthy();
    expect(api.signMany).not.toHaveBeenCalled();
    await press(screen.getByRole("button", { name: "Back to the list" }));
    expect(group("Going on")).toBeTruthy();
  });

  it("says that no word leaves the computer only when none does", async () => {
    vi.mocked(api.manyPaper).mockResolvedValue({ ...PAPER, provider: undefined });
    await shown();
    await press(screen.getByRole("button", { name: "Look after these 2" }));
    expect(screen.getByText(/No word leaves it/)).toBeTruthy();
    expect(screen.queryByText(/leave this computer/)).toBeNull();
  });
});

describe("where was I", () => {
  const asked = async (round: Many["round"], spaces: SpaceSummary[]) => {
    useMain.setState({ spaces });
    vi.mocked(api.steerMany).mockResolvedValue({ ...LIST, round });
    await shown({ ...LIST, round });
  };

  it("shows every project where it belongs, with its sentence and its next step", async () => {
    await asked({ state: "done", n: 3, done: 3 }, [space("Harbor", READ), space("Garden", { ...READ, group: "asleep" }), space("Attic", { state: "cannot", reason: { code: "many.unread", values: {} } })]);
    expect(within(group("Going on")).getByText("Write the third.")).toBeTruthy();
    expect(within(group("Asleep")).getByText("Two chapters stand.")).toBeTruthy();
    expect(within(group("Going on")).getByText(t("codes.many.unread"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop here" })).toBeNull();
  });

  it("is stopped, goes on and is taken back with one press each", async () => {
    await asked({ state: "running", n: 2, done: 1, now: "Harbor", undo: 2 }, [space("Harbor", { state: "reading" }), space("Garden", READ)]);
    await press(screen.getByRole("button", { name: "Stop here" }));
    expect(api.steerMany).toHaveBeenLastCalledWith({ act: "stop" });
    await press(screen.getByRole("button", { name: /^Take all/ }));
    expect(api.steerMany).toHaveBeenLastCalledWith({ act: "undo" });
  });

  it("says why she stopped, and offers a new folder quietly", async () => {
    await asked({ state: "stopped", n: 2, done: 1, reason: { code: "many.engine", values: { reason: "Signed out." } }, offer: [{ folder: "delta", name: "Delta" }] }, [space("Harbor", READ)]);
    expect(screen.getByText(/Signed out\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go on" })).toBeTruthy();
    await press(screen.getByRole("button", { name: "No" }));
    expect(api.steerMany).toHaveBeenLastCalledWith({ act: "decline", folder: "delta" });
  });

  it("puts a project without a folder by when it was used", () => {
    const now = Date.parse("2026-12-29T10:00:00Z");
    expect(groupOf(space("Old"), now)).toBe("going");
    expect(groupOf(space("Old"), now + 60 * 86_400_000)).toBe("asleep");
  });

  it("offers to read again only where much was done since, and says what comes again", async () => {
    await asked({ state: "done", n: 3, done: 3 }, [space("Harbor", { ...READ, moved: true }), space("Lantern", READ), space("Garden", { ...READ, group: "asleep", again: 3 })]);
    expect(within(group("Asleep")).getByText(/comes again in .*March/)).toBeTruthy();
    const again = screen.getAllByRole("button", { name: /Read it again/ });
    expect(again).toHaveLength(1);
    await press(again[0]!);
    expect(api.steerMany).toHaveBeenLastCalledWith({ act: "again", space_id: "space_Harbor" });
  });

  it("says when something happened after she read it", () => {
    expect(ageOf(space("Harbor", READ))).toMatch(/something happened there since/);
    expect(ageOf(space("Harbor", { ...READ, last: "2026-12-01T10:00:00Z" }))).not.toMatch(/since/);
  });
});

describe("one she looks after", () => {
  it("offers work only where the folder keeps versions, by the questions that exist", async () => {
    vi.mocked(api.adoptFolder).mockResolvedValue({ buildup_id: "b1" } as never);
    const view = render(<>{lookedPanel(space("Harbor", READ)).body}</>);
    await press(screen.getByRole("button", { name: "Let her work in it" }));
    expect(api.adoptFolder).toHaveBeenCalledWith({ path: "D:\\Work\\Harbor" });
    view.rerender(<>{lookedPanel(space("Attic", { ...READ, versions: false })).body}</>);
    expect(screen.queryByRole("button", { name: "Let her work in it" })).toBeNull();
  });
});

describe("what the names in its folder show", () => {
  const NOW = new Date("2026-12-29T12:00:00Z");
  const said = (n: ManyNote) => noteOf(n, NOW).replace(/[\u2066-\u2069]/g, "");

  it("says that no file is named so, by the month and with its year only where that is another one", () => {
    expect(said({ kind: "gap", name: "Invoices", unit: "month", of: ["2025-12", "2026-11"] })).toBe("Invoices: no file for December 2025 and November");
    expect(said({ kind: "gap", name: "", unit: "month", of: ["--11"] })).toBe("No file for November");
    expect(said({ kind: "gap", name: "Week", unit: "number", of: ["7"], folders: true })).toBe("Week: no folder for 7");
    expect(said({ kind: "gap", name: "Report", unit: "quarter", of: ["2026-Q3", "2025-Q2"] })).toBe("Report: no file for Q3 and Q2 2025");
    expect(said({ kind: "gap", name: "Page", unit: "number", of: ["2", "4", "6", "8", "10", "12"] })).toBe("Page: no file for 2, 4, 6, 8 and 2 more");
  });

  it("says what was left, what was the last, and a day with the document it stands in", () => {
    expect(said({ kind: "still", name: "Chapter", unit: "number", of: ["4", "7"], since: "2026-05-03" })).toBe("Chapter: 4 and 7 not changed since May");
    expect(said({ kind: "last", name: "Chapter", unit: "number", of: ["11"], since: "2025-06-03" })).toBe("Chapter: the last is 11, changed Jun 2025");
    expect(said({ kind: "day", name: "15 January: concert", of: ["2027-01-15"], source: "README.md" })).toBe("In README.md: 15 January: concert");
  });

  it("stands on the project's place, and not where the folder is gone or its names say nothing", () => {
    const notes: ManyNote[] = [{ kind: "gap", name: "Invoices", unit: "number", of: ["7"] }];
    const view = render(<>{lookedPanel(space("Papers", { ...READ, notes })).body}</>);
    expect(view.container.querySelectorAll(".lm-mn-notes li")).toHaveLength(1);
    view.rerender(<>{lookedPanel(space("Papers", { ...READ, notes, gone: true })).body}</>);
    expect(view.container.querySelector(".lm-mn-notes")).toBeNull();
    view.rerender(<>{lookedPanel(space("Papers", READ)).body}</>);
    expect(view.container.querySelector(".lm-mn-notes")).toBeNull();
  });
});

describe("a name in her words", () => {
  it("opens the project so named, and no other bold words do anything", async () => {
    const navigate = vi.fn();
    useMain.setState({ spaces: [space("Harbor", READ), space("Twin"), { ...space("Twin"), id: "space_two" }], navigate });
    render(
      <Named>
        <Prose text={"**Harbor** is closest, then **Twin**, **soon**."} />
      </Named>,
    );
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await press(screen.getByRole("button", { name: "Harbor" }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ id: "space_Harbor" }));
  });
});
