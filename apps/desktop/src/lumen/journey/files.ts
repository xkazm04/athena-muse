// A material item may name one of the project's files (`file: "grovekeeper.webp"`): the card shows it once
// the window holds its bytes (ADR 0098). The files come from the project being built up or grown, through
// the daemon on loopback; a name the project does not hold, or a file that is not a picture, stays a plate.
// Pictures are kept by their bytes' hash for the session, so the same frame on three questions is read once.

import { useEffect, useMemo, useState } from "react";
import { spaceFile, spaceFiles } from "../../lib/api";
import type { BuildUp, FileItem, Question } from "../../lib/contract";

const pictures = new Map<string, Promise<string | null>>();

/** The names a question's material asks for that are not pictures the window already holds. */
export function namedFiles(q: Question): string[] {
  const names = (q.material?.items ?? []).map((i) => i.file).filter((f): f is string => !!f && !/^(data:|blob:)/.test(f));
  return [...new Set(names)];
}

/** The project whose files a build-up's material can show: the one it grows, else the one it built. */
export const filesOf = (b: BuildUp): string | undefined => b.grows ?? b.space_id;

function picture(space: string, file: FileItem): Promise<string | null> {
  const key = `${space}/${file.sha256}`;
  let got = pictures.get(key);
  if (!got) {
    got = spaceFile(space, file.id).then(
      (blob) => URL.createObjectURL(blob),
      () => null,
    );
    pictures.set(key, got);
    void got.then((url) => url ?? pictures.delete(key)); // a refusal is asked again next time
  }
  return got;
}

/** The question with each named picture the project holds swapped for its blob URL; unchanged until read. */
export function usePictures(b: BuildUp, q: Question): Question {
  const space = filesOf(b);
  const names = namedFiles(q);
  const wanted = names.join("\u0000");
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!space || !wanted) return;
    let live = true;
    void (async () => {
      let files: FileItem[];
      try {
        files = (await spaceFiles(space)) ?? [];
      } catch {
        return; // no daemon, or no such project: plates
      }
      const found: Record<string, string> = {};
      for (const name of wanted.split("\u0000")) {
        const file = files.find((f) => f.name === name && f.mime.startsWith("image/"));
        const url = file ? await picture(space, file) : null;
        if (url) found[name] = url;
      }
      if (live) setUrls(found);
    })();
    return () => {
      live = false;
    };
  }, [space, wanted]);
  return useMemo(() => {
    const items = q.material?.items;
    if (!items || !items.some((i) => i.file && urls[i.file])) return q;
    return { ...q, material: { ...q.material!, items: items.map((i) => (i.file && urls[i.file] ? { ...i, file: urls[i.file] } : i)) } };
  }, [q, urls]);
}
