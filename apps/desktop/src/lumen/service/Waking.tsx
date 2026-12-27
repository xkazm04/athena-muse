// The first thing anybody sees of her: the window in the light the person has, and her line across the middle of
// it, exactly where the first meeting has it (ADR 0113). While her service starts, a light goes along the line.
// Words come only when it takes long enough to wonder; a start that fails says why, under the same line. Whatever
// comes next, the meeting or the app, takes over from the line without a cut.

import { useEffect, useState } from "react";
import { ServiceDown, UNREACHABLE } from "../../lib/daemon";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { resolvePrefs, useLocalPrefs } from "../prefs";
import { WindowControls } from "../shell/WindowControls";
import { LastWords } from "./LastWords";
import { SLOW_AFTER_MS, whyOf } from "./words";
import "../theme/palette";
import "./waking.css";

interface Props {
  /** Something of hers stands in the window: the line gives way to it. */
  gone: boolean;
  /** Why she did not start. */
  failed: { error: unknown } | null;
  onRetry(): void;
}

export function Waking({ gone, failed, onRetry }: Props) {
  const [there, setThere] = useState(true);
  const [slow, setSlow] = useState(false);
  const settings = useMain((s) => s.settings);
  const { local, session } = useLocalPrefs();
  const waits = !gone && !failed;

  useEffect(() => {
    if (!gone) setThere(true);
  }, [gone]);

  useEffect(() => {
    if (!waits) return;
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waits]);

  if (gone && !there) return null;
  const down = failed?.error instanceof ServiceDown ? failed.error : null;
  return (
    <div
      className="lm-wake"
      data-lumen=""
      data-palette={resolvePrefs(settings, local, session).palette}
      data-gone={gone ? "" : undefined}
      aria-hidden={gone || undefined}
      onTransitionEnd={(e) => gone && e.target === e.currentTarget && setThere(false)}
    >
      <span className="lm-wake__strip" data-strip="" aria-hidden="true" />
      <span className="lm-wake__line" aria-hidden="true">
        {waits ? <i /> : null}
      </span>
      {failed ? (
        <div className="lm-wake__say">
          <p role="alert">{down ? whyOf(down) : reasonOf(failed.error, UNREACHABLE)}</p>
          {down ? (
            <p className="lm-wake__fine">
              <LastWords words={down.words} />
            </p>
          ) : null}
          <button type="button" className="lm-btn" onClick={onRetry}>
            {t("service.retry")}
          </button>
        </div>
      ) : (
        <div className="lm-wake__say" data-soon="">
          <p role="status">{t("service.waking")}</p>
          <p className="lm-wake__fine" role="status">
            {slow ? t("service.slow") : null}
          </p>
        </div>
      )}
      <WindowControls />
    </div>
  );
}
