// The engine's standing on Settings' overview, read from the settings view alone (ADR 0012: no verdict is
// stored): what the old Settings model's engine fact guarded, now Lumen's `engineFact`.
import { afterEach, describe, expect, it } from "vitest";
import type { EngineOption, SettingsView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { engineFact } from "./engine";

const option = (id: EngineOption["id"], over: Partial<EngineOption> = {}): EngineOption =>
  ({ id, readiness: "ready", provider: "Anthropic", version: 1, destination: "cloud", billing: "plan", auth: "cli_sign_in", capabilities: ["tools"], hosts: [], ...over }) as EngineOption;

const view = (over: Partial<SettingsView> = {}): SettingsView =>
  ({
    engine: "claude_code",
    source: "setting",
    local_only: false,
    keys: { meta: "absent", anthropic: "absent", openai: "absent" },
    engines: [option("claude_code", { sign_in: "signed_in" }), option("scripted", { readiness: "simulated", billing: "none", destination: "device" })],
    ...over,
  }) as SettingsView;

afterEach(() => setLocale("en"));

describe("the engine's standing", () => {
  it("is unknown before the daemon answers, never a guess", () => {
    expect(engineFact(null)).toEqual({ standing: "unknown", line: "Athena has not said which engine she is on yet." });
  });

  it("says simulated plainly, whether it was chosen or nothing was", () => {
    expect(engineFact(view({ engine: "scripted", source: "default" }))).toEqual({ standing: "todo", line: "No engine yet: replies are simulated until you choose one here." });
    expect(engineFact(view({ engine: "scripted", source: "setting" })).line).toBe("Simulated is chosen: no model runs, and every reply says so.");
  });

  it("names ATHENA_ENGINE when it sets the engine and says Settings may still choose; blocked there, it gives the daemon's reason", () => {
    expect(engineFact(view({ source: "env" }))).toEqual({ standing: "done", line: "Claude Code runs her turns, set by ATHENA_ENGINE until you choose here." });
    expect(engineFact(view({ source: "env", blocked: "Claude Code is not installed" }))).toEqual({
      standing: "missing",
      line: "ATHENA_ENGINE sets Claude Code. Claude Code is not installed.",
    });
  });

  it("a chosen engine that cannot run says why in the daemon's words, and names no stand-in (ADR 0032)", () => {
    const fact = engineFact(view({ engines: [option("claude_code", { readiness: "not_installed", reason: "Claude Code is not on PATH" })] }));
    expect(fact).toEqual({ standing: "missing", line: "Claude Code is chosen. Claude Code is not on PATH." });
    expect(fact.line).not.toMatch(/simulated|instead/i);
  });

  it("is done once the chosen engine is ready, and needs the person when its plan is signed out", () => {
    expect(engineFact(view())).toEqual({ standing: "done", line: "Claude Code runs her turns." });
    expect(engineFact(view({ source: "default" })).line).toBe("Claude Code runs her turns, picked because nothing is chosen yet.");
    const out = view({ engines: [option("claude_code", { sign_in: "signed_out", sign_in_reason: "Claude Code is signed out: run claude login." })] });
    expect(engineFact(out)).toEqual({ standing: "missing", line: "Claude Code is signed out: run claude login." });
  });
});
