import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { EngineStatus } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { App } from "../App";
import { SKIP_KEY } from "../onboarding/FirstRun";
import { parseHash, toHash } from "../route";
import { resetMain } from "../store";
import { draftReply, forecastFor, impacts, simulate } from "./relay";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

function serviceDown() {
  vi.mocked(daemon.getConnection).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
}

function serviceUp() {
  vi.mocked(daemon.getConnection).mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
  vi.mocked(api.engine).mockResolvedValue(engine);
  vi.mocked(api.spaces).mockResolvedValue([]);
  vi.mocked(api.activeSpace).mockResolvedValue({ space_id: "" });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.ledger).mockResolvedValue({ rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } });
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.conversation).mockResolvedValue([]);
}

/** Reduced motion: the stage plays its whole script at once and a hold signs on its first frame. */
function stillMotion() {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
}

async function openAt(hash: string) {
  window.location.hash = hash;
  resetMain();
  await act(async () => {
    render(<App />);
  });
}

const question = () => screen.findByRole("heading", { name: /Can we ship 1\.0 on 18 March/ });
const dial = () => document.querySelector(".lx-pv")?.textContent;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(SKIP_KEY, "1");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Relay's model", () => {
  it("gives 18 March a one-in-four chance as planned, with the sync engine setting the date", () => {
    const f = forecastFor({});
    expect(f.trials).toBe(2000);
    expect(f.p).toBeCloseTo(0.257, 3);
    expect(f.criticality.sync).toBeGreaterThan(0.9);
  });

  it("is the same every time: a selection of levers always gives the same runs", () => {
    expect(simulate({ canary: true }).p).toBe(simulate({ canary: true }).p);
    expect(forecastFor({ canary: true })).toBe(forecastFor({ canary: true }));
  });

  it("lifts the chance with descope and freeze, and lending Diaz moves the critical path to Storage", () => {
    expect(forecastFor({ descope: true, freeze: true }).p).toBeGreaterThan(0.85);
    const lend = forecastFor({ lend: true });
    expect(lend.p).toBeLessThan(forecastFor({}).p);
    expect(lend.criticality.storage).toBeGreaterThan(0.5);
  });

  it("measures each lever on the forecast's own runs", () => {
    const imp = impacts({});
    expect(imp.descope).toBeCloseTo(forecastFor({ descope: true }).p - forecastFor({}).p, 10);
    expect(imp.lend).toBeLessThan(0);
  });

  it("drafts a reply that proposes a date and never promises an uncertain one", () => {
    const risky = draftReply(forecastFor({}));
    expect(risky).toContain("at risk");
    expect(risky).toContain("I’ll confirm on Friday 5 March");
    expect(draftReply(forecastFor({ descope: true, freeze: true }))).toContain("on track for 18 March");
  });
});

describe("the Lumen preview", () => {
  it("has its own address", () => {
    expect(parseHash("#lumen")).toEqual({ view: "lumen" });
    expect(toHash({ view: "lumen" })).toBe("#lumen");
  });

  it("opens without the service, says it is simulated, and Skip lays the whole stage out", async () => {
    serviceDown();
    await openAt("#lumen");
    await question();
    expect(screen.getByText("Simulated")).toBeTruthy();
    expect(document.querySelectorAll('.lx-panel[data-state="pending"]').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await screen.findByText(/As planned: 26% for 18 March/);
    expect(document.querySelectorAll('.lx-panel[data-state="ready"]').length).toBe(5);
    // the dial rolls up to the chance once the runs have landed
    await waitFor(() => expect(dial()).toBe("26"), { timeout: 2000 });
    expect(screen.getByRole("button", { name: "Replay" })).toBeTruthy();
    // the reply to Mara waits for a signature
    expect(screen.getByText("Reply to Mara Okafor")).toBeTruthy();
  });

  it("re-forecasts when a lever is switched, and says by how much", async () => {
    stillMotion();
    serviceDown();
    await openAt("#lumen");
    await screen.findByText(/As planned: 26% for 18 March/);
    const want = forecastFor({ descope: true });
    fireEvent.click(screen.getByRole("switch", { name: "Move conflict-resolution UI to 1.1" }));
    await screen.findByText(new RegExp(`With “descope conflict ui”, the chance of 18 March is ${Math.round(want.p * 100)}%`));
    expect(dial()).toBe(String(Math.round(want.p * 100)));
    expect(screen.getByRole("switch", { name: "Move conflict-resolution UI to 1.1" }).getAttribute("aria-checked")).toBe("true");
  });

  it("sends nothing until the reply is held to sign, then gives a receipt", async () => {
    stillMotion();
    serviceDown();
    await openAt("#lumen");
    await screen.findByText(/As planned/);
    fireEvent.click(screen.getByRole("button", { name: /Reply to Mara Okafor/ }));
    const hold = screen.getByRole("button", { name: "Hold to sign and send" });
    expect(screen.queryByText(/Queued in your outbox/)).toBeNull();
    fireEvent.pointerDown(hold);
    await screen.findByText(/Queued in your outbox on this computer\. Simulated: nothing was sent\./);
    expect(screen.getByText("Nothing waiting for you")).toBeTruthy();
  });

  it("opens from the bar's Lumen button and leaves back to where it was", async () => {
    serviceUp();
    await openAt("#projects");
    fireEvent.click(await screen.findByRole("button", { name: "Lumen" }));
    await question();
    expect(window.location.hash).toBe("#lumen");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Leave the Lumen preview" }));
    });
    expect(window.location.hash).toBe("#projects");
    expect(screen.queryByRole("heading", { name: /Can we ship 1\.0/ })).toBeNull();
  });
});
