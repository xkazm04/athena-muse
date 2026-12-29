// `manifest.json` of a package as this window reads it (ADR 0192). The daemon has checked it once already. It is
// looked at again here because everything that places, lights and draws her counts with these numbers: one that is
// missing would not be seen as a fault but as an Athena who is nowhere.

import { ATHENA_FORMAT, HUE_MAX, type AthenaManifest } from "../../lib/contract";

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const areNumbers = (v: unknown, count: number): v is number[] => Array.isArray(v) && v.length === count && v.every(isNumber);
const isText = (v: unknown): v is string => typeof v === "string";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const isEye = (v: unknown): boolean => isObject(v) && areNumbers(v.x, 2) && ["crease", "rim", "shut"].every((k) => areNumbers(v[k], 9)) && areNumbers(v.iris, 3);
const isMouth = (v: unknown): boolean =>
  isObject(v) && ["x", "open"].every((k) => areNumbers(v[k], 2)) && ["seam", "top", "bottom", "fall"].every((k) => areNumbers(v[k], 9)) && isNumber(v.end) && isNumber(v.height);

function hasPlaces(v: unknown): boolean {
  if (!isObject(v) || !Array.isArray(v.eyes) || v.eyes.length !== 2 || !v.eyes.every(isEye)) return false;
  if (!isMouth(v.mouth) || !["chin", "crown", "heart"].every((k) => areNumbers(v[k], 2))) return false;
  const [left, right] = v.eyes as { iris: number[] }[];
  // a chin above her eyes would turn her upside down, or make her endlessly large
  return left!.iris[0]! < right!.iris[0]! && (v.chin as number[])[1]! > (left!.iris[1]! + right!.iris[1]!) / 2 + 1;
}

/** Whether `v` is the manifest of the one who is called `id`, with everything she is placed and drawn by. */
export function isManifest(v: unknown, id: string): v is AthenaManifest {
  if (!isObject(v) || v.format !== ATHENA_FORMAT || v.id !== id || !isText(v.name) || !isText(v.line) || typeof v.day !== "boolean") return false;
  if (![v.seed, v.width, v.height].every(isNumber) || (v.width as number) < 1 || (v.height as number) < 1) return false;
  if (v.hues !== undefined && !(areNumbers(v.hues, 3) && v.hues.every((h) => h >= 0 && h <= HUE_MAX))) return false;
  if (v.code !== undefined && !(Array.isArray(v.code) && v.code.length > 0 && v.code.every(isText))) return false;
  return hasPlaces(v.places);
}

/** Her manifest out of the file; null when it is not one. */
export function manifestOf(text: string, id: string): AthenaManifest | null {
  try {
    const said: unknown = JSON.parse(text);
    return isManifest(said, id) ? said : null;
  } catch {
    return null;
  }
}
