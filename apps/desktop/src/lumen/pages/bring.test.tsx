// Bringing files: every way in, what becomes of each, what cannot be read, and taking one back with Undo.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { FileItem, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { resetMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { resetShell, usePop, useSheet } from "../shell/state";
import { Bring } from "./Bring";
import { keepIt, leaveOut, showFile, UNDO_MS, useBringing } from "./bringing";
import { Files } from "./Files";
import { FileText, placeWords } from "./FileText";

vi.mock("../../lib/api");

const file = (id: string, over: Partial<FileItem> = {}): FileItem => ({ id, space_id: "spc_a", name: `${id}.pdf`, mime: "application/pdf", size: 9, sha256: id, origin: "you", created: "2026-12-20T09:00:00Z", ...over });
const space = { id: "spc_a", name: "Exams", phase: "use" } as unknown as SpaceSummary;
const none = async () => undefined;

const dropped = (names: string[], folder = false) => ({
  types: ["Files"],
  files: [],
  items: names.map((n) => ({ kind: "file", webkitGetAsEntry: () => ({ isDirectory: folder }), getAsFile: () => new File(["x"], n) })),
});

beforeEach(() => {
  resetShell();
  resetMain();
  usePop.setState({ open: null });
  useBringing.setState({ coming: [], leaving: {}, open: null, rev: 0 });
  vi.mocked(api.spaceFiles).mockResolvedValue([]);
  document.documentElement.setAttribute("data-motion", "calm");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  setLocale("en");
});

describe("a file on its line", () => {
  const show = (f: FileItem, over = {}) => render(<Bring files={[f]} onBring={async () => f} onOpen={() => undefined} onLeaveOut={none} {...over} />);

  it("says what became of it and names what could not be read", () => {
    show(file("a", { reading: "partly", unread: "It has 2 pages that are pictures.", unread_code: undefined }));
    expect(screen.getByText("Read in part")).toBeTruthy();
    expect(screen.getByText("It has 2 pages that are pictures.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "See what was read of a.pdf" })).toBeTruthy();
  });

  it("asks which day was meant, with both written out", () => {
    const onDays = vi.fn();
    const f = file("a", { reading: "read", days: { order: "ask", shown: "05/06/2026" } });
    show(f, { onDays });
    expect(screen.getByText("Which day is 05/06/2026 in this file?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "5 June" }));
    fireEvent.click(screen.getByRole("button", { name: "6 May" }));
    expect(onDays.mock.calls.map((c) => c[1])).toEqual(["day_first", "month_first"]);
  });

  it("leads to the card when an engine would look at its pictures, and nothing else says yes", () => {
    show(file("a", { reading: "cannot", ask: "card_1" }), { onRead: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Decide about its pictures" }));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_1" });
    expect(screen.queryByRole("button", { name: "Read it again" })).toBeNull();
  });

  it("offers another reading only where it may mend something", () => {
    show(file("a", { reading: "cannot", unread_code: [{ code: "files.unread.password", values: {} }] }), { onRead: vi.fn() });
    expect(screen.queryByRole("button", { name: "Read it again" })).toBeNull();
    cleanup();
    show(file("a", { reading: "partly", unread_code: [{ code: "files.unread.ended", values: {} }] }), { onRead: vi.fn() });
    expect(screen.getByRole("button", { name: "Read it again" })).toBeTruthy();
  });

  it("takes nothing in and lets nothing go in a closed project", () => {
    show(file("a", { reading: "read" }), { closed: true });
    expect(screen.getAllByRole("button")).toHaveLength(1); // seeing what was read
  });
});

describe("bringing into the project on the stage", () => {
  it("takes what is dropped anywhere on the window, one after the other, and says why one was not kept", async () => {
    vi.mocked(api.bringFile).mockResolvedValueOnce(file("a")).mockRejectedValueOnce(new DaemonError(413, "bad_request", "That file is too large."));
    render(<Files project={space} />);
    fireEvent.drop(window, { dataTransfer: dropped(["a.pdf", "b.pdf"]) });
    expect(await screen.findByText("That file is too large.")).toBeTruthy();
    expect(vi.mocked(api.bringFile).mock.calls.map((c) => c.slice(0, 2))).toEqual([["spc_a", "a.pdf"], ["spc_a", "b.pdf"]]);
    expect(screen.getByRole("dialog", { name: "Files of this project" })).toBeTruthy();
  });

  it("says that a folder cannot come as one", async () => {
    render(<Files project={space} />);
    fireEvent.drop(window, { dataTransfer: dropped(["things"], true) });
    expect(await screen.findByText(/A folder cannot be brought as one/)).toBeTruthy();
    expect(api.bringFile).not.toHaveBeenCalled();
  });

  it("never lets a dropped file take the window away, with no project either", () => {
    render(<Files project={null} />);
    expect(fireEvent.drop(window, { dataTransfer: dropped(["a.pdf"]) })).toBe(false); // the browser's own way was stopped
    expect(api.bringFile).not.toHaveBeenCalled();
  });

  it("takes a pasted picture, and leaves pasted cells to be words", async () => {
    vi.mocked(api.bringFile).mockResolvedValue(file("a"));
    render(<Files project={space} />);
    fireEvent.paste(window, { clipboardData: { ...dropped(["cells.png"]), types: ["text/plain", "Files"] } });
    expect(api.bringFile).not.toHaveBeenCalled();
    fireEvent.paste(window, { clipboardData: dropped(["letter.png"]) });
    await waitFor(() => expect(api.bringFile).toHaveBeenCalledTimes(1));
  });
});

describe("what was signed for", () => {
  it("lists it and takes it back", async () => {
    const grant = { kind: "picture" as const, ref: "claude_code", label: "Claude", signed: "2026-12-20", state: "signed" as const };
    vi.mocked(api.spaceReads).mockResolvedValue([grant]);
    vi.mocked(api.takeBackRead).mockResolvedValue([{ ...grant, state: "gone" }]);
    usePop.setState({ open: "files" });
    render(<Files project={space} />);
    fireEvent.click(await screen.findByRole("button", { name: "Take back what was signed for Claude" }));
    await waitFor(() => expect(screen.queryByText(/looked at by Claude/)).toBeNull());
    expect(api.takeBackRead).toHaveBeenCalledWith("spc_a", "picture", "claude_code");
  });
});

describe("leaving a file out", () => {
  it("waits for Undo first, then takes it with what was made from it", async () => {
    vi.useFakeTimers();
    vi.mocked(api.leaveFileOut).mockResolvedValue(file("a"));
    void leaveOut("spc_a", file("a"));
    expect("a" in useBringing.getState().leaving).toBe(true);
    keepIt("a");
    await act(async () => vi.advanceTimersByTimeAsync(UNDO_MS + 1));
    expect(api.leaveFileOut).not.toHaveBeenCalled();
    void leaveOut("spc_a", file("a"));
    await act(async () => vi.advanceTimersByTimeAsync(UNDO_MS + 1));
    expect(api.leaveFileOut).toHaveBeenCalledWith("spc_a", "a");
    expect(useBringing.getState().leaving).toEqual({});
  });
});

describe("the place a line came from", () => {
  const read = { file: file("a"), parts: [{ at: "p1.1", place: { page: 1, line: 1 }, text: "Anatomy" }, { at: "p1.2", place: { page: 1, line: 2 }, text: "12 January" }], start: 0, total: 2 };

  it("opens the file there and marks it", async () => {
    vi.mocked(api.fileRead).mockResolvedValue({ ...read, found: 1 });
    render(<Files project={space} />);
    act(() => showFile("a", "p1.2"));
    const here = await waitFor(() => screen.getAllByRole("listitem").find((x) => x.getAttribute("aria-current"))!);
    expect(within(here).getByText("12 January")).toBeTruthy();
    expect(within(here).getByText("page 1, line 2")).toBeTruthy();
    expect(vi.mocked(api.fileRead).mock.calls[0]![2]).toMatchObject({ at: "p1.2" });
  });

  it("says so when the place is no longer there", async () => {
    vi.mocked(api.fileRead).mockRejectedValueOnce(new Error("gone")).mockResolvedValueOnce(read);
    render(<FileText space="spc_a" file="a" at="p9.9" />);
    expect(await screen.findByText(/the place is no longer there/)).toBeTruthy();
  });

  it("names every kind of place, in both languages", () => {
    expect(placeWords({ sheet: "Costs", row: 7 })).toBe("Costs, row 7");
    expect(placeWords({ within: ["plan.docx"], paragraph: 3, aside: "footnote" })).toBe("plan.docx, paragraph 3, a footnote");
    expect(placeWords({ head: "From", aside: "head" })).toBe("From");
    setLocale("ar");
    expect(placeWords({ page: 3 })).toContain("الصفحة");
  });
});
