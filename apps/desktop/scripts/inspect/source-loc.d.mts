// Types for source-loc.mjs (inspect mode, ADR 0065), for the tests that import it.
export declare const ATTR: "data-loc";
export declare function repoPath(base: string, file: string): string | null;
export declare function stamp(
  code: string,
  file: string,
  base: string,
): Promise<{ code: string; map: unknown } | null>;
export declare function sourceLoc(options: { base: string }): unknown;
