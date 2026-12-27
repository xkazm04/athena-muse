// @vitest-environment node
// What the app plays is what stands on the page: every line of the catalog is recorded in every voice that says it,
// with today's words and marks. After a change: `python scripts/meeting_voice.py make`.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { meeting } from "../locale/en.meeting";
import type { PackIndex } from "./live/recordings";
import { FIRST_VOICE, VOICES } from "./voices";

const PREFIX = "meet.line.";
const LINES = Object.entries(meeting).flatMap(([k, text]) => (k.startsWith(PREFIX) ? [[k.slice(PREFIX.length), text] as const] : []));
/** The seven days: whoever has another voice hears something else there (talk/first.ts). */
const FIRST_ONLY = /^t\.[0-6]\./;

describe("her recordings", () => {
  it.each(VOICES.map((v) => v.id))("%s says every line as the catalog has it today", (id) => {
    const index = JSON.parse(readFileSync(new URL(`../../../public/meeting/voices/${id}.json`, import.meta.url), "utf8")) as PackIndex;
    const recorded = Object.fromEntries(Object.entries(index.voices[id]!).map(([line, clip]) => [line, clip.text]));
    expect(recorded).toEqual(Object.fromEntries(LINES.filter(([line]) => id === FIRST_VOICE || !FIRST_ONLY.test(line))));
  });
});
