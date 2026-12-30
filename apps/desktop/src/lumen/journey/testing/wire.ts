// Tests only: the mocked `lib/api` build-up routes answered by the scripted engine, its refusals as the
// daemon's errors. `vi.mock("../../lib/api")` must be in the test file.

import { vi } from "vitest";
import * as api from "../../../lib/api";
import type { ErrorWord } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { FakeEngine, FakeError } from "./engine";

const daemonError = (e: unknown) => (e instanceof FakeError ? new DaemonError(e.status, e.error as ErrorWord, e.reason) : e);

async function as<T>(run: () => T): Promise<T> {
  try {
    return run();
  } catch (e) {
    throw daemonError(e);
  }
}

export function wireEngine(engine: FakeEngine = new FakeEngine()): FakeEngine {
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.buildUps).mockImplementation(() => as(() => engine.list()));
  vi.mocked(api.startBuildUp).mockImplementation((body) => as(() => engine.start(body)));
  vi.mocked(api.buildUp).mockImplementation((id) => as(() => engine.get(id)));
  vi.mocked(api.buildUpSay).mockImplementation(async (id, body, onEvent) => {
    for (const e of await as(() => engine.say(id, body))) onEvent(e);
  });
  vi.mocked(api.answerBuildUp).mockImplementation((id, q, body) => as(() => engine.answer(id, q, body)));
  vi.mocked(api.decideForMe).mockImplementation((id, q) => as(() => engine.decide(id, q)));
  vi.mocked(api.notSureYet).mockImplementation((id, q) => as(() => engine.notSure(id, q)));
  vi.mocked(api.decideTheRest).mockImplementation((id) => as(() => engine.rest(id)));
  vi.mocked(api.signBuildUp).mockImplementation((id, rev, twin) => as(() => engine.sign(id, rev, twin)));
  vi.mocked(api.abandonBuildUp).mockImplementation((id) => as(() => engine.abandon(id)));
  vi.mocked(api.spaceWorkspace).mockImplementation((id) => as(() => engine.workspace(id)));
  return engine;
}

/** Every build-up route answers 501, as before the engine track lands. */
export function wireNotBuilt(reason = "The build-up engine is built by the buildup-engine track."): void {
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  const no = () => Promise.reject(new DaemonError(501, "not_built", reason));
  for (const f of [api.buildUps, api.startBuildUp, api.buildUp, api.buildUpSay, api.answerBuildUp, api.decideForMe, api.notSureYet, api.decideTheRest, api.signBuildUp] as const)
    vi.mocked(f as () => Promise<unknown>).mockImplementation(no);
}
