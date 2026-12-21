// Fixture engine options for the tests: each carries its manifest as the daemon declares it (ADR 0034).
// Fixtures, and labelled so.

import type { EngineId, EngineOption, EngineReadiness } from "../../lib/contract";

type Declared = Omit<EngineOption, "id" | "readiness" | "reason">;

const DECLARED: Record<EngineId, Declared> = {
  muse: {
    provider: "Meta",
    version: 1,
    destination: "cloud",
    billing: "own_key",
    auth: "api_key",
    capabilities: ["tools", "streaming", "usage"],
    hosts: ["api.meta.ai"],
  },
  muse_code: {
    provider: "Meta, through Muse Code",
    version: 1,
    destination: "cloud",
    billing: "plan",
    auth: "cli_sign_in",
    capabilities: ["tools", "usage", "cancellation"],
    hosts: [],
  },
  claude_code: {
    provider: "Anthropic, through Claude Code",
    version: 1,
    destination: "cloud",
    billing: "plan",
    auth: "cli_sign_in",
    capabilities: ["tools", "usage", "cancellation"],
    hosts: [],
  },
  codex: {
    provider: "OpenAI, through Codex",
    version: 1,
    destination: "cloud",
    billing: "plan",
    auth: "cli_sign_in",
    capabilities: ["tools", "usage", "cancellation"],
    hosts: [],
  },
  claude_api: {
    provider: "Anthropic",
    version: 1,
    destination: "cloud",
    billing: "own_key",
    auth: "api_key",
    capabilities: ["tools", "streaming", "usage"],
    hosts: ["api.anthropic.com"],
  },
  local: {
    provider: "a model on this computer",
    version: 1,
    destination: "device",
    billing: "none",
    auth: "none",
    capabilities: ["tools", "streaming", "usage"],
    hosts: [],
  },
  scripted: {
    provider: "Athena, simulated",
    version: 1,
    destination: "device",
    billing: "none",
    auth: "none",
    capabilities: ["tools", "streaming", "usage"],
    hosts: [],
  },
};

/** One engine option as `GET /settings` answers it. */
export function option(id: EngineId, readiness: EngineReadiness, reason?: string): EngineOption {
  return { id, readiness, ...(reason ? { reason } : {}), ...DECLARED[id] };
}
