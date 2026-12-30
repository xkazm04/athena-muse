import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import * as fleet from "../../../lib/fleet";
import type { BusEvent, DevicesView } from "../../../lib/fleet";
import { notifyAsks } from "../../../lib/notify";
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
const card = () => screen.queryByRole("complementary", { name: "A device asks for your approval" });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function open(ui = <Waiting />) {
  const drawn = render(ui);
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("the card over whatever page is open", () => {
  it("is there when the window opens after the request came: who, from where, what it may do", async () => {
    await open();
    expect(card()!.textContent).toContain("Laptop wants to connect");
    expect(card()!.textContent).toContain("Asking from 100.64.0.12.");
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
  });

  it("comes when one asks, and the figures of a computer are not read for", async () => {
    list = { ...VIEW, pending: [] };
    await open();
    expect(card()).toBeNull();
    const reads = vi.mocked(api.devices).mock.calls.length;
    await act(async () => bus!({ kind: "vitals.changed", room: null, held: null, slots: 0 }));
    expect(api.devices).toHaveBeenCalledTimes(reads);
    list = { ...VIEW, pending: [KNOCK] };
    await act(async () => bus!({ kind: "pair.requested", pending: KNOCK }));
    expect(card()).not.toBeNull();
  });

  it("reads again with each new stream, as a request may have come between two", async () => {
    list = { ...VIEW, pending: [] };
    await open();
    list = { ...VIEW, pending: [KNOCK] };
    await act(async () => again!());
    expect(card()).not.toBeNull();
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

  it("shows one, says how many more wait, and takes no focus", async () => {
    list = { ...VIEW, pending: [PENDING, KNOCK] };
    await open();
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
    expect(card()!.textContent).toContain("1 more waits after this one.");
    expect(document.activeElement).toBe(document.body);
  });

  it("gives the keyboard back to where it came from", async () => {
    const { container } = await open(
      <>
        <button type="button">The page</button>
        <Waiting />
      </>,
    );
    const page = container.querySelector("button")!;
    act(() => page.focus());
    act(() => screen.getByRole("button", { name: "Decline" }).focus());
    press("Decline");
    await wait(0);
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(page);
  });

  it("is not a second one beside a page that shows the request, and comes back when that page goes", async () => {
    const page = <PendingCard model={model({}, list)} row={KNOCK} />;
    const { rerender } = await open(
      <>
        <Waiting />
        {page}
      </>,
    );
    expect(card()).toBeNull();
    rerender(<Waiting />);
    expect(card()).not.toBeNull();
  });
});

describe("telling it while they are away", () => {
  it("tells each request once, by its name", async () => {
    await open();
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
    await open();
    expect(useDevices.getState().off).toBe(true);
    expect(fleet.followBus).not.toHaveBeenCalled();
  });

  it("one that did not answer once is followed all the same", async () => {
    vi.mocked(api.devices).mockRejectedValue(new DaemonError(0, "engine_unavailable", "gone"));
    await open();
    expect(fleet.followBus).toHaveBeenCalledTimes(1);
  });
});
