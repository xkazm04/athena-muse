// Types for app.mjs (the dev-mode launcher, ADR 0065), for the tests that import it.
export declare const LIVES: string[];
export declare const WORDS: string[];
export declare const OWN_DATA: string;
export declare const BACKGROUND: string;
export declare const ENGINE_ENV: string[];
export declare const EMPTY_ROOT: string;
export declare const SHOWCASE_ROOT: string;
export declare const LIVES_ROOT: string;
export declare const SHOWCASE_PORTS: { daemon: number; window: number };
export declare const EMPTY_PORTS: { daemon: number; window: number };
export declare const LIFE_PORTS: { daemon: number; window: number };
export declare const SAMPLE_ROOT: string;
export declare const SAMPLE_PORTS: { daemon: number; window: number };
export declare const SAMPLE_APP: { identifier: string; productName: string };
export declare function runId(now?: Date): string;
export interface Plan {
  args: string[];
  env: Record<string, string | undefined>;
  dataDir: string | null;
  run: string | null;
  left: string[];
  /** empty: puts her ears and her quick voice into the fresh folder, when ATHENA_LIVE_FROM names where they are. */
  fill: { command: string; args: string[] } | null;
  /** showcase, a life: the seed, run from the repository's root before the window (ADR 0098). */
  seed: { command: string; args: string[] } | null;
  /** empty browser: what serves the fresh folder. */
  daemon: { command: string; args: string[] } | null;
  /** browser: the window's dev server, instead of the app. */
  browser: { port: number; origin: string } | null;
  /** sample: its folder, the window's own configuration, and what opens. */
  sample: {
    root: string;
    conf: string;
    fresh: boolean;
    window: boolean;
    inspect: boolean;
    says: { identifier: string; productName: string; build: { devUrl: string; beforeDevCommand: string } };
  } | null;
}
export declare function isLinked(folder: string): boolean;
export declare function plan(
  words: string[],
  env: Record<string, string | undefined>,
  options?: { root?: string; now?: Date; linked?: boolean },
): Plan | { error: string };
export declare function ownFolder(env: Record<string, string | undefined>, app: string, platform?: string): string | null;
export declare function goesOn(data: string, repo: string, env: Record<string, string | undefined>, begin?: (folder: string) => void): boolean;
