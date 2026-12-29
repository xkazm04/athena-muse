// A picture the person brings (ADR 0192). The window draws it anew before it goes anywhere: upright, on black, no
// larger than anybody can live in, and without what a camera or a program wrote into the file beside the picture.

import type { Not } from "./whys";

/** Points on its longer side: a drawn one has 1536, and more says nothing about the embers. */
const LONGEST = 2048;

/** What goes to the daemon, or why there is nothing to bring. */
export async function redrawn(file: Blob): Promise<Blob | { not: Not }> {
  let map: ImageBitmap;
  try {
    map = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { not: "unread" };
  }
  const k = Math.min(1, LONGEST / Math.max(map.width, map.height));
  const [w, h] = [Math.max(1, Math.round(map.width * k)), Math.max(1, Math.round(map.height * k))];
  const canvas = new OffscreenCanvas(w, h);
  const pen = canvas.getContext("2d", { alpha: false })!;
  pen.imageSmoothingQuality = "high";
  // where it shows through there is nothing, and nothing is black
  pen.fillRect(0, 0, w, h);
  pen.drawImage(map, 0, 0, w, h);
  map.close();
  return canvas.convertToBlob({ type: "image/png" });
}
