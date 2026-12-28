// @vitest-environment node
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { ALL_FORMS } from "../forms";
import type { AthenaForm } from "../types";

interface Page {
  AVATAR?: Record<string, { data?: string[]; only?: Partial<Record<"night" | "day", string[]>> }>;
  AVATAR_DATA?: Record<string, unknown>;
}

/** What a script of hers puts on an empty page. */
function pageAfter(form: AthenaForm, file: string): Page {
  const page: Page = {};
  const code = readFileSync(new URL(`../../../../public/athenas/beings/${form}/${file}`, import.meta.url), "utf8");
  runInContext(code, createContext({ window: page }));
  return page;
}

describe("the files of her forms", () => {
  // Night and day are on one page as soon as the light changes, and a name counts for the file that brought it
  // first: a name used twice leaves her other light without its data.
  it.each(ALL_FORMS)("%s: every file is there, and no two of them bring the same name", (form) => {
    const { data = [], only = {} } = pageAfter(form, "being.js").AVATAR![form]!;
    const files = [...new Set([...data, ...Object.values(only).flat()])];
    const names = files.flatMap((file) => Object.keys(pageAfter(form, file).AVATAR_DATA ?? {}));
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
    expect(names.filter((name) => !name.startsWith(`${form}/`))).toEqual([]);
  });
});
