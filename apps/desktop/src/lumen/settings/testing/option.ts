// An engine as Settings offers it.

import type { EngineOption } from "../../../lib/contract";

export const option = (id: EngineOption["id"], over: Partial<EngineOption> = {}): EngineOption =>
  ({ id, readiness: "ready", provider: "Anthropic", version: 1, destination: "cloud", billing: "plan", auth: "cli_sign_in", capabilities: ["tools"], hosts: [], ...over }) as EngineOption;
