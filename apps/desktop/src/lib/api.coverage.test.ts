// @vitest-environment node
// Every daemon route has its typed client function, so a window never builds a path by hand. A route
// is left out only with its reason: the streams daemon.ts owns, the doors her browser, the engines
// and connected apps use, which no window calls, and what no screen has yet.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROUTES } from "./contract";

const here = fileURLToPath(new URL(".", import.meta.url));

/** Routes no client function wraps, each with why. */
const NOT_WRAPPED: Record<string, string> = {
  run: "the turn stream: daemon.ts streamRun",
  events: "the event stream: daemon.ts subscribe",
  browser_next: "her browser's extension polls it, never a window",
  browser_done: "her browser's extension answers on it, never a window",
  browser_note: "her browser's extension writes it, never a window",
  mcp: "an outside host's MCP door, behind its own lease",
  mcp_lease: "an engine's lease for her MCP server, minted by the daemon",
  link_mcp: "a connected app's MCP door, behind its own link token (ADR 0068)",
  people_requests: "no screen asks the others of a shared project yet; `athena-people ask` does",
  page_shown: "a page of her own in its frame: the shell brings the ticket, never a window",
  people_reports: "no screen shows the owner's reports you were sent yet; `athena-people reports` does",
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(name) && !name.includes(".test.") ? [p] : [];
  });
}

describe("client coverage", () => {
  it("wraps every route but the ones named with their reason", () => {
    const text = sources(join(here, "..")).map((p) => readFileSync(p, "utf8")).join("\n");
    const missing = Object.keys(ROUTES).filter((key) => !(key in NOT_WRAPPED) && !text.includes(`ROUTES.${key}`));
    expect(missing).toEqual([]);
  });

  it("names only routes that exist", () => {
    expect(Object.keys(NOT_WRAPPED).filter((key) => !(key in ROUTES))).toEqual([]);
  });
});
