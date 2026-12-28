// Looks a page over behind the one the person sees, then uses it, and tells the service both times (`pageChecked`). What there
// was no time for is said to the person in one line; what was found is Athena's to mend.

import { useEffect, useRef, useState } from "react";
import * as api from "../../../../lib/api";
import type { PageFinding, PageShowBody, PageView } from "../../../../lib/contract";
import { andList } from "../../../locale/format";
import { t, useLocale, type MessageKey } from "../../../locale/t";
import { addressOf, showBody } from "../door";
import { look, LOOKS } from "./look";
import { tryOut, USES } from "./use";

export interface CheckingProps {
  space: string;
  /** The version that is looked at, and its language. */
  n: number;
  language: string;
  show: PageShowBody;
  /** It was looked at: the service's answer says whether it stands or is mended first. */
  onLooked: (view: PageView) => void;
  onUsed: (view: PageView) => void;
  /** The service could not be told. */
  onFailed: (error: unknown) => void;
}

/** The checks nothing was tried of, in the person's words. */
export function untried(found: readonly PageFinding[]): string[] {
  return found.flatMap((f) => (f.ok === "not_tried" && (f.check in LOOKS || f.check in USES || f.check === "views") ? [t(`frame.checks.${f.check}` as MessageKey)] : []));
}

export function Checking(props: CheckingProps) {
  useLocale();
  const at = useRef<HTMLDivElement>(null), now = useRef(props), [left, setLeft] = useState<PageFinding[]>([]);
  now.current = props;
  const { space, n, language } = props;
  useEffect(() => {
    const stop = new AbortController(), box = at.current!;
    const eye = { at: box, show: showBody(box, now.current.show, n, language), ticket: (body: PageShowBody) => api.showPage(space, body), address: addressOf, signal: stop.signal };
    const run = async () => {
      setLeft([]);
      const seen = await look(eye);
      if (stop.signal.aborted) return;
      now.current.onLooked(await api.pageChecked(space, n, { found: seen.found, seconds: seen.seconds }));
      if (stop.signal.aborted) return;
      const used = await tryOut(eye);
      if (stop.signal.aborted) return;
      setLeft([...seen.found, ...used.found]);
      now.current.onUsed(await api.pageChecked(space, n, { used: used.found, seconds: used.seconds }));
    };
    run().catch((e: unknown) => {
      if (!stop.signal.aborted) now.current.onFailed(e);
    });
    return () => stop.abort();
  }, [space, n, language]);
  const words = untried(left);
  return (
    <>
      <div ref={at} className="lm-ontrial" aria-hidden="true" />
      {words.length ? <p className="lm-ontrial__left" role="status">{t("frame.checks.left", { what: andList(words) })}</p> : null}
    </>
  );
}
