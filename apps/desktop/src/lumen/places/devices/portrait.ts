// She herself in the screens she is in (ADR 0206): the one moment of her film at which she rests, as the seats of the
// meeting have it, and of whoever was made here her still. One picture for all the devices of the page, and it is kept:
// the page is opened often, and she is the same.

import { useEffect, useState } from "react";
import { useKept } from "../../avatar/now";
import { standOf } from "../../athenas/shelf";
import { LIGHT_OF } from "../../meeting/lights";
import { Reel, versionOf } from "../../meeting/seats/reel";
import { Unpacker } from "../../meeting/seats/unpack";
import type { AthenaForm, Light } from "../../meeting/types";

/** An address; "coming" while she is on her way; null when she is not asked for, or there is no picture of her. */
export type Portrait = string | null;
export const COMING = "coming";

/** So many stay: one for each light, and those of the one before her. */
const KEPT = 6;
const kept = new Map<string, Promise<string | null>>();
const there = new Map<string, string | null>();
const keyOf = (form: AthenaForm, light: Light) => `${form} ${light} ${versionOf(form, light)}`;

async function taken(form: AthenaForm, light: Light): Promise<string | null> {
  const unpacker = new Unpacker();
  const reel = new Reel(form, light, unpacker);
  try {
    const cut = (await reel.load()) ? reel.picture(reel.rest) : null;
    if (!cut) return null;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [cut.width, cut.height];
    canvas.getContext("2d")!.drawImage(cut.from, cut.x, cut.y, cut.width, cut.height, 0, 0, cut.width, cut.height);
    const file = await new Promise<Blob | null>((done) => canvas.toBlob(done));
    return file && URL.createObjectURL(file);
  } catch {
    return null;
  } finally {
    reel.dispose();
    unpacker.dispose();
  }
}

/** Her picture in this light, as an address of this window. One that could not be had is asked for again next time. */
export function portraitOf(form: AthenaForm, light: Light): Promise<string | null> {
  const key = keyOf(form, light);
  const had = kept.get(key);
  if (had) return had;
  const coming = taken(form, light).then((url) => {
    if (url) there.set(key, url);
    else kept.delete(key);
    return url;
  });
  kept.set(key, coming);
  for (const old of [...kept.keys()].slice(0, -KEPT)) {
    const url = there.get(old);
    if (url) URL.revokeObjectURL(url);
    kept.delete(old);
    there.delete(old);
  }
  return coming;
}

/** Who stands there, and her picture when it is wanted (`on`). */
export function useWorn(on: boolean): { who: AthenaForm; portrait: Portrait } {
  const { form, palette } = useKept();
  const { who } = standOf(form);
  const light = LIGHT_OF[palette];
  const key = keyOf(who, light);
  const [got, setGot] = useState<{ key: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    void portraitOf(who, light).then((url) => gone || setGot({ key, url }));
    return () => void (gone = true);
  }, [on, who, light, key]);
  return { who, portrait: on ? (there.get(key) ?? (got?.key === key ? got.url : COMING)) : null };
}
