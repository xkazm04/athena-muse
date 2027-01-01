// @vitest-environment node
// What the app plays is what stands on the page: every line of the catalog is recorded in every voice that says it,
// with today's words and marks, but for the few that are named here. After a change: `python scripts/meeting_voice.py make`.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { meeting as arabic } from "../locale/ar.meeting";
import { setup as arabicSetup } from "../locale/ar.setup";
import { meeting } from "../locale/en.meeting";
import { setup } from "../locale/en.setup";
import type { PackIndex } from "./live/recordings";
import { FIRST_VOICE, VOICES } from "./voices";

const PREFIX = "meet.line.";
const LINES = Object.entries(meeting).flatMap(([k, text]) => (k.startsWith(PREFIX) ? [[k.slice(PREFIX.length), text] as const] : []));
/** The seven days: whoever has another voice hears something else there (talk/first.ts). */
const FIRST_ONLY = /^t\.[0-6]\./;
/** New lines nobody has recorded yet: her quick voice says them (talk/speak.ts). The next run of the recorder takes them,
 *  and this list becomes empty again. */
const UNRECORDED: readonly string[] = ["d.later", "d.made", "d.q", "d.wait", "e.muse.a", "e.q.more", "s.how", "z.e.muse"];

describe("her recordings", () => {
  it.each(VOICES.map((v) => v.id))("%s says every line as the catalog has it today", (id) => {
    const index = JSON.parse(readFileSync(new URL(`../../../public/meeting/voices/${id}.json`, import.meta.url), "utf8")) as PackIndex;
    const recorded = Object.fromEntries(Object.entries(index.voices[id]!).map(([line, clip]) => [line, clip.text]));
    expect(recorded).toEqual(Object.fromEntries(LINES.filter(([line]) => !UNRECORDED.includes(line) && (id === FIRST_VOICE || !FIRST_ONLY.test(line)))));
  });
});

describe("the first run", () => {
  it.each([
    ["English", { ...setup, ...meeting }, /\btwins?\b/i],
    ["Arabic", { ...arabicSetup, ...arabic }, /توأم|توائم/],
  ])("speaks of no twin in %s: a project has one, and there is none yet", (_, words, twin) => {
    const named = Object.entries(words).filter(([, text]) => twin.test(JSON.stringify(text)));
    expect(named.map(([key]) => key)).toEqual([]);
  });
});
