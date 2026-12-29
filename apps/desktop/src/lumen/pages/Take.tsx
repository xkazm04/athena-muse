// What a page gave to take away: texts, tables, calendars and papers, as files of the person's own. Each can be saved
// where the person keeps their files, or taken out again.

import { useRef, useState, type FC } from "react";
import type { FileItem } from "../../lib/contract";
import { when } from "../settings/parts";
import { comma } from "../locale/format";
import { refusal } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { useKeepFocus } from "../shell/parts";

export interface TakeProps {
  /** The newest first. */
  files: FileItem[];
  /** Saves a copy of it outside Athena. */
  onOpen: (file: FileItem) => Promise<void>;
  onLeave: (file: FileItem) => Promise<void>;
  onClose: () => void;
}

const WHAT: Readonly<Record<string, MessageKey>> = { "text/plain": "say.take.text", "text/csv": "say.take.table", "text/calendar": "say.take.calendar", "text/html": "say.take.paper" };

export const Take: FC<TakeProps> = ({ files, onOpen, onLeave, onClose }) => {
  const box = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState(""), [sure, setSure] = useState("");
  useKeepFocus(box, true);
  const go = (work: Promise<void>, done: string) => void work.then(() => setSaid(done), (e: unknown) => setSaid(refusal(e, t("frame.not_kept.other"))));
  return (
    <div ref={box} className="lm-take" role="dialog" aria-modal="true" aria-label={t("say.take")} tabIndex={-1} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())}>
      <header>
        <h2>{t("say.take")}</h2>
        <button type="button" className="lm-btn" onClick={onClose}>{t("frame.close")}</button>
      </header>
      {files.length ? (
        <ul role="list">
          {files.map((f) => (
            <li key={f.id}>
              <span className="lm-take__what">
                <b dir="auto">{f.name}</b>
                <small>{t(WHAT[f.mime] ?? "say.take.text")}{comma()}{when(f.created)}</small>
              </span>
              <button type="button" className="lm-btn" aria-label={t("say.take.save.of", { name: f.name })} onClick={() => go(onOpen(f), t("say.take.saved", { name: f.name }))}>{t("say.take.save")}</button>
              {sure === f.id ? (
                <button type="button" className="lm-btn" aria-label={t("say.take.sure.of", { name: f.name })} onClick={() => go(onLeave(f), t("say.take.gone", { name: f.name }))}>{t("say.take.sure")}</button>
              ) : (
                <button type="button" className="lm-link" aria-label={t("say.take.leave.of", { name: f.name })} onClick={() => setSure(f.id)}>{t("say.take.leave")}</button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{t("say.take.none")}</p>
      )}
      <p className="lm-take__said" role="status">{said}</p>
    </div>
  );
};
