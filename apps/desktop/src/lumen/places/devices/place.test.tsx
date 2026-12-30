import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { DevicesView, PeerView } from "../../../lib/fleet";
import type { Vitals } from "../../../lib/vitals";
import { CHECKED, connecting, DEVICES_NOW, EMPTY_VIEW, KNOCK, PENDING, VIEW } from "../../settings/devices/fixtures";
import { resetDevicesForTests, useDevices } from "../../settings/devices/store";
import { aProject } from "../../../testing/made";
import { resetMain, useMain } from "../../../main/store";
import { back, resetShell } from "../../shell/state";
import { pageComes } from "../../motion/turns";
import { setAddingDeps, useAdding } from "./adding";
import { DevicesPlace } from "./DevicesPlace";
import { fakeFilms } from "../../meeting/seats/testing/films";

vi.mock("../../../lib/api");

const ago = (h: number) => new Date(DEVICES_NOW - h * 3_600_000).toISOString();
const more: PeerView[] = Array.from({ length: 8 }, (_, i) => ({ peer_id: `dev_more_${i}`, name: `Room ${i}`, kind: "pc", grants: ["chat"], created: ago(900), expires: null, last_seen: ago(i * 30), presence: i % 2 ? "asleep" : "online" }));

const open = (view: DevicesView) => {
  useDevices.setState({ view, load: async () => undefined });
  return render(<DevicesPlace />);
};
const line = () => within(screen.getByRole("list", { name: "Your devices" })).getAllByRole("button");
const focused = () => (document.activeElement as HTMLElement).dataset.key;

beforeEach(() => {
  vi.useFakeTimers({ now: DEVICES_NOW, toFake: ["Date"] });
  vi.mocked(api.deviceApps).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  useAdding.setState({ left: null });
  setAddingDeps({});
  resetDevicesForTests();
  resetShell();
  localStorage.clear();
  vi.useRealTimers();
});

it("hides no device: with fourteen, each has its shape on the line", () => {
  open({ ...VIEW, peers: [...VIEW.peers, ...more].slice(0, 12), pending: [PENDING] });
  const all = line();
  expect(all).toHaveLength(14 + 2); // and the two that can be added
  for (const one of all) {
    expect(one.querySelector("svg")).not.toBeNull();
    const pic = one.querySelector<HTMLElement>(".lm-dl-pic")!;
    expect(parseFloat(pic.style.inlineSize)).toBeGreaterThan(8);
    expect(parseFloat(pic.style.blockSize)).toBeGreaterThan(8);
  }
});

// before the tests that go back: the window's own way back comes late, and would close what is opened here
it("says of a computer that may work here for which projects, as a heading and a sentence", async () => {
  const pc: PeerView = { ...more[0]!, grants: ["chat", "work"] };
  vi.mocked(api.isNotBuilt).mockReturnValue(false);
  vi.mocked(api.helping).mockResolvedValue({ helpers: [{ device: pc.peer_id, name: pc.name, agreed: true }], workers: 1 });
  useMain.setState({ spaces: [aProject({ id: "spc_shop", name: "Shop", life: "open" })] });
  open({ ...VIEW, peers: [pc, more[1]!] });
  fireEvent.click(line().find((b) => b.dataset.key === pc.peer_id)!);
  await act(async () => undefined);
  const said = screen.getByRole("heading", { name: "May send work for" });
  expect(said.nextElementSibling?.tagName).toBe("P");
  await waitFor(() => expect(said.nextElementSibling?.textContent).toBe("Shop"));
  // what belongs in a list of terms has no list here
  expect(document.querySelector(".lm-dl-fact :is(dt, dd)")).toBeNull();
  resetMain();
});

it("is one stop for Tab; the arrows go along the line, Enter's press opens, and Escape comes back to it", async () => {
  open(VIEW);
  expect(line().filter((b) => b.tabIndex === 0)).toHaveLength(1);
  act(() => line().find((b) => b.tabIndex === 0)!.focus());
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  const first = focused();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  const second = focused();
  expect(second).not.toBe(first);
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(focused()).toBe(first);
  fireEvent.keyDown(document.activeElement!, { key: "End" });
  expect(focused()).toMatch(/^add\./);

  act(() => document.querySelector<HTMLElement>(`[data-key="${second}"]`)!.focus());
  fireEvent.click(document.activeElement!);
  expect(screen.getByRole("button", { name: "All devices" })).toBeTruthy();
  act(() => void back());
  expect(screen.queryByRole("button", { name: "All devices" })).toBeNull();
  await waitFor(() => expect(focused()).toBe(second));
});

it("asks for its devices anew once the page stands, and shows those it has until then", async () => {
  vi.mocked(api.devices).mockClear();
  vi.mocked(api.devices).mockResolvedValue(VIEW);
  pageComes(9);
  open(VIEW);
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  expect(api.devices).not.toHaveBeenCalled();
  expect(line().length).toBeGreaterThan(2);
  await act(async () => pageComes(0));
  await waitFor(() => expect(api.devices).toHaveBeenCalledTimes(1));
});

it("says on the first view that a set-up came to nothing, why, and the ways on", () => {
  setAddingDeps({ open: async () => ({}), stream: async () => undefined });
  localStorage.clear();
  open({ ...EMPTY_VIEW, setup: { phase: "failed", why: "Windows said no.", why_code: null } } as DevicesView);
  expect(screen.getByText("Windows said no.")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("The new device could not be set up.");
  expect(document.querySelectorAll('[data-look="stopped"]').length).toBeGreaterThan(0);
});

it("does it by hand from there, and gives the keyboard back to the device that was being added", async () => {
  useAdding.setState({ left: { kind: "phone", failure: { by: "refused", words: "She did not answer." } } });
  useDevices.setState({ openPairing: async () => undefined } as never);
  open(EMPTY_VIEW);
  expect(screen.getByText("She did not answer.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Do it by hand" }));
  expect(useAdding.getState()).toMatchObject({ kind: "phone", byHand: true });
  act(() => void back());
  await waitFor(() => expect(focused()).toBe("add.phone"));
});

it("asks who else is near only where one of them can be picked, a step before the form", async () => {
  vi.mocked(api.devices).mockResolvedValue(VIEW);
  vi.mocked(api.overlayPeers).mockResolvedValue({ ok: true, state: "up", self_ip: null, peers: [{ name: "attic", ip: "100.64.0.7", os: "windows", online: true }], showing: 1, total: 1, footer: "" });
  useAdding.setState({ left: { kind: "pc", failure: { by: "refused", words: "She did not answer." } } });
  open(VIEW);
  await act(async () => new Promise((r) => setTimeout(r, 0))); // an ask goes out a moment after the hold
  expect(api.overlayPeers).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Do it by hand" }));
  await waitFor(() => expect(api.overlayPeers).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "The other one" }));
  expect(screen.getByRole("button", { name: "attic" })).toBeTruthy();
});

describe("another computer, the short way", () => {
  const alone: DevicesView = { ...EMPTY_VIEW, overlay: { state: "up" } };
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("asks it at one press on the first view, without her and without a code", () => {
    const [connect, begins] = [vi.fn(async () => undefined), vi.fn(async () => ({}))];
    setAddingDeps({ open: begins });
    useDevices.setState({ connect });
    open(alone);
    press("Connect your other computer");
    expect(connect).toHaveBeenCalledTimes(1);
    expect(useAdding.getState()).toMatchObject({ kind: "pc", connecting: true, byHand: false });
    expect(begins).not.toHaveBeenCalled();
  });

  it("has her set the private network up where there is none, in place", async () => {
    const [connect, begins] = [vi.fn(async () => undefined), vi.fn(async () => ({}))];
    setAddingDeps({ open: begins, stream: async () => undefined });
    useDevices.setState({ connect });
    open(EMPTY_VIEW);
    press("Connect your other computer");
    expect(connect).not.toHaveBeenCalled();
    await act(async () => press("Set up with Athena"));
    expect(begins).toHaveBeenCalledTimes(1);
  });

  it("leads to the code, which is folded until then", () => {
    open(alone);
    fireEvent.click(line().find((b) => b.dataset.key === "add.pc")!);
    expect(screen.queryByText("Which of the two shows the code?")).toBeNull();
    press("Do it with a code instead");
    expect(screen.getByText("Which of the two shows the code?")).toBeTruthy();
  });

  it("can be told to stop, on the first view as well as beside the computer", () => {
    const stopConnecting = vi.fn(async () => undefined);
    useDevices.setState({ stopConnecting });
    open({ ...alone, connect: connecting("asking") });
    expect(screen.getByText("Asking Laptop…")).toBeTruthy();
    press("Stop asking");
    fireEvent.click(line().find((b) => b.dataset.key === "add.pc")!);
    press("Stop asking");
    expect(stopConnecting).toHaveBeenCalledTimes(2);
  });

  it("is approved here in the same place once the other one said yes, and may still be stopped", () => {
    open({ ...alone, connect: connecting("waiting_there") });
    fireEvent.click(line().find((b) => b.dataset.key === "add.pc")!);
    act(() => useDevices.setState({ view: { ...alone, connect: connecting("waiting_here"), pending: [{ ...KNOCK, pair_back: true }] } }));
    expect(screen.getByText("Laptop said yes. Approve it here too.")).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Stop asking" })).toBeTruthy();
  });

  it("goes on to the check once it is connected, and shows what works", () => {
    const check = vi.fn(async () => undefined);
    useDevices.setState({ check });
    open(alone);
    fireEvent.click(line().find((b) => b.dataset.key === "add.pc")!);
    const laptop = VIEW.peers[0]!;
    act(() => useDevices.setState({ view: { ...alone, peers: [laptop], connect: connecting("connected", { peer_id: laptop.peer_id }) } }));
    expect(screen.getByText("Connected to Laptop")).toBeTruthy();
    press("Check the connection");
    expect(check).toHaveBeenCalledWith(laptop.peer_id);
    act(() => useDevices.setState({ checks: { [laptop.peer_id]: CHECKED } }));
    expect(within(screen.getByRole("list", { name: "What works with Laptop" })).getAllByRole("listitem")).toHaveLength(7);
  });
});

it("tries a connected computer from its own view: what was found stands in the place of the facts, and gives way again", () => {
  const check = vi.fn(async () => undefined);
  const laptop = VIEW.peers[0]!;
  useDevices.setState({ check, checks: { [laptop.peer_id]: CHECKED } });
  open(VIEW);
  fireEvent.click(line().find((b) => b.dataset.key === laptop.peer_id)!);
  expect(screen.getByRole("heading", { name: "Room for work" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Check the connection" }));
  expect(check).toHaveBeenCalledWith(laptop.peer_id);
  expect(screen.getByRole("list", { name: "What works with Laptop" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Room for work" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Back to what it may do" }));
  expect(screen.getByRole("heading", { name: "Room for work" })).toBeTruthy();
});

it("says beside a connected computer that it runs an older Athena", () => {
  const old = { ...VIEW.peers[0]!, wire: undefined };
  open({ ...VIEW, peers: [old] });
  fireEvent.click(line().find((b) => b.dataset.key === old.peer_id)!);
  expect(screen.getByText(/^Laptop runs an older Athena/)).toBeTruthy();
});

it("is drawn again when it would say something else, not for every reading of the processor or hello", () => {
  let hello = 0;
  const reading = (of: Partial<Vitals>): DevicesView => ({ ...VIEW, peers: VIEW.peers.map((p) => ({ ...p, link: { state: "online", since: null, evidence: { hello_at: (hello += 1) } } })), self: { ...VIEW.self, vitals: { at: "2026-10-24T12:00:00Z", cpu_pct: 10, cores: 8, ram_total_mb: 16_000, ram_free_mb: 8000, ram_pct: 50, gpus: null, power: "mains", battery_pct: null, disk_free_mb: 9000, room: "ok", slots: 3, held: null, runs: null, sleep: null, ...of } } });
  const drawn = vi.fn();
  useDevices.setState({ view: reading({}), load: async () => undefined });
  render(
    <Profiler id="page" onRender={drawn}>
      <DevicesPlace />
    </Profiler>,
  );
  drawn.mockClear();
  act(() => useDevices.setState({ view: reading({ at: "2026-10-24T12:00:05Z", cpu_pct: 34, ram_pct: 51 }) }));
  expect(drawn).not.toHaveBeenCalled();
  act(() => useDevices.setState({ view: reading({ room: "full", slots: 0 }) }));
  expect(drawn).toHaveBeenCalled();
});

it("shows what she is made of or she herself, as the switch says, and remembers it", async () => {
  const films = fakeFilms();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob()));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:her", revokeObjectURL: () => undefined }));
  open(VIEW);
  const looks = within(screen.getByRole("group", { name: "Two looks to try" }));
  const pressed = () => looks.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
  expect(pressed()).toEqual(["What she is made of"]);
  expect(document.querySelector(".lm-dl-flock")).toBeTruthy();
  expect(films.asked).toEqual([]);

  fireEvent.click(looks.getByRole("button", { name: "Athena" }));
  await waitFor(() => expect(document.querySelector('.lm-dl-dev[data-look="lit"] image')?.getAttribute("href")).toBe("blob:her"));
  expect(document.querySelector(".lm-dl-flock")).toBeNull();
  expect(films.asked).toHaveLength(1); // one picture for all of them
  expect(Object.values({ ...localStorage })).toContain("her");
  // the threads and what waits say the same in both
  expect(document.querySelectorAll(".lm-dl-threads [data-look]").length).toBeGreaterThan(0);

  fireEvent.click(looks.getByRole("button", { name: "What she is made of" }));
  expect(document.querySelector("image")).toBeNull();
  expect(document.querySelector(".lm-dl-flock")).toBeTruthy();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
