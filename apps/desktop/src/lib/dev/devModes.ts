// The dev modes a window starts (ADR 0065), called once by each entry. In a build
// `import.meta.env.DEV` is false, so nothing here runs and the inspector's chunk is not emitted.
import { pruneEmptyRuns } from "../local";

export function startDevModes(): void {
  if (import.meta.env.DEV) pruneEmptyRuns();
  if (import.meta.env.DEV && import.meta.env.VITE_ATHENA_INSPECT === "1") {
    void import("./Inspector").then((m) => m.mountInspector());
  }
}

type DevEnv = { DEV?: boolean; VITE_ATHENA_SHOWCASE?: string };

/**
 * A showcase window (ADR 0098, `pnpm app:showcase`): a dev window on the seeded showcase folder, which
 * opens on the projects rather than the first run. Never in a build.
 */
export function showcase(env: DevEnv = import.meta.env as DevEnv): boolean {
  return !!env.DEV && env.VITE_ATHENA_SHOWCASE === "1";
}
