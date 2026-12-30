// An Athena comes alive out of a drawn picture (ADR 0192): the window's door to public/athenas/matter/making. First
// every picture of a round is looked at, then the one that was kept becomes a package together with its second picture.
// All of it happens in this window, in steps nobody notices, and no picture leaves it for that.
//
// A picture nobody can live in is no error and no end. It has a reason, and each reason has something one can do:
//   bright, edge, surface, sparse, face   another round, which the daemon draws with the reason in mind, or another
//                                         picture of the same one (`MakingWhyNot`, told with `lookedAt`)
//   unread                                it is no picture: another file
//   other, other_eyes                     the second picture shows something else, or no eyes: it is drawn once more

import type { AthenaMade, MakingLookedBody, MakingWhyNot } from "../../lib/contract";
import { huesOf } from "./light";
import { bringMatter } from "./script";

export type Why = MakingWhyNot | "unread" | "other" | "other_eyes";
/** `of`: the picture that was kept, or its second one. */
export interface NotAlive {
  why: Why;
  of: "first" | "second";
}

/** Where in a drawn picture somebody is, in points of that picture: what her package holds of it. */
export interface Found {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Making {
  fits(picture: Uint8Array, how: { signal?: AbortSignal }): Promise<Found>;
  write(how: { first: Uint8Array; second: Uint8Array; made: AthenaMade; hues?: readonly number[]; signal?: AbortSignal }): Promise<{ zip: Uint8Array }>;
}

async function scripts(): Promise<Making> {
  await bringMatter({ making: true });
  const { Matter } = window as unknown as { Matter?: { make?: Making } };
  if (!Matter?.make) throw new Error("public/athenas/matter does not say how somebody comes alive");
  return Matter.make;
}

/** Why nobody can live in it, when that is what went wrong; null for everything else. */
export function notAlive(e: unknown): NotAlive | null {
  const { name, code, of } = (e ?? {}) as { name?: string; code?: Why; of?: NotAlive["of"] };
  return name === "Unfit" && code && of ? { why: code, of } : null;
}

const bytesOf = async (picture: Blob) => new Uint8Array(await picture.arrayBuffer());

/** Where somebody can live in this picture, or why nobody can. */
export async function findIn(picture: Blob, signal?: AbortSignal): Promise<Found | NotAlive> {
  const make = await scripts();
  try {
    return await make.fits(await bytesOf(picture), { signal });
  } catch (e) {
    const not = notAlive(e);
    if (not) return not;
    throw e;
  }
}

/** Can somebody live in it? Null when they can. */
export async function whyNotIn(picture: Blob, signal?: AbortSignal): Promise<NotAlive | null> {
  const there = await findIn(picture, signal);
  return "why" in there ? there : null;
}

const KNOWN: readonly string[] = ["bright", "edge", "surface", "sparse", "face"] satisfies MakingWhyNot[];

/** What the daemon is told of a picture: it draws the next round with the reason in mind, as far as it knows it. */
export function lookedBody(picture: string, not: NotAlive | null): MakingLookedBody {
  if (!not) return { picture_id: picture, fits: true };
  return KNOWN.includes(not.why) ? { picture_id: picture, fits: false, why_not: not.why as MakingWhyNot } : { picture_id: picture, fits: false };
}

/** Points a side: enough for the colours of a picture. */
const SMALL = 256;
async function coloursOf(picture: Blob): Promise<[number, number, number] | undefined> {
  const map = await createImageBitmap(picture);
  const pen = new OffscreenCanvas(SMALL, SMALL).getContext("2d")!;
  pen.drawImage(map, 0, 0, SMALL, SMALL);
  map.close();
  return huesOf(pen.getImageData(0, 0, SMALL, SMALL)) ?? undefined;
}

/** The package of whoever lives in these two pictures, for `bringAlive`. Rejects with a reason `notAlive` knows. */
export async function packageOf(first: Blob, second: Blob, made: AthenaMade, signal?: AbortSignal): Promise<Blob> {
  const make = await scripts();
  const [one, two] = await Promise.all([bytesOf(first), bytesOf(second)]);
  // a file that is no picture has no colours, and `write` says so
  const hues = await coloursOf(first).catch(() => undefined);
  const { zip } = await make.write({ first: one, second: two, made, signal, ...(hues && { hues }) });
  return new Blob([zip], { type: "application/zip" });
}
