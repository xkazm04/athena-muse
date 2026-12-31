// The turn, her talk, the microphone and her small window run in a window without the main one's store (ADR 0225): what they are made of,
// followed from file to file, never reaches it.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { expect, it } from "vitest";

const SRC = resolve(__dirname, "../..");
const file = (at: string) => [at, `${at}.ts`, `${at}.tsx`, join(at, "index.ts")].find((p) => existsSync(p) && statSync(p).isFile());

/** What `from` imports, and what that imports, without what is only a type or comes later by `import()`. */
function madeOf(from: string): Set<string> {
  const seen = new Set<string>();
  const read = (at: string) => {
    if (seen.has(at)) return;
    seen.add(at);
    if (!/\.tsx?$/.test(at)) return;
    for (const [, words, where] of readFileSync(at, "utf8").matchAll(/^(?:import|export)\s+([^;]*?from\s+)?"(\.[^"]+)";/gm)) {
      if (words?.startsWith("type ")) continue;
      const next = file(join(dirname(at), where!));
      if (next) read(next);
    }
  };
  read(join(SRC, from));
  return new Set([...seen].map((p) => relative(SRC, p).replaceAll("\\", "/")));
}

it.each(["lumen/shell/turn.ts", "lumen/partner/live.ts", "lumen/voice/hold.ts", "lumen/small/main.tsx"])("%s stands without the main window's store", (from) => {
  const made = madeOf(from);
  expect(made.size).toBeGreaterThan(5);
  expect(made).not.toContain("main/store.ts");
});
