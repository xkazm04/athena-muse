// @vitest-environment node
// What may move without end (docs/features/lumen.md, "What moves at rest"). An endless animation draws the
// window again for as long as it is open, blurs included, and a hidden one costs as much as a seen one: so
// each is named here with what it says. One that is not named fails, and one whose rule is gone leaves the list.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("../..", import.meta.url));

function sheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sheets(p);
    return name.endsWith(".css") ? [p] : [];
  });
}

/** Moves while nothing happens. Each plays by `--ambient`, so it stops when the person is in another window. */
const AMBIENT: Record<string, string[]> = {
  "lumen/shell/frame.css": ["lm-drift"], // the aurora's three lights, on one slow clock
  "theme/coat.css": ["lt-orbit"], // her window's edge
  "theme/seal.css": ["seal-orbit", "seal-orbit"], // her window's seal: at rest, and while it waits
};

/** Moves only while something is under way, and is not drawn (or not matched) otherwise. */
const WHILE: Record<string, string[]> = {
  "lumen/consult/consult.css": ["lm-cs-turn"], // another maker's model thinks about a question
  "lumen/her/her.css": ["lm-her-round"], // she works: a light goes round her window in the corner
  "lumen/interview/interview.css": ["lm-iv-writes"], // she writes down how it counts
  "lumen/journey/archetypes/pipeline.css": ["lm-pp-flow"], // work passing from one stage to the next
  "lumen/journey/journey.css": ["lm-jr-breathe"], // she is thinking about the next step
  "lumen/journey/kinds/calibrate.css": ["lm-cb-pulse"], // the line a question is about
  "lumen/journey/kinds/place.css": ["lm-place-ring"], // the places a question asks about
  "lumen/lab/lab.css": ["lm-lab-breath", "lm-lab-run"], // Think lab: she prepares the next question
  "lumen/making/making.css": ["lm-mk-breathes", "lm-mk-spark"], // a picture being drawn: sparks rise where it will be
  "lumen/meeting/page/decks.css": ["lm-mt-soon"], // the first meeting: she looks whether an engine is there now
  "lumen/meeting/page/meeting.css": ["lm-mt-soon"], // the first meeting: her ears are on their way
  "lumen/needs/needs.css": ["lm-on-slot-build"], // a panel being built
  "lumen/service/waking.css": ["lm-wake-run"], // the window waits for her: a light goes along her line
  "lumen/settings/devices/devices.css": ["lm-dv-ask"], // a device waiting to be let in
  "lumen/setup/setup.css": ["lm-su-wave"], // a voice sample playing
  "lumen/shell/dock.css": ["lm-blink"], // she is writing
  "lumen/shell/frame.css": ["lm-spin", "lm-spin", "lm-ping"], // she works; a source being read
  "lumen/shell/keys/keys.css": ["lm-ky-goes"], // a key is at its provider: a light goes along the line
  "lumen/shell/stage.css": ["lm-sweep", "lm-shim", "lm-breathe", "lm-flow"], // a lit panel, a waiting one, the lens, a thread
  "lumen/use/workspace.css": ["lm-w-wait"], // a tile whose figure is not read yet
  "lumen/voice/voice.css": ["lm-micwait", "lm-hearwait", "lm-readwave"], // hearing and reading aloud
  "spread/spread.css": ["sp-pulse", "sp-pulse"], // a turn under way
  "theme/seal.css": ["seal-sway"], // she works
};

interface Endless {
  sheet: string;
  selector: string;
  name: string;
  block: string;
}

const found: Endless[] = sheets(src).flatMap((path) => {
  const sheet = relative(src, path).split(sep).join("/");
  const css = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selector, block]) =>
    [...block!.matchAll(/animation(?:-iteration-count)?\s*:\s*([^;]*\binfinite\b[^;]*)/g)].map(([, value]) => ({
      sheet,
      selector: selector!.trim().replace(/\s+/g, " "),
      name: /\b(?:lm|lt|seal|sp|rp)-[\w-]+/.exec(value!)?.[0] ?? value!.trim(),
      block: block!,
    })),
  );
});

const bySheet = (list: Endless[]) => {
  const out: Record<string, string[]> = {};
  for (const e of list) (out[e.sheet] ??= []).push(e.name);
  return Object.fromEntries(Object.entries(out).map(([sheet, names]) => [sheet, names.sort()]));
};

describe("what moves without end", () => {
  it("is named, every one of them, and nothing else is", () => {
    const named: Record<string, string[]> = {};
    for (const list of [AMBIENT, WHILE]) for (const [sheet, names] of Object.entries(list)) (named[sheet] ??= []).push(...names);
    expect(bySheet(found)).toEqual(Object.fromEntries(Object.entries(named).map(([sheet, names]) => [sheet, [...names].sort()])));
  });

  it("stops while the person is in another window, when it says nothing", () => {
    for (const [sheet, names] of Object.entries(AMBIENT))
      for (const e of found.filter((f) => f.sheet === sheet && names.includes(f.name)))
        expect(e.block, `${sheet}: ${e.selector}`).toMatch(/animation-play-state:\s*var\(--ambient\)/);
  });

  it("is never a panel's shimmer or the lens's halo while neither is seen", () => {
    const shimmer = found.find((e) => e.name === "lm-shim")!;
    expect(shimmer.selector).toContain('[data-state="pending"]');
    const stage = readFileSync(join(src, "lumen/shell/stage.css"), "utf8");
    expect(stage).toMatch(/\.lm-lens\[data-rest\] \.lm-lens__halo \{\s*animation-play-state: paused;/);
  });
});
