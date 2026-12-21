// The early preview over a mocked Relay (ADR 0085 retired its takeover of the window; the pages track
// retires this folder). Its model and its scene are still tested here, rendered on their own.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Lumen from "./Lumen";
import { draftReply, forecastFor, impacts, simulate } from "./relay";


/** Reduced motion: the stage plays its whole script at once and a hold signs on its first frame. */
function stillMotion() {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
}

const onExit = vi.fn();

async function openPreview() {
  await act(async () => {
    render(<Lumen onExit={onExit} />);
  });
}

const question = () => screen.findByRole("heading", { name: /Can we ship 1\.0 on 18 March/ });
const dial = () => document.querySelector(".lx-pv")?.textContent;

beforeEach(() => {
  localStorage.clear();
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

describe("the early Lumen preview", () => {
  it("needs no service, says it is simulated, and Skip lays the whole stage out", async () => {
    await openPreview();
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
    await openPreview();
    await screen.findByText(/As planned: 26% for 18 March/);
    const want = forecastFor({ descope: true });
    fireEvent.click(screen.getByRole("switch", { name: "Move conflict-resolution UI to 1.1" }));
    await screen.findByText(new RegExp(`With “descope conflict ui”, the chance of 18 March is ${Math.round(want.p * 100)}%`));
    expect(dial()).toBe(String(Math.round(want.p * 100)));
    expect(screen.getByRole("switch", { name: "Move conflict-resolution UI to 1.1" }).getAttribute("aria-checked")).toBe("true");
  });

  it("sends nothing until the reply is held to sign, then gives a receipt", async () => {
    stillMotion();
    await openPreview();
    await screen.findByText(/As planned/);
    fireEvent.click(screen.getByRole("button", { name: /Reply to Mara Okafor/ }));
    const hold = screen.getByRole("button", { name: "Hold to sign and send" });
    expect(screen.queryByText(/Queued in your outbox/)).toBeNull();
    fireEvent.pointerDown(hold);
    await screen.findByText(/Queued in your outbox on this computer\. Simulated: nothing was sent\./);
    expect(screen.getByText("Nothing waiting for you")).toBeTruthy();
  });

  it("leaves through its exit", async () => {
    await openPreview();
    await question();
    fireEvent.click(screen.getByRole("button", { name: "Leave the Lumen preview" }));
    expect(onExit).toHaveBeenCalled();
  });
});
