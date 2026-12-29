// Every page she wrote for a project, and the way back to an older one.

import { useRef, useState, type FC } from "react";
import type { PageVersion } from "../../lib/contract";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import { useKeepFocus } from "../shell/parts";
import { toKnow } from "./Progress";
import { dayWords } from "./saying";

export interface VersionsProps {
  /** The newest first; one of them is `used`. */
  versions: PageVersion[];
  /** Shows version `n`; no record changes. */
  onUse: (n: number) => Promise<void>;
  onClose: () => void;
  /** A whole new page; absent while one is being written. */
  onAnew?: () => Promise<void>;
}

/** Why there is this one: what was asked for, or who made it. */
const words = (v: PageVersion, first: boolean) =>
  v.by === "back" ? t("pages.versions.back") : v.asked || t(v.by === "file" ? "pages.versions.file" : v.by === "person" ? "pages.versions.person" : first ? "pages.versions.first" : "pages.versions.mended");

export const Versions: FC<VersionsProps> = ({ versions, onUse, onClose, onAnew }) => {
  const box = useRef<HTMLDivElement>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState("");
  useKeepFocus(box, true);
  const press = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setWhy("");
    work().then(onClose, (e: unknown) => (setWhy(refusal(e, t("frame.not_kept.other"))), setBusy(false)));
  };
  const oldest = versions.at(-1)?.n;
  return (
    <div ref={box} className="lm-versions" role="dialog" aria-modal="true" aria-label={t("pages.versions.title")} tabIndex={-1} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())}>
      <header>
        <h2>{t("pages.versions.title")}</h2>
        <button type="button" className="lm-btn" onClick={onClose}>{t("pages.making.close")}</button>
      </header>
      <p>{t("pages.versions.lead")}</p>
      <ol>
        {versions.map((v) => (
          <li key={v.n} data-used={v.used ? "" : undefined}>
            <span><b dir="auto">{words(v, v.n === oldest)}</b><small>{dayWords(v.day)}</small>{v.used && v.by !== "back" && toKnow(v.found).length ? <small className="lm-versions__know">{toKnow(v.found).join(" ")}</small> : null}</span>
            {v.used ? <em>{t("pages.versions.used")}</em> : <button type="button" className="lm-btn" disabled={busy} onClick={() => press(() => onUse(v.n))}>{t("pages.versions.use")}</button>}
          </li>
        ))}
      </ol>
      {why ? <p role="alert">{why}</p> : null}
      {onAnew ? (
        <footer>
          <p>{t("pages.versions.anew.lead")}</p>
          <button type="button" className="lm-btn" disabled={busy} onClick={() => press(onAnew)}>{t("pages.versions.anew")}</button>
        </footer>
      ) : null}
    </div>
  );
};
