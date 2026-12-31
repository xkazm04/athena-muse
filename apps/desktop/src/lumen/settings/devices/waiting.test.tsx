import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import * as fleet from "../../../lib/fleet";
import type { BusEvent, DevicesView } from "../../../lib/fleet";
import { notifyAsks } from "../../../lib/notify";
import { Notices } from "../../notices/Notices";
import { resetNotices } from "../../notices/store";
import { resetWaitingForTests } from "./asks";
import { DEVICES_NOW, KNOCK, model, PENDING, VIEW } from "./fixtures";
import { PendingCard } from "./parts";
import { ARM_MS, resetDevicesForTests, useDevices } from "./store";
import { Waiting } from "./Waiting";

vi.mock("../../../lib/api");
vi.mock("../../../lib/notify");

let list: DevicesView;
let bus: ((event: BusEvent) => void) | null;
let again: (() => void) | undefined;
const card = () => screen.queryByRole("dialog", { name: "A device asks for your approval" });
const notices = () => [...document.querySelectorAll(".lm-nt__says")].map((x) => x.textContent);
const Both = () => (
  <>
    <Waiting />
    <Notices />
  </>
);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function start(ui = <Both />) {
  const drawn = render(ui);
  await wait(0);
  return drawn;
}
/** The notice is there, and its one way was pressed. */
async function open() {
  const drawn = await start();
  press("Look at it");
  await wait(0);
  return drawn;
}

beforeEach(() => {
  vi.useFakeTimers({ now: DEVICES_NOW });
  [list, bus] = [{ ...VIEW, pending: [KNOCK] }, null];
  vi.mocked(api.devices).mockImplementation(async () => list);
  vi.mocked(api.answerPending).mockImplementation(async () => {
    list = { ...list, pending: list.pending.slice(1) };
    return { ok: true, state: "approved", peer: null };
  });
  vi.spyOn(fleet, "followBus").mockImplementation((on, connected) => {
    [bus, again] = [on, connected];
    return () => void (bus = null);
  });
});
afterEach(() => {
  cleanup();
  resetDevicesForTests();
  resetWaitingForTests();
  resetNotices();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("the notice over whatever page is open", () => {
  it("is there when the window opens after the request came, says who and from where, and carries no yes", async () => {
    await start();
    expect(notices()[0]).toMatch(/^Laptop wants to connect.*Asking from 100\.64\.0\.12\./);
    expect(screen.queryByRole("button", { name: /Approve|Decline/ })).toBeNull();
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("comes when one asks, and the figures of a computer are not read for", async () => {
    list = { ...VIEW, pending: [] };
    await start();
    expect(notices()).toEqual([]);
    const reads = vi.mocked(api.devices).mock.calls.length;
    await act(async () => bus!({ kind: "vitals.changed", room: null, held: null, slots: 0 }));
    expect(api.devices).toHaveBeenCalledTimes(reads);
    list = { ...VIEW, pending: [KNOCK] };
    await act(async () => bus!({ kind: "pair.requested", pending: KNOCK }));
    expect(notices()).toHaveLength(1);
  });

  it("reads again with each new stream, as a request may have come between two", async () => {
    list = { ...VIEW, pending: [] };
    await start();
    list = { ...VIEW, pending: [KNOCK] };
    await act(async () => again!());
    expect(notices()).toHaveLength(1);
  });

  it("tells each that asks, stays until it is answered, and put aside it still waits", async () => {
    list = { ...VIEW, pending: [PENDING, KNOCK] };
    await start();
    expect(notices()).toHaveLength(2);
    await wait(10 * 60_000);
    expect(notices()).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Put it aside for now" })[0]!);
    expect(notices()).toHaveLength(1);
    expect(api.answerPending).not.toHaveBeenCalled();
  });

  it("is not a second one beside a page that shows the request, and comes back when that page goes", async () => {
    const page = <PendingCard model={model({}, list)} row={KNOCK} />;
    const { rerender } = await start(
      <>
        <Both />
        {page}
      </>,
    );
    expect(notices()).toEqual([]);
    rerender(<Both />);
    expect(notices()).toHaveLength(1);
  });
});

describe("the card it opens", () => {
  it("says who, from where and what it may do, and closed without an answer it waits again", async () => {
    await open();
    expect(card()!.textContent).toContain("Laptop wants to connect");
    expect(card()!.textContent).toContain("Asking from 100.64.0.12.");
    expect(within(card()!).getAllByRole("checkbox")).toHaveLength(5);
    expect(card()!.contains(document.activeElement)).toBe(true);
    expect(notices()).toEqual([]);
    fireEvent.keyDown(card()!, { key: "Escape" });
    expect(card()).toBeNull();
    expect(notices()).toHaveLength(1);
    expect(api.answerPending).not.toHaveBeenCalled();
  });

  it("wakes Approve after the delay, sends what stayed ticked, and is gone", async () => {
    await open();
    press("Approve");
    expect(api.answerPending).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "share memory" }));
    await wait(ARM_MS + 200);
    press("Approve");
    await wait(0);
    expect(api.answerPending).toHaveBeenCalledExactlyOnceWith(KNOCK.pairing_id, "approve", ["chat", "approve", "apps", "work"]);
    expect(card()).toBeNull();
  });

  it("wakes Approve anew when they come back to the window", async () => {
    await open();
    await wait(60_000);
    act(() => void window.dispatchEvent(new Event("focus")));
    press("Approve");
    await wait(0);
    expect(api.answerPending).not.toHaveBeenCalled();
    await wait(ARM_MS + 200);
    press("Approve");
    await wait(0);
    expect(api.answerPending).toHaveBeenCalledTimes(1);
  });

  it("declines at once", async () => {
    await open();
    press("Decline");
    await wait(0);
    expect(api.answerPending).toHaveBeenCalledExactlyOnceWith(KNOCK.pairing_id, "decline", null);
  });
});

describe("telling it while they are away", () => {
  it("tells each request once, by its name", async () => {
    await start();
    await act(async () => again!());
    await act(async () => bus!({ kind: "peer.changed", peer_id: null }));
    expect(notifyAsks).toHaveBeenCalledExactlyOnceWith("Laptop");
    list = { ...VIEW, pending: [KNOCK, PENDING] };
    await act(async () => again!());
    expect(vi.mocked(notifyAsks).mock.calls).toEqual([["Laptop"], ["Kitchen phone"]]);
  });
});

describe("an Athena without devices", () => {
  it("is asked once and never followed", async () => {
    vi.mocked(api.devices).mockRejectedValue(new DaemonError(404, "unknown_ref" as never, "Not Found"));
    await start();
    expect(useDevices.getState().off).toBe(true);
    expect(fleet.followBus).not.toHaveBeenCalled();
  });

  it("one that did not answer once is followed all the same", async () => {
    vi.mocked(api.devices).mockRejectedValue(new DaemonError(0, "engine_unavailable", "gone"));
    await start();
    expect(fleet.followBus).toHaveBeenCalledTimes(1);
  });
});
