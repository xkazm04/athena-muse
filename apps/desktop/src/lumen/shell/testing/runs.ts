// Turns asked in the dock and held open, so that a test says what streams and when.

import { act, fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import * as api from "../../../lib/api";
import type { TurnEvent } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../state";
import { resetTurn } from "../turn";
import { resetVoice } from "../words";

export interface Run {
  on: (e: TurnEvent) => void;
  signal: AbortSignal;
  body: unknown;
  end: () => void;
  cut: (e: unknown) => void;
}

/** Each turn asked since `heldRuns`. */
export const runs: Run[] = [];
let seq = 0;

/** Before each test: a window that has said nothing, and a daemon whose turns stay open. Its module is mocked by the test. */
export function heldRuns() {
  runs.length = 0;
  seq = 0;
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(daemon.streamRun).mockImplementation(
    (body, on, signal) =>
      new Promise<void>((end, cut) => {
        runs.push({ on, signal: signal!, body, end, cut });
        signal?.addEventListener("abort", () => end());
      }),
  );
}

export const send = (run: Run, e: Record<string, unknown>) => act(async () => run.on({ ...e, seq: ++seq } as TurnEvent));
export const text = (run: Run, turn: string, delta: string) => send(run, { type: "text", turn_id: turn, delta });

export async function ask(question: string, turn: string): Promise<Run> {
  const box = screen.getByRole("textbox", { name: "Ask Athena" });
  fireEvent.change(box, { target: { value: question } });
  await act(async () => void fireEvent.submit(box.closest("form")!));
  const run = runs[runs.length - 1]!;
  await send(run, { type: "start", turn_id: turn, engine: "scripted", simulated: true });
  return run;
}

export const done = async (run: Run, turn: string) => {
  await send(run, { type: "done", turn_id: turn, waiting: false });
  await act(async () => run.end());
};
