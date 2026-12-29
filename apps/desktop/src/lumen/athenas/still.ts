// Her seat in the row before this window has made her films (films.ts, ADR 0192): the picture of her package,
// where a film would have her, taken off its ground like one. It does not move, and it is hers.

import type { AthenaForm } from "../../lib/contract";
import { COLOURS } from "../meeting/stage/colours";
import type { Light } from "../meeting/types";
import { filesOf } from "./files";
import { canvasOf, FILM, filmKit, seatOf } from "./seat";

const ONE = { ...FILM, columns: 1, moments: 1 };
/** By day she is ink: where her picture is this bright there is all of it, and below the first nothing. */
const INKED = [0.05, 0.62] as const;
/** How dark the ink of a colour is. */
const DARK = 0.42;

/** Light on a dark ground, over the page's own: it only adds. */
function lit(data: Uint8ClampedArray, ground: readonly number[]): void {
  for (let i = 0; i < data.length; i += 4) {
    const share = data[i + 3]! / 255;
    for (let j = 0; j < 3; j++) data[i + j] = ground[j]! + data[i + j]! * share * (1 - ground[j]! / 255);
    data[i + 3] = 255;
  }
}

/** The same light turned into ink on paper: bright is dark, and its colour stays. */
function inked(data: Uint8ClampedArray, paper: readonly number[]): void {
  const [from, to] = INKED;
  for (let i = 0; i < data.length; i += 4) {
    const most = Math.max(data[i]!, data[i + 1]!, data[i + 2]!, 1);
    const x = Math.min(1, Math.max(0, ((most / 255) * (data[i + 3]! / 255) - from) / (to - from)));
    const ink = x * x * (3 - 2 * x);
    for (let j = 0; j < 3; j++) data[i + j] = paper[j]! * (1 - ink) + (data[i + j]! / most) ** 1.5 * 255 * DARK * ink;
    data[i + 3] = 255;
  }
}

/** Her still for a light, as large as one moment of a film. Rejects when her files cannot be had. */
export async function stillOf(id: AthenaForm, light: Light): Promise<ImageBitmap> {
  const [kit, { manifest, picture }] = await Promise.all([filmKit(), filesOf(id)]);
  const seat = seatOf(manifest.places);
  const apart = light === "day" && !manifest.day;
  const { to } = kit.placeOf(seat, ONE, 1);
  const map = await createImageBitmap(new Blob([picture]));
  const canvas = canvasOf(ONE.width, ONE.height);
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.imageSmoothingQuality = "high";
  c.drawImage(map, to[0], to[1], manifest.width * to[2], manifest.height * to[2]);
  map.close();
  const here = c.getImageData(0, 0, ONE.width, ONE.height);
  const ground = COLOURS[apart ? "night" : light].ground.ground.map((v) => v * 255);
  if (light === "day" && !apart) inked(here.data, ground);
  else lit(here.data, ground);
  kit.whole(apart ? kit.inHerNight(here.data, seat, ONE) : kit.offTheGround(here.data, seat, ONE, ground));
  return createImageBitmap(here);
}
