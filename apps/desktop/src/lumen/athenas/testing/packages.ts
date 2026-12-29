// Packages for tests: numbers of a face that is nobody's, in the exact shape of the contract, and a daemon that has
// them. SIMULATED: no Athena looks like this, and nothing here was ever drawn.

import { Blob as Readable } from "node:buffer";
import { vi } from "vitest";
import * as api from "../../../lib/athenas";
import type { AthenaCard, AthenaEye, AthenaManifest, AthenaPlaces } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { MANIFEST } from "../files";

export const ID = "x-0123456789ab";
export const OTHER = "x-ba9876543210";

const nine = (at: number, bend = 0): number[] => Array.from({ length: 9 }, (_, i) => at + bend * (1 - ((i - 4) / 4) ** 2));
const eye = (x: number, y: number): AthenaEye => ({ x: [x - 40, x + 40], crease: nine(y - 18, -6), rim: nine(y - 10, -6), shut: nine(y + 12, 4), iris: [x, y, 13] });

/** She looks at you: her eyes at `y`, her chin 240 under them, her heart as far again. */
export function placesOf({ x = 384, y = 400, tilt = 0, chin = 240 } = {}): AthenaPlaces {
  return {
    eyes: [eye(x - 65, y + tilt), eye(x + 65, y - tilt)],
    mouth: { x: [x - 45, x + 45], seam: nine(y + 140), open: [x - 35, x + 35], top: nine(y + 134), bottom: nine(y + 156), fall: nine(16), end: y + 170, height: 22 },
    chin: [x, y + chin],
    crown: [x, y - 300],
    heart: [x, y + chin * 1.7],
  };
}

export const manifestFor = (id: string = ID, more: Partial<AthenaManifest> = {}): AthenaManifest => ({
  format: "athena-package/1",
  id,
  name: "Ember",
  line: "I burn low, and I never go out.",
  seed: 7,
  day: true,
  width: 768,
  height: 960,
  places: placesOf(),
  hues: [42, 58, 30],
  matter: "embers",
  made: { recipe: "athena", version: 1, matter: "embers", colour: "ember", pose: "front", crop: "bust", face: "plane", eyes: "iris", heart: "chest" },
  ...more,
});

export function cardFor(manifest: AthenaManifest = manifestFor(), more: Partial<AthenaCard> = {}): AthenaCard {
  const { id, name, line, matter, made } = manifest;
  return { id, trust: "pictures", came: "file", name, line, matter, made, bytes: 100_000, digest: `${id}-1`, ...more } as AthenaCard;
}

export interface FakeShelf {
  cards: AthenaCard[];
  files: Record<string, Record<string, string | Uint8Array>>;
  /** The service does not answer. */
  away: boolean;
  /** Every file that was asked for, as `id/name`. */
  asked: string[];
  /** The films that were handed over, as `id/light`. */
  kept: string[];
  /** It takes a film and does not say so afterwards. */
  forgets?: boolean;
}

/** The daemon's part of it, answering from memory. Without a `files` entry of its own a card has `manifestFor(id)`. */
export function fakeDaemon(cards: AthenaCard[] = [cardFor()], files: FakeShelf["files"] = {}): FakeShelf {
  const shelf: FakeShelf = { cards, files, away: false, asked: [], kept: [] };
  const answer = async <T>(give: () => T): Promise<T> => {
    await Promise.resolve();
    if (shelf.away) throw new DaemonError(0, "unreachable" as never, "The service does not answer.");
    return give();
  };
  vi.spyOn(api, "athenas").mockImplementation(() => answer(() => ({ athenas: [{ id: "flock", trust: "built_in", came: "built_in" }, ...shelf.cards], removed: [] })));
  vi.spyOn(api, "athenaFile").mockImplementation((id, name) =>
    answer(() => {
      shelf.asked.push(`${id}/${name}`);
      const card = shelf.cards.find((c) => c.id === id);
      const usual = name === MANIFEST ? JSON.stringify(manifestFor(id)) : new Uint8Array([82, 73, 70, 70]);
      const file = shelf.files[id]?.[name] ?? (shelf.files[id] ? undefined : usual);
      if (!card || file === undefined) throw new DaemonError(404, "unknown_ref", "Nothing here has that name.");
      // the page's own Blob cannot be read under jsdom
      return new Readable([file]) as unknown as Blob;
    }),
  );
  vi.spyOn(api, "keepFilm").mockImplementation((id, light) =>
    answer(() => {
      shelf.kept.push(`${id}/${light}`);
      const card = shelf.cards.find((c) => c.id === id)!;
      const now = { ...card, films: [...(card.films ?? []), light] };
      if (!shelf.forgets) shelf.cards = shelf.cards.map((c) => (c.id === id ? now : c));
      return now;
    }),
  );
  return shelf;
}
