// What her small window asks the main one to open (ADR 0225): a card at its place in the sheet, whichever project is on
// screen, a question at its own door, their talk; and nothing at all from words that name nothing.
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card } from "../../lib/contract";
import { Shell } from "../../main/App";
import { useMain } from "../../main/store";
import { aProject } from "../../testing/made";
import { openShell } from "../../testing/shell";
import { useLocalPrefs } from "../prefs";
import { askedIn, useAsked } from "./asked";
import { resetShell, useSheet } from "./state";
import { resetTurn } from "./turn";
import { resetVoice } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (id: string, name: string) => aProject({ id, name, brief: "", kinds: [] });
const card = (id: string, space_id: string): Card => ({ id, space_id, action: "twin_send", label: `Reply ${id}`, args: { to: id, text: `Draft of ${id}` }, state: "waiting", created: "2026-12-21T10:00:00Z" });
const CARDS = [card("one", "spc_a"), card("two", "spc_b")];

const ask = (what: unknown) => act(async () => void window.dispatchEvent(new CustomEvent("athena:open", { detail: JSON.stringify(what) })));
const thing = (kind: string, space_id: string, ref: string) => ({ thing: { kind, space_id, ref } });

function Window() {
  useAsked(true);
  return <Shell />;
}

async function open(hash: string, active: string) {
  await openShell(hash, { spaces: [space("spc_a", "Music"), space("spc_b", "Shop")], active, waiting: CARDS }, <Window />);
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockImplementation(async (s) => (s === "waiting" ? CARDS : []));
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-motion");
  vi.resetAllMocks();
});

const sheet = () => screen.getByRole("dialog", { name: "Review and sign" });

it("opens a card of the project on screen where it is signed", async () => {
  await open("#p/spc_a/use", "spc_a");
  await ask(thing("card", "spc_a", "one"));
  expect(within(sheet()).getByText("Draft of one")).toBeTruthy();
  expect(api.decide).not.toHaveBeenCalled();
});

it("opens a card of another project over Home", async () => {
  await open("#p/spc_a/use", "spc_a");
  await ask(thing("card", "spc_b", "two"));
  await waitFor(() => expect(within(sheet()).getByText("Draft of two")).toBeTruthy());
  expect(useMain.getState().route.view).toBe("home");
});

it("goes to a question's own page, and opens nothing for words that name nothing", async () => {
  await open("#home", "");
  await ask({ thing: { kind: "card" } });
  await ask("nothing");
  expect(useSheet.getState().open).toBe(false);
  await ask(thing("plan", "spc_b", "pln_1"));
  expect(window.location.hash).toContain("spc_b");
  expect(askedIn('{"talk":true}')).toEqual({ talk: true });
  expect(askedIn("not json")).toBeNull();
});
