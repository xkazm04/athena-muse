// Types for app.mjs (the dev-mode launcher, ADR 0065), for the tests that import it.
export declare const WORDS: string[];
export declare const ENGINE_ENV: string[];
export declare const EMPTY_ROOT: string;
export declare function runId(now?: Date): string;
export interface Plan {
  args: string[];
  env: Record<string, string | undefined>;
  dataDir: string | null;
  run: string | null;
  left: string[];
}
export declare function plan(
  words: string[],
  env: Record<string, string | undefined>,
  options?: { root?: string; now?: Date },
): Plan | { error: string };
