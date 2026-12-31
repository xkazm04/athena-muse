// A picture of herself on the stage, beside her: an empty sheet while it is drawn, then the picture, with who drew it and
// what it cost under it.

import { useEffect, useState } from "react";
import { t } from "../../locale/t";
import { dirFor, type Part, useView } from "./part";

/** An address for it that lasts as long as it is shown. */
function useAddress(image: Blob | null): string {
  const [at, setAt] = useState("");
  useEffect(() => {
    if (!image) return setAt("");
    const url = URL.createObjectURL(image);
    setAt(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  return at;
}

export function Portrait({ view }: Pick<Part, "view">) {
  const picture = useView(view, (v) => v.picture);
  const at = useAddress(picture?.image ?? null);
  if (!picture) return null;
  return (
    <figure className="lm-mt-portrait" data-apart="" data-here={at ? "" : undefined} data-off={picture.off ? "" : undefined}>
      <div className="lm-mt-portrait__frame">{at ? <img src={at} alt={t("meet.draw.alt")} draggable={false} /> : null}</div>
      <figcaption dir={dirFor(picture.says)}>{picture.says}</figcaption>
    </figure>
  );
}
