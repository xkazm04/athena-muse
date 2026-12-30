import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { WIRE, type CheckLine, type ConnectState, type DevicesView, type OverlayState, type PeerView } from "../../../lib/fleet";
import { setLocale } from "../../locale/t";
import { resetShell } from "../../shell/state";
import { useDeviceApps } from "./apps";
import { ConnectSection } from "./Connect";
import { buildWords, connectingOf, reasonWords } from "./connecting";
import { CHECKED, connecting, EMPTY_VIEW, KNOCK, model, VIEW } from "./fixtures";
import { DevicesDetail } from "./item";
import type { DevicesModel } from "./parts";
import type { Refusal } from "./store";

vi.mock("../../../lib/api");

const PEER = VIEW.peers[0]!;
const alone: DevicesView = { ...EMPTY_VIEW, overlay: { state: "up" } };
const at = (state: ConnectState, over = {}) => ({ ...alone, connect: connecting(state, over) });
const refused = (error: Refusal["error"], choices: Refusal["choices"] = []) => ({ refusal: { error, choices } });
const draw = (view: DevicesView, state: Partial<DevicesModel["state"]> = {}, actions: Partial<DevicesModel["actions"]> = {}) => render(<ConnectSection model={model(state, view, actions)} doors={{ open: async () => ({}), hand: async () => true }} />);
const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  vi.mocked(api.deviceApps).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  resetShell();
  setLocale("en");
  useDeviceApps.getState().reset();
  vi.resetAllMocks();
});

describe("where connecting stands", () => {
  const choices = [
    { name: "Laptop", address: "100.64.0.12", online: true },
    { name: "Attic", address: "100.64.0.13", online: false },
  ];
  const STATES: [string, DevicesView, Partial<DevicesModel["state"]>, string, string[]][] = [
    ["nothing asked yet", alone, {}, "Two computers of yours, one Athena", ["Connect your other computer"]],
    ["no Tailscale", EMPTY_VIEW, {}, "Your computers have no private way to each other yet", ["Set up with Athena"]],
    ["no Tailscale, as refused", alone, refused("overlay_absent"), "Your computers have no private way to each other yet", ["Set up with Athena"]],
    ["signed out", { ...alone, overlay: { state: "logged_out" as OverlayState } }, {}, "Nobody is signed in to Tailscale here", ["Set up with Athena"]],
    ["signed out, as refused", alone, refused("overlay_logged_out"), "Nobody is signed in to Tailscale here", ["Set up with Athena"]],
    ["nobody on", alone, refused("no_other_computer"), "No other computer of yours is on", ["Try again"]],
    ["several", alone, refused("choose_computer", choices), "Which computer?", ["LaptopOn", "AtticOff right now"]],
    ["connected before", alone, refused("already_connected"), "It is connected already", ["Connect another computer"]],
    ["asking", at("asking"), {}, "Asking Laptop…", ["Stop asking"]],
    ["waiting there", at("waiting_there"), {}, "Laptop shows your request", ["Stop asking"]],
    ["waiting here", at("waiting_here"), {}, "Laptop said yes", ["Stop asking"]],
    ["declined", at("declined"), {}, "Laptop said no", ["Ask again"]],
    ["ran out", at("expired"), {}, "Nobody answered on Laptop", ["Ask again"]],
    ["older here", at("wire_mismatch", { older: "here" }), {}, "Athena on this computer is older than on Laptop", ["Ask again"]],
    ["older there", at("wire_mismatch", { older: "there" }), {}, "Athena on Laptop is older than on this computer", ["Ask again"]],
    ["older, not told which", at("wire_mismatch"), {}, "The two run different versions of Athena", ["Ask again"]],
    ["connected", { ...VIEW, connect: connecting("connected", { peer_id: PEER.peer_id }) }, {}, "Connected to Laptop", ["Check the connection"]],
  ];

  it.each(STATES)("%s: its own words, and one next step at most", (_, view, state, title, next) => {
    draw(view, state);
    expect(screen.getByText(title)).toBeTruthy();
    expect(buttons()).toEqual(next);
  });

  it("says each state in Arabic too, with none left in English", () => {
    setLocale("ar");
    for (const [name, view, state] of STATES) {
      const { title, hint } = connectingOf({ view, refusal: null, checks: {}, ...state });
      for (const words of [title, hint]) expect(words, name).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("while it asks, a refusal of before is no longer told", () => {
    draw(at("asking"), refused("no_other_computer"));
    expect(buttons()).toEqual(["Stop asking"]);
  });

  it("tells nothing of a computer that was removed since", () => {
    draw({ ...alone, connect: connecting("connected", { peer_id: PEER.peer_id }) });
    expect(buttons()).toEqual(["Connect your other computer"]);
  });

  it("asks at the press, asks the picked one, asks the same one again, and stops", () => {
    const [connect, stopConnecting] = [vi.fn(async () => {}), vi.fn(async () => {})];
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    draw(alone, {}, { connect });
    press("Connect your other computer");
    expect(connect).toHaveBeenLastCalledWith();
    cleanup();
    draw(alone, refused("choose_computer", choices), { connect });
    press(/Attic/);
    expect(connect).toHaveBeenLastCalledWith("100.64.0.13");
    cleanup();
    draw(at("declined"), {}, { connect });
    press("Ask again");
    expect(connect).toHaveBeenLastCalledWith("100.64.0.12");
    cleanup();
    draw(at("asking"), {}, { stopConnecting });
    press("Stop asking");
    expect(stopConnecting).toHaveBeenCalledTimes(1);
  });

  it("leads to her set-up where there is no private network", async () => {
    const hand = vi.fn(async () => true);
    render(<ConnectSection model={model({}, EMPTY_VIEW)} doors={{ open: async () => ({}), hand }} />);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Set up with Athena" })));
    expect(hand).toHaveBeenCalledTimes(1);
  });

  it("keeps the keyboard at the words when the pressed button goes", () => {
    const { rerender } = draw(alone);
    screen.getByRole("button").focus();
    rerender(<ConnectSection model={model({}, at("asking"))} />);
    (document.activeElement as HTMLElement).blur?.();
    rerender(<ConnectSection model={model({}, at("waiting_there"))} />);
    expect(document.activeElement?.classList.contains("lm-dv-connect")).toBe(true);
  });
});

describe("the check", () => {
  const view: DevicesView = { ...VIEW, connect: connecting("connected", { peer_id: PEER.peer_id }) };

  it("says each line in plain words, with why where it does not work, and then offers the next computer", () => {
    draw(view, { checks: { [PEER.peer_id]: CHECKED } });
    const lines = within(screen.getByRole("list", { name: "What works with Laptop" })).getAllByRole("listitem");
    expect(lines.map((l) => l.textContent)).toEqual([
      "This computer reaches LaptopWorks",
      "Laptop reaches this computerWorks",
      "Both run a version of Athena that fits the otherWorks",
      "What Athena remembers goes both waysWorks",
      "Athena there answers a message from hereAthena there did not answer in time.Does not work",
      "The apps Laptop offers can be used hereThat computer offers no app yet.Not ready yet",
      "One can work for the otherNo project lets the other computer work on it yet.Not ready yet",
    ]);
    expect(screen.getByText("4 of 7 work")).toBeTruthy();
    expect(buttons()).toEqual(["Connect another computer"]);
  });

  it("words why by its code, keeps the daemon's words for a code it does not know, and shows a note on what works", () => {
    const known = { code: "helping.off", values: {} } as CheckLine["reason_code"];
    const strange = { code: "peer.check.nobody_knows", values: {} } as CheckLine["reason_code"];
    draw(view, {
      checks: {
        [PEER.peer_id]: [
          { what: "work", state: "not_ready", reason: "plain", reason_code: known },
          { what: "apps", state: "failed", reason: "As the daemon says it.", reason_code: strange },
          { what: "build", state: "works", reason: "They differ and understand each other." },
        ],
      },
    });
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "One can work for the otherThis computer is not set up to work with other devices.Not ready yet",
      "The apps Laptop offers can be used hereAs the daemon says it.Does not work",
      "Both run a version of Athena that fits the otherThey differ and understand each other.Works",
    ]);
  });

  it("words a reason that names the computer and carries another one, in Arabic", () => {
    setLocale("ar");
    const code = { code: "devices.check.work_not_now", values: { device: "Laptop", why: { code: "helping.busy", values: {} } } } as CheckLine["reason_code"];
    const words = reasonWords({ what: "work", state: "not_ready", reason: "Laptop takes no work now.", reason_code: code })!;
    expect(words.replace(/[\u2066-\u2069]/g, "")).toBe("لا يقبل Laptop عملًا الآن: كل الوكلاء الذين يعيرهم هذا الحاسوب يعملون الآن.");
  });

  it("says that it runs, and leaves the rest of the page usable", () => {
    render(<DevicesDetail model={model({ busy: { [`check.${PEER.peer_id}`]: true } })} opening={{ selected: PEER.peer_id }} />);
    expect(screen.getByText(/^Trying what works/).getAttribute("role")).toBe("status");
    expect(screen.getAllByRole("button").filter((b) => (b as HTMLButtonElement).disabled).map((b) => b.textContent)).toEqual(["Check the connection"]);
  });

  it("is run from a computer's details as well, and never for a phone", () => {
    const check = vi.fn(async () => {});
    const { unmount } = render(<DevicesDetail model={model({}, VIEW, { check })} opening={{ selected: PEER.peer_id }} />);
    fireEvent.click(screen.getByRole("button", { name: "Check the connection" }));
    expect(check).toHaveBeenCalledWith(PEER.peer_id);
    unmount();
    render(<DevicesDetail model={model()} opening={{ selected: VIEW.peers[1]!.peer_id }} />);
    expect(screen.queryByRole("button", { name: "Check the connection" })).toBeNull();
  });
});

describe("the page of the devices", () => {
  it("has connecting first and the code below, folded", () => {
    render(<DevicesDetail model={model({}, { ...alone, pending: [KNOCK] })} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent).slice(0, 4)).toEqual(["Connect your other computer", "Waiting for you", "Your devices", "Add a device"]);
    expect(screen.getByRole("button", { name: /Add a computer with a code/ })).toBeTruthy();
    expect(screen.queryByText("Which computer shows the code?")).toBeNull();
    expect(screen.getByText("Laptop wants to connect")).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
  });
});

describe("the version of a connected computer", () => {
  const of = (over: Partial<PeerView>) => buildWords({ ...PEER, wire: undefined, ...over });

  it("is told when it is older or newer, and not when it fits or nobody knows", () => {
    expect(of({ wire: WIRE })).toBeNull();
    expect(of({})).toContain("runs an older Athena");
    expect(of({ wire: WIRE - 1 })).toContain("runs an older Athena");
    expect(of({ wire: WIRE + 1 })).toContain("runs a newer Athena");
    expect(of({ presence: "asleep", link: { state: "asleep", since: null, evidence: {} } })).toBeNull();
    expect(of({ kind: "phone" })).toBeNull();
  });

  it("is measured with the daemon's own number", () => {
    const python = readFileSync(resolve("../../src/athena/peer/registry.py"), "utf8");
    expect(/^WIRE = (\d+)$/m.exec(python)?.[1]).toBe(String(WIRE));
  });
});
