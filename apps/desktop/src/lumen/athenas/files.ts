// The files of a package, from the daemon and with the window's token (ADR 0192). Her picture is bytes that are
// unpacked and counted, never the address of an image or a script: what a stranger made has no way to become more
// than a picture here.

import { athenaFile } from "../../lib/athenas";
import type { AthenaForm, AthenaManifest } from "../../lib/contract";
import { cardOf, fetchManifest, troubled, troubledBy, untroubled } from "./shelf";

/** The names every package has. */
export const MANIFEST = "manifest.json";
export const LOOK = "look.webp";

/** So many pictures stay in memory: the one on the stage, the one before her, and the one the hand is on. */
const KEPT = 3;
/** Ms a file of hers may take before the other one stands there meanwhile. It is on this computer, so it is there at
 *  once or something is wrong. Not a setting, for the same reason as LATE_MS. */
export const SLOW_MS = 8000;

const pictures = new Map<string, Promise<Uint8Array>>();

/** Her picture as it lies in the package. */
export function pictureOf(id: AthenaForm): Promise<Uint8Array> {
  const key = `${id} ${cardOf(id)?.digest ?? ""}`;
  const there = pictures.get(key);
  if (there) return there;
  const coming = athenaFile(id, LOOK)
    .then((b) => b.arrayBuffer())
    .then((b) => new Uint8Array(b));
  pictures.set(key, coming);
  for (const old of [...pictures.keys()].slice(0, -KEPT)) pictures.delete(old);
  coming.catch(() => pictures.delete(key));
  return coming;
}

/** Tests start with nothing kept. */
export const forgetPictures = (): void => pictures.clear();

export interface Files {
  manifest: AthenaManifest;
  picture: Uint8Array;
}

/** Whoever is being made is shown by day before the person has said whether there is to be a form for it
 *  (lumen/making). It changes nothing about her. */
const tries = new Set<AthenaForm>();
export const tryDay = (id: AthenaForm, on: boolean): void => void (on ? tries.add(id) : tries.delete(id));

/** What is needed to draw her. When it cannot be had this rejects, and the shelf knows why. */
export async function filesOf(id: AthenaForm): Promise<Files> {
  const slow = setTimeout(() => troubled(id, "away"), SLOW_MS);
  try {
    const [manifest, picture] = await Promise.all([fetchManifest(id), pictureOf(id)]);
    if (!manifest) throw new Error(`${id} says nothing about herself`);
    untroubled(id);
    return { manifest: tries.has(id) ? { ...manifest, day: true } : manifest, picture };
  } catch (e) {
    troubledBy(id, e);
    throw e;
  } finally {
    clearTimeout(slow);
  }
}
