// Types for policy.mjs (the windows' content policy, ADR 0121), for vite.config.ts and the test that imports it.
import type { Plugin } from "vite";
export type Policy = Record<string, string[]>;
export declare function written(): Policy;
export declare function line(policy: Policy): string;
export declare function builtPolicy(html: string): string;
export declare function devPolicy(nonce: string, more?: Policy): string;
export declare function pageDoor(): Plugin;
export declare function contentPolicy(): Plugin;
