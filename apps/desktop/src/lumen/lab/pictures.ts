// A design's pictures as the window uses them. Each comes whole from the daemon, a PNG of some megabytes; the
// window keeps a copy no wider than it ever draws, made off the main thread, once for the card, the page and
// the answer that show the same one. They go when the design is left.

import type { PictureRef } from "../../lib/contract";
import type { PictureLoader } from "../needs/Decision";

/** Px: as wide as the widest place a picture has, a card with room at 1920. */
const WIDE = 1200;
/** Pictures read at once: the rest wait their turn, so a design of twelve areas opens at its usual pace. */
const AT_ONCE = 2;

/** A smaller copy of a picture; the picture itself where it is no wider, or where one cannot be made. */
async function smaller(blob: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return blob;
  try {
    const whole = await createImageBitmap(blob);
    const { width, height } = whole;
    if (width <= WIDE) return whole.close(), blob;
    const to = new OffscreenCanvas(WIDE, Math.round((height * WIDE) / width));
    const small = await createImageBitmap(whole, { resizeWidth: to.width, resizeHeight: to.height, resizeQuality: "high" });
    whole.close();
    to.getContext("bitmaprenderer")!.transferFromImageBitmap(small);
    return await to.convertToBlob({ type: "image/webp", quality: 0.86 });
  } catch {
    return blob;
  }
}

/** Reads each picture of one design once, by its address. One that failed is read again when it is next shown. */
export function picturesOf(read: (picture: PictureRef) => Promise<Blob>): PictureLoader {
  const kept = new Map<string, Promise<Blob>>();
  const waiting: (() => void)[] = [];
  let busy = 0;
  const turn = async <R>(run: () => Promise<R>): Promise<R> => {
    if (busy >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
    busy += 1;
    try {
      return await run();
    } finally {
      busy -= 1;
      waiting.shift()?.();
    }
  };
  return (picture) => {
    const had = kept.get(picture.src);
    if (had) return had;
    const made = turn(async () => smaller(await read(picture)));
    kept.set(picture.src, made);
    made.catch(() => kept.delete(picture.src));
    return made;
  };
}
