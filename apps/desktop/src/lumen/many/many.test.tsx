// The one list of all the person's projects (ADR 0189): the folder, the look, and what one press does.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Many, ManyProject } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { t } from "../locale/t";
import { resetMany } from "./data";
import { List, ManyPlace } from "./ManyPlace";
import { ManyStart } from "./ManyStart";
import { signOf, whatOf, whenOf } from "./words";

vi.mock("../../lib/api");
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

  it("on the projects page leads to the list there is", async () => {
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

  it("offers nothing to go on with until something is there to go on to", async () => {
    await shown();
    expect(screen.queryByRole("button", { name: /^Look after/ })).toBeNull();
    const onGo = vi.fn();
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
