import { act, cleanup, fireEvent, render as mount, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { useMain } from "../../../main/store";
import { back, resetShell, useLayers } from "../../shell/state";
import { useDeviceApps } from "./apps";
import { DEVICES_NOW, EMPTY_VIEW, PC_WINDOW, PENDING, PHONE_WINDOW, VIEW, armed, model } from "./fixtures";
import { DevicesDetail, SELF, devicesItem, devicesStanding, type DevicesOpening } from "./item";
import { groupCode, joinPicks, wizardStep } from "./pairing";
import type { DevicesModel } from "./parts";

const html = (m: DevicesModel, opening?: DevicesOpening) => renderToStaticMarkup(<DevicesDetail model={m} opening={opening} />);
const count = (h: string, needle: string) => h.split(needle).length - 1;
const withPending = { ...VIEW, pending: [PENDING] };
const glance = (m: DevicesModel) => renderToStaticMarkup(<>{devicesItem(m, false).glance}</>);

vi.mock("../../../lib/api");

beforeEach(() => {
  vi.mocked(api.deviceApps).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  resetShell();
  useDeviceApps.getState().reset();
  vi.resetAllMocks();
});

it("leads to the page of the devices", () => {
  mount(<DevicesDetail model={model()} />);
  fireEvent.click(screen.getByRole("button", { name: "Open Devices" }));
  expect(useMain.getState().route).toEqual({ view: "devices" });
});

describe("the item", () => {
  it("is reading, then could not read, as two different facts, with a retry", () => {
    expect(devicesItem(model({}, null), false).state).toBe("loading");
    const load = vi.fn(async () => {});
    const failed = devicesItem(model({ problem: "The daemon did not answer." }, null, { load }), false);
    expect(failed.state).toBe("error");
    expect(failed.problem).toBe("The daemon did not answer.");
    failed.retry!();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps what it read when a later read fails, and says it may be out of date", () => {
    expect(devicesItem(model({ problem: "The daemon did not answer." }), false).state).toBe("partial");
  });

  it("is empty at a glance with only this computer, and opens on its controls all the same", () => {
    const alone = devicesItem(model({}, EMPTY_VIEW), false);
    expect(alone.state).toBe("empty");
    expect(alone.empty).toContain("Only this computer so far");
    expect(devicesItem(model({}, EMPTY_VIEW), true).state).toBe("ready");
  });

  it("stands as needing the person while a request waits or a peer was removed there", () => {
    expect(devicesStanding(model({}, null))).toBe("unknown");
    expect(devicesStanding(model({}, EMPTY_VIEW))).toBe("todo");
    expect(devicesStanding(model({}, { ...VIEW, peers: VIEW.peers.slice(0, 4) }))).toBe("done");
    expect(devicesStanding(model())).toBe("missing");
    const waiting = devicesItem(model({}, { ...VIEW, peers: VIEW.peers.slice(0, 1), pending: [PENDING] }), false);
    expect(waiting.standing).toBe("missing");
    expect(waiting.word).toBe("1 waiting for you");
  });

  it("names this computer at a glance and counts the rest", () => {
    const h = glance(model({}, withPending));
    expect(h).toContain("Study PC");
    expect(h).toContain("5 paired devices · 1 waiting for you · 1 asked to join");
    expect(h.match(/class="lm-st-mark[ "]/g)).toHaveLength(6);
  });
});

describe("the list", () => {
  it("puts this computer first, then the paired devices in the order they were paired, then this computer's asks", () => {
    const h = html(model());
    const keys = [...h.matchAll(/data-key="([^"]+)"/g)].map((m) => m[1]);
    expect(keys).toEqual([SELF, "dev_0000000000a2", "dev_0000000000a3", "dev_0000000000a4", "dev_0000000000a5", "dev_0000000000a6", "pair_0000000000e1"]);
    expect(h).toContain(">This computer<");
  });

  it("says how each device stands, each presence once; a phone, never probed, says when it was seen", () => {
    const h = html(model());
    for (const word of [">Online<", ">Asleep<", ">Out of reach<", ">Removed there<"]) expect(count(h, word), word).toBe(1);
    expect(h).toContain("Asleep · seen 2 h ago");
    expect(h).toContain("Out of reach · seen 2 days ago");
    expect(h).toContain("Phone · Not seen yet");
    expect(h).toContain("Asked to join it");
  });

  it("alone: this computer and one sentence inviting to pair", () => {
    const h = html(model({}, EMPTY_VIEW));
    expect(count(h, 'class="lm-st-item"')).toBe(1);
    expect(h).toContain("Only this computer so far. Add your phone or another computer");
    expect(h).toContain("Add a phone");
    expect(h).toContain("Add a computer");
  });

  it("is never the phone's pairing address while pairing is closed, even with a window open", () => {
    const h = html(model({ opened: { phone: PHONE_WINDOW } }, { ...VIEW, beacon: { on: true, url: "http://100.64.0.7:17491/m/" } }));
    expect(h).not.toContain("claim=");
    expect(h).not.toContain("7Q4");
  });

  it("is not drawn before the list was read", () => {
    expect(html(model({}, null))).toBe("");
  });
});

describe("a row's details", () => {
  it("for a computer: kind, presence, last seen, grants and Revoke; no message box without a way to send", () => {
    const h = html(model(), { selected: "dev_0000000000a2" });
    expect(h).toContain('aria-expanded="true"');
    expect(h).toContain(">Computer<");
    expect(h).toContain("changed 1 min ago");
    expect(h).toContain("2 min ago");
    expect(h).toContain("talk to Athena here, answer approvals, share memory");
    expect(h).toContain("No vitals yet");
    expect(h).not.toContain("Send a message");
  });

  it("for a phone: never probed", () => {
    const h = html(model(), { selected: "dev_0000000000a3" });
    expect(h).toContain("Not probed (a phone)");
    expect(h).toContain(">never<");
  });

  it("names the mend for a peer the other side removed", () => {
    expect(html(model(), { selected: "dev_0000000000a6" })).toContain("That computer no longer lists this one. Revoke it here, then pair it again.");
  });

  it("for this computer: its name to rename, the private network, and the phone's switch", () => {
    const off = html(model({}, EMPTY_VIEW), { selected: SELF });
    expect(off).toContain("Its name");
    expect(off).toContain(">Rename<");
    expect(off).toContain(">Not set up<");
    expect(off).toContain('role="switch" aria-checked="false"');
    const on = html(model({}, { ...VIEW, beacon: { on: true, url: null } }), { selected: SELF });
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain("100.64.0.7:17491");
  });

  it("for this computer's own ask: where it stands", () => {
    const h = html(model(), { selected: "pair_0000000000e1" });
    expect(h).toContain("Where it stands");
    expect(count(h, "waiting for the person there to approve")).toBe(2);
  });

  it("opens nothing for a row that went away", () => {
    expect(html(model(), { selected: "dev_gone" })).not.toContain('aria-expanded="true"');
  });
});

describe("a request waiting here", () => {
  it("names the address, says what approving replaces, and cannot be approved in its first moment", () => {
    const fresh = html(model({}, withPending));
    expect(fresh).toContain("Waiting for you");
    expect(fresh).toContain("Kitchen phone asks to be let in");
    expect(fresh).toContain("Asking from 100.64.0.21");
    expect(fresh).toContain("Approve wakes in a moment");
    expect(fresh).not.toContain('data-armed=""');
    const ready = html(armed());
    expect(ready).toContain('data-armed=""');
    expect(ready).not.toContain("Approve wakes in a moment");
    // Only what was asked, each ticked: grants narrow, never widen.
    expect(ready.match(/role="checkbox" aria-checked="true"/g)).toHaveLength(2);
    expect(ready).not.toContain(">share memory<");
    const replacing = { ...withPending, pending: [{ ...PENDING, replaces: { peer_id: "dev_0000000000a2", name: "Laptop" } }] };
    expect(html(model({}, replacing))).toContain("Approving replaces your paired device Laptop");
  });
});

describe("pairing a phone", () => {
  it("draws the QR, the code beside it, the address once, and nothing secret in a name", () => {
    const h = html(model({ opened: { phone: PHONE_WINDOW } }), { wizard: "phone" });
    expect(h).toContain('data-step="code"');
    expect(h).toContain('<svg class="lm-dv-qr"');
    expect(h).toContain("7Q4-K2P");
    expect(h).toContain("4:00 left");
    expect(count(h, PHONE_WINDOW.url!)).toBe(1);
    expect(h).toContain(`<code class="lm-st-mono">${PHONE_WINDOW.url}</code>`);
    for (const m of h.matchAll(/(title|aria-label|aria-description|alt)="([^"]*)"/g)) expect(m[2], m[0]).not.toContain("claim=");
  });

  it("shows the code alone when the encoder cannot draw the address", () => {
    const phone = { ...PHONE_WINDOW, url: `http://100.64.0.7:17491/m/#claim=${"x".repeat(300)}` };
    const h = html(model({ opened: { phone } }), { wizard: "phone" });
    expect(h).not.toContain('<svg class="lm-dv-qr"');
    expect(h).toContain('<span class="lm-dv-lens__code">7Q4-K2P</span>');
    expect(h).toContain("The picture cannot be drawn here");
  });

  it("greys out when the window ran out, and offers a new code and nothing of the old one", () => {
    const phone = { ...PHONE_WINDOW, expires_at: new Date(DEVICES_NOW - 1000).toISOString() };
    const h = html(model({ opened: { phone } }), { wizard: "phone" });
    expect(h).toContain('data-expired=""');
    expect(h).toContain("This code ran out.");
    expect(h).toContain(">New code<");
    expect(h).not.toContain("claim=");
    expect(h).not.toContain('<svg class="lm-dv-qr"');
    expect(h).not.toContain("7Q4-K2P");
  });

  it("offers to show a code when none is open (after a reload, say)", () => {
    const h = html(model({}, EMPTY_VIEW), { wizard: "phone" });
    expect(h).toContain(">Show a code<");
    expect(h).not.toContain('<svg class="lm-dv-qr"');
  });

  it("says why there is no address when the listener cannot bind", () => {
    const phone = { ...PHONE_WINDOW, url: null };
    const h = html(model({ opened: { phone } }), { wizard: "phone" });
    expect(h).toContain("cannot listen for the phone");
    expect(h).toContain("7Q4-K2P");
  });

  it("moves on to Approve by itself when the phone asks", () => {
    const requested = { ...PENDING, pairing_id: PHONE_WINDOW.pairing_id };
    const m = model({ opened: { phone: PHONE_WINDOW }, seenAt: { [requested.pairing_id]: DEVICES_NOW - 5000 } }, { ...VIEW, pending: [requested] });
    const h = html(m, { wizard: "phone" });
    expect(h).toContain('data-step="approve"');
    expect(h).toContain("Kitchen phone wants to join");
    expect(h).toContain('data-armed=""');
  });
});

describe("pairing a computer", () => {
  it("starts with the choice of which side shows the code", () => {
    const h = html(model(), { wizard: "pc" });
    expect(h).toContain('data-step="choose"');
    expect(h).toContain("Show a code on this PC");
    expect(h).toContain("Join another PC");
  });

  it("shows this computer's code and address, with the same ring", () => {
    const h = html(model({ opened: { pc: PC_WINDOW } }), { wizard: "pc", branch: "show" });
    expect(h).toContain('data-step="code"');
    expect(h).toContain("M7K-Q2X");
    expect(h).toContain("100.64.0.7");
    expect(h).toContain('stroke-dasharray="80.00 100"');
    expect(h).toContain("open Settings, then Devices");
  });

  it("joins: the private network's computers to pick from, phones and offline ones left out", () => {
    const overlay = {
      ok: true,
      state: "up" as const,
      self_ip: "100.64.0.9",
      peers: [
        { name: "study", ip: "100.101.7.8", os: "windows", online: true },
        { name: "pixel", ip: "100.101.7.9", os: "android", online: true },
        { name: "attic", ip: "100.101.7.10", os: "linux", online: false },
      ],
      showing: 3,
      total: 25,
      footer: "(showing 3 of 25)",
    };
    const h = html(model({ overlay }, EMPTY_VIEW), { wizard: "pc", branch: "join" });
    expect(h).toContain('data-step="join"');
    expect(h).toContain(">study<");
    expect(h).toContain("100.101.7.8");
    expect(h).not.toContain("pixel");
    expect(h).not.toContain("attic");
    expect(h).toContain("(showing 3 of 25)");
    expect(h).toContain(">Ask to join<");
    expect(html(model({}, EMPTY_VIEW), { wizard: "pc", branch: "join" })).not.toContain("lm-dv-picks");
    expect(joinPicks(null)).toEqual({ rows: [], footer: "" });
  });

  it("moves on to Approve when the computer it joined asks back", () => {
    const back = { ...PENDING, pairing_id: "pair_0000000000f9", name: "Office PC", kind: "pc" as const, pair_back: true };
    const h = html(model({}, { ...VIEW, pending: [back] }), { wizard: "pc", branch: "join" });
    expect(h).toContain('data-step="approve"');
    expect(h).toContain("Office PC, which this computer joined, asks to be let in here too");
  });
});

describe("the step is read from the mirror", () => {
  it("is Done once the answered request has left the list", () => {
    const requested = { ...PENDING, pairing_id: PHONE_WINDOW.pairing_id };
    const { state } = model({ opened: { phone: PHONE_WINDOW } }, { ...VIEW, pending: [requested] });
    const answered = { pairingId: requested.pairing_id, name: "Kitchen phone", choice: "approve" as const };
    expect(wizardStep("phone", null, state, answered).step).toBe("approve");
    const gone = { ...state, view: { ...state.view!, pending: [] } };
    expect(wizardStep("phone", null, gone, answered)).toEqual({ step: "done", pending: null });
    expect(wizardStep("phone", null, gone, null).step).toBe("code");
  });

  it("reads a code as two halves, and leaves anything else as it is", () => {
    expect(groupCode("7Q4K2P")).toBe("7Q4-K2P");
    expect(groupCode("7Q4-K2P")).toBe("7Q4-K2P");
  });
});

describe("memory replication lines", () => {
  const withMemory = (memory: NonNullable<(typeof VIEW)["peers"][number]["memory"]>) => ({
    ...VIEW,
    peers: VIEW.peers.map((p) => (p.peer_id === "dev_0000000000a2" ? { ...p, memory } : p)),
  });
  const synced = { last_pull_at: new Date(DEVICES_NOW - 60_000).toISOString(), pulled: 3, conflicts: 0, deferred: 0, state: "ok" as const };

  it("says how many came across and when, in the details, and when it synced on the row", () => {
    const h = html(model({}, withMemory(synced)), { selected: "dev_0000000000a2" });
    expect(h).toContain(">Memory<");
    expect(h).toContain("in step, 3 memories pulled, last 1 min ago");
    expect(h).toContain("Memory synced 1 min ago");
  });

  it("names conflicts and what waits", () => {
    const h = html(model({}, withMemory({ ...synced, pulled: 1, conflicts: 2, deferred: 1 })), { selected: "dev_0000000000a2" });
    expect(h).toContain("1 memory pulled");
    expect(h).toContain("1 waiting");
    expect(h).toContain("2 conflicts kept for a look (the local memory stays)");
  });

  it("puts a refusal in plain words", () => {
    for (const [state, words] of [
      ["not_shared", "not shared by that computer"],
      ["removed_there", "removed there"],
      ["unreachable", "could not reach it"],
    ] as const) {
      const h = html(model({}, withMemory({ ...synced, state })), { selected: "dev_0000000000a2" });
      expect(h, state).toContain(`${words}, 3 memories pulled`);
      expect(h, state).toContain(`Memory: ${words}`);
    }
  });

  it("says nothing before the first pull and nothing for a phone", () => {
    expect(html(model(), { selected: "dev_0000000000a3" })).not.toContain("Memory");
    expect(html(model(), { selected: "dev_0000000000a2" })).not.toContain(">Memory<");
  });
});

describe("driven", () => {
  const press = (el: Element) => act(() => void fireEvent.click(el));
  const addPhone = () => screen.getByRole("button", { name: /^Add a phone/ });
  const addPc = () => screen.getByRole("button", { name: /^Add a computer/ });
  const steps = () => document.querySelector<HTMLElement>(".lm-dv-steps");

  it("Add a phone opens its steps and asks for a window; Close folds them back, the focus on the choice", () => {
    const openPairing = vi.fn(async () => {});
    mount(<DevicesDetail model={model({}, EMPTY_VIEW, { openPairing })} />);
    press(addPhone());
    expect(openPairing).toHaveBeenCalledWith("phone");
    expect(steps()).not.toBeNull();
    expect(document.activeElement?.tagName).toBe("H4");
    press(within(steps()!).getByRole("button", { name: "Close" }));
    expect(steps()).toBeNull();
    expect(document.activeElement).toBe(addPhone());
  });

  it("Escape folds the steps before it closes the item", () => {
    mount(<DevicesDetail model={model({}, EMPTY_VIEW)} />);
    useLayers.setState({ focused: "devices" });
    press(addPc());
    expect(steps()).not.toBeNull();
    act(() => void back());
    expect(steps()).toBeNull();
    expect(useLayers.getState().focused).toBe("devices");
    expect(document.activeElement).toBe(addPc());
    act(() => void back());
    expect(useLayers.getState().focused).toBeNull();
  });

  it("does not mint a second window while the first is live", () => {
    const openPairing = vi.fn(async () => {});
    const phone = { ...PHONE_WINDOW, expires_at: "2999-01-01T00:00:00Z" };
    mount(<DevicesDetail model={model({ opened: { phone } }, EMPTY_VIEW, { openPairing })} />);
    press(addPhone());
    expect(openPairing).not.toHaveBeenCalled();
    expect(document.querySelector("svg.lm-dv-qr")).not.toBeNull();
  });

  it("a computer's choice to show a code asks for a window", () => {
    const openPairing = vi.fn(async () => {});
    mount(<DevicesDetail model={model({}, VIEW, { openPairing })} />);
    press(addPc());
    press(screen.getByRole("button", { name: /Show a code on this PC/ }));
    expect(openPairing).toHaveBeenCalledWith("pc");
  });

  it("approving in the steps moves them to Done once the request leaves the list", () => {
    const requested = { ...PENDING, pairing_id: PHONE_WINDOW.pairing_id };
    const answer = vi.fn(async () => {});
    const base = model({ opened: { phone: PHONE_WINDOW }, seenAt: { [requested.pairing_id]: DEVICES_NOW - 5000 } }, { ...VIEW, pending: [requested] }, { answer });
    const view = mount(<DevicesDetail model={base} />);
    press(addPhone());
    press(within(steps()!).getByRole("button", { name: "Approve" }));
    expect(answer).toHaveBeenCalledWith(requested.pairing_id, "approve");
    view.rerender(<DevicesDetail model={{ ...base, state: { ...base.state, view: { ...VIEW, pending: [] } } }} />);
    expect(steps()!.getAttribute("data-step")).toBe("done");
    expect(steps()!.querySelector("h4")!.textContent).toBe("Kitchen phone is in");
  });

  it("an approval the daemon refused is titled as not let in, as its body says", () => {
    const requested = { ...PENDING, pairing_id: PHONE_WINDOW.pairing_id };
    const base = model({ opened: { phone: PHONE_WINDOW }, seenAt: { [requested.pairing_id]: DEVICES_NOW - 5000 } }, { ...VIEW, pending: [requested] });
    const view = mount(<DevicesDetail model={base} />);
    press(addPhone());
    press(within(steps()!).getByRole("button", { name: "Approve" }));
    const errors = { [requested.pairing_id]: "The request ran out before it was answered." };
    view.rerender(<DevicesDetail model={{ ...base, state: { ...base.state, errors, view: { ...VIEW, pending: [] } } }} />);
    expect(steps()!.textContent).toContain("Nothing was let in.");
    expect(steps()!.textContent).toContain("The request ran out before it was answered.");
    expect(steps()!.querySelector("h4")!.textContent).toBe("Kitchen phone was not let in");
  });

  it("a refused rename keeps the name the person typed, and Rename waits while one is out", () => {
    const rename = vi.fn(async () => {});
    const base = model({}, VIEW, { rename });
    const view = mount(<DevicesDetail model={base} />);
    press(screen.getByRole("button", { name: "Show Study PC's details" }));
    const input = () => document.querySelector<HTMLInputElement>("#lm-dv-name")!;
    fireEvent.change(input(), { target: { value: "Attic PC" } });
    const button = () => screen.getByRole("button", { name: "Rename" }) as HTMLButtonElement;
    press(button());
    expect(rename).toHaveBeenCalledWith("Attic PC");
    view.rerender(<DevicesDetail model={{ ...base, state: { ...base.state, busy: { rename: true } } }} />);
    expect(button().disabled).toBe(true);
    view.rerender(<DevicesDetail model={{ ...base, state: { ...base.state, busy: {}, errors: { rename: "A name is at most 40 characters." } } }} />);
    expect(input().value).toBe("Attic PC");
    expect(document.body.textContent).toContain("A name is at most 40 characters.");
    const named = { ...VIEW, self: { ...VIEW.self, name: "Attic PC" } };
    view.rerender(<DevicesDetail model={{ ...base, state: { ...base.state, errors: {}, view: named } }} />);
    expect(input().value).toBe("Attic PC");
    expect(button().disabled).toBe(true);
  });

  it("a refused join keeps the code that was typed, and Ask to join waits while one is out", () => {
    const join = vi.fn(async () => {});
    const base = model({}, EMPTY_VIEW, { join });
    const opening = { wizard: "pc" as const, branch: "join" as const };
    const view = mount(<DevicesDetail model={base} opening={opening} />);
    const [address, code] = [...document.querySelectorAll<HTMLInputElement>(".lm-dv-join input")];
    fireEvent.change(address!, { target: { value: "100.64.0.7" } });
    fireEvent.change(code!, { target: { value: "123456" } });
    const ask = () => screen.getByRole("button", { name: "Ask to join" }) as HTMLButtonElement;
    press(ask());
    expect(join).toHaveBeenCalledWith("100.64.0.7", "123456");
    const show = (state: Partial<DevicesModel["state"]>) => view.rerender(<DevicesDetail model={{ ...base, state: { ...base.state, ...state } }} opening={opening} />);
    show({ busy: { join: true } });
    expect(ask().disabled).toBe(true);
    show({ busy: {}, errors: { join: "That code is not right." } });
    const values = () => [...document.querySelectorAll<HTMLInputElement>(".lm-dv-join input")].map((i) => i.value);
    expect(values()).toEqual(["100.64.0.7", "123456"]);
    expect(document.body.textContent).toContain("That code is not right.");
    show({ busy: {}, errors: {} });
    press(ask());
    show({ busy: { join: true } });
    show({ busy: {}, errors: {} });
    expect(values()).toEqual(["100.64.0.7", ""]);
  });

  it("a row opens its details and a second press closes them", () => {
    mount(<DevicesDetail model={model()} />);
    press(screen.getByRole("button", { name: "Show Laptop's details" }));
    expect(screen.getByRole("button", { name: "Hide Laptop's details" }).getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("Last seen");
    press(screen.getByRole("button", { name: "Hide Laptop's details" }));
    expect(document.body.textContent).not.toContain("Last seen");
  });

  it("revoke asks first, then reaches the store's act; decline acts at once", () => {
    const revoke = vi.fn(async () => {});
    const answer = vi.fn(async () => {});
    mount(<DevicesDetail model={model({}, withPending, { revoke, answer })} />);
    const laptop = document.querySelector<HTMLElement>('[data-key="dev_0000000000a2"]')!;
    press(within(laptop).getByRole("button", { name: "Revoke" }));
    expect(revoke).not.toHaveBeenCalled();
    const ask = screen.getByRole("group", { name: "Revoke Laptop?" });
    press(within(ask).getByRole("button", { name: "Revoke it" }));
    expect(revoke).toHaveBeenCalledWith("dev_0000000000a2");
    press(screen.getByRole("button", { name: "Decline" }));
    expect(answer).toHaveBeenCalledWith("pair_0000000000b1", "decline");
  });

  it("a refused revoke is said on its row, in the daemon's words", () => {
    mount(<DevicesDetail model={model({ errors: { dev_0000000000a2: "That device is already gone." } })} />);
    const laptop = document.querySelector<HTMLElement>('[data-key="dev_0000000000a2"]')!;
    expect(within(laptop).getByRole("alert").textContent).toContain("That device is already gone.");
  });
});
