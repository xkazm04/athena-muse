// The dev modes a window starts (ADR 0065), called once by each entry. In a build
// `import.meta.env.DEV` is false, so nothing here runs and the inspector's chunk is not emitted.
import { pruneEmptyRuns } from "../local";

export function startDevModes(): void {
  if (import.meta.env.DEV) pruneEmptyRuns();
  if (import.meta.env.DEV && import.meta.env.VITE_ATHENA_INSPECT === "1") {
    void import("./Inspector").then((m) => m.mountInspector());
  }
}
