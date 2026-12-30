// Yours: a name, written on the line, and one line about whoever it is, if the person likes (ADR 0192).

import { ATHENA_LINE_MAX, ATHENA_NAME_MAX } from "../../lib/contract";
import { t } from "../locale/t";

interface Props {
  name: string;
  line: string;
  busy: boolean;
  onName(name: string): void;
  onLine(line: string): void;
  /** `wear`: whoever it is stands in the whole app from now on. */
  onFinish(wear: boolean): void;
}

export function Yours({ name, line, busy, onName, onLine, onFinish }: Props) {
  const none = busy || !name.trim();
  return (
    <form
      className="lm-mk-yours"
      onSubmit={(e) => {
        e.preventDefault();
        if (!none) onFinish(true);
      }}
    >
      <input className="lm-mk-name" value={name} maxLength={ATHENA_NAME_MAX} placeholder={t("making.name")} aria-label={t("making.name")} dir={name ? "auto" : undefined} autoComplete="off" onChange={(e) => onName(e.target.value)} />
      <input className="lm-mk-line" value={line} maxLength={ATHENA_LINE_MAX} placeholder={t("making.line")} aria-label={t("making.line")} dir={line ? "auto" : undefined} autoComplete="off" onChange={(e) => onLine(e.target.value)} />
      <div className="lm-mk-under__row">
        <button type="submit" className="lm-mt-go" disabled={none}>
          {t("making.wear")}
        </button>
        <button type="button" className="lm-mt-go" data-plain="" disabled={none} onClick={() => onFinish(false)}>
          {t("making.later")}
        </button>
      </div>
    </form>
  );
}
