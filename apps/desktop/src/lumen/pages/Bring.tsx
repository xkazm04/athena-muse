// Bringing whole files into a project: dropped, picked or pasted, one line for each that says what becomes of
// it and what could not be read, with what can be done about it beside it.

import { useRef, type FC } from "react";
import type { FileItem } from "../../lib/contract";
import { worded } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { openSheet } from "../shell/state";
import "./bring.css";
import { forget, keepIt, type Coming } from "./bringing";

export interface BringProps {
  /** The files already brought, the newest first, with `reading` and `unread`. */
  files: FileItem[];
  /** Sends one; rejects with the reason when it was not kept. */
  onBring: (file: File) => Promise<FileItem>;
  onOpen: (file: FileItem) => void;
  /** Takes the file back, with everything that was made from it. */
  onLeaveOut: (file: FileItem) => Promise<void>;
  /** Reads one again, or one she was never asked to read. */
  onRead?: (file: FileItem) => void;
  /** The person's word on how a file writes its days. */
  onDays?: (file: FileItem, order: "day_first" | "month_first") => void;
  /** On their way, or not kept and why. */
  coming?: Coming[];
  /** The ids of those being left out, which can still stay. */
  leaving?: Record<string, number>;
  /** The project is closed: what it holds is read, and nothing comes in or goes. */
  closed?: boolean;
}

const READING: Record<NonNullable<FileItem["reading"]>, MessageKey> = {
  waiting: "bring.waiting",
  read: "bring.read",
  partly: "bring.partly",
  cannot: "bring.cannot",
};

/** What another reading may mend; a locked, damaged or older kind of file would say the same again. */
const MENDS: ReadonlySet<string> = new Set(["time", "ended", "memory", "look_failed", "no_eyes", "picture"].map((c) => `files.unread.${c}`).concat("reads.gone"));
const mends = (f: FileItem) => !f.reading || (f.unread_code ?? []).some((p) => MENDS.has(p.code));

/** A day that can be read in two ways, asked with both days written out; nothing is taken for granted. */
function DaysAsk({ file, onDays }: { file: FileItem; onDays: NonNullable<BringProps["onDays"]> }) {
  if (file.days?.order !== "ask") return null;
  const shown = file.days.shown;
  const [first = 1, second = 1] = shown.split(/\D+/).map(Number);
  const said = (day: number, month: number) => t("bring.days.is", { day, month: t(`bring.month.${month}` as MessageKey) });
  return (
    <div className="lm-br-ask" role="group" aria-label={t("bring.days.ask", { shown })}>
      <p>{t("bring.days.ask", { shown })}</p>
      <button type="button" className="lm-btn" onClick={() => onDays(file, "day_first")}>
        {said(first, second)}
      </button>
      <button type="button" className="lm-btn" onClick={() => onDays(file, "month_first")}>
        {said(second, first)}
      </button>
    </div>
  );
}

function Line({ file, leaving, ...on }: { file: FileItem; leaving: boolean } & Pick<BringProps, "onOpen" | "onLeaveOut" | "onRead" | "onDays" | "closed">) {
  if (leaving)
    return (
      <li className="lm-br-line" data-leaving="">
        <p className="lm-br-name">
          <b dir="auto">{file.name}</b>
          <span role="status">{t("bring.leaving")}</span>
        </p>
        <div className="lm-br-do">
          <button type="button" className="lm-btn" onClick={() => keepIt(file.id)}>
            {t("bring.undo")}
          </button>
        </div>
      </li>
    );
  const said = worded({ unread: file.unread_code?.map(() => "") ?? (file.unread ? [file.unread] : []), unread_code: file.unread_code }).unread;
  const asks = !!file.ask && file.reading === "cannot";
  const readable = file.reading === "read" || file.reading === "partly";
  return (
    <li className="lm-br-line" data-reading={asks ? "asks" : (file.reading ?? "kept")}>
      <p className="lm-br-name">
        <b dir="auto">{file.name}</b>
        <span role="status">{t(asks ? "bring.asks" : file.reading ? READING[file.reading] : "bring.kept")}</span>
      </p>
      {file.reading !== "waiting" && said.length ? (
        <ul className="lm-br-unread">
          {said.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : null}
      {on.onDays && !on.closed ? <DaysAsk file={file} onDays={on.onDays} /> : null}
      <div className="lm-br-do">
        {readable ? (
          <button type="button" className="lm-btn" aria-label={t("bring.open.label", { name: file.name })} onClick={() => on.onOpen(file)}>
            {t("bring.open")}
          </button>
        ) : null}
        {file.ask && !on.closed ? (
          <button type="button" className="lm-btn" onClick={() => openSheet(file.ask)}>
            {t("bring.agree")}
          </button>
        ) : null}
        {on.onRead && !on.closed && !file.ask && file.reading !== "waiting" && mends(file) ? (
          <button type="button" className="lm-btn" onClick={() => on.onRead?.(file)}>
            {t(file.reading ? "bring.again" : "bring.readIt")}
          </button>
        ) : null}
        {on.closed ? null : (
          <button type="button" className="lm-link" aria-label={t("bring.leave.label", { name: file.name })} title={t("bring.leave.title")} onClick={() => void on.onLeaveOut(file)}>
            {t("bring.leave")}
          </button>
        )}
      </div>
    </li>
  );
}

export const Bring: FC<BringProps> = ({ files, onBring, coming = [], leaving = {}, closed = false, ...on }) => {
  const pick = useRef<HTMLInputElement>(null);
  return (
    <div className="lm-br">
      {closed ? (
        <p className="lm-br-lead">{t("bring.closed")}</p>
      ) : (
        <div className="lm-br-drop">
          <p>{t("bring.lead")}</p>
          <button type="button" className="lm-btn" onClick={() => pick.current?.click()}>
            {t("bring.pick")}
          </button>
          <input
            ref={pick}
            type="file"
            multiple
            hidden
            aria-label={t("bring.pick")}
            onChange={(e) => {
              const chosen = Array.from(e.target.files ?? []);
              e.target.value = ""; // the same file can be chosen again
              void (async () => {
                for (const file of chosen) await onBring(file).catch(() => undefined); // its line says why
              })();
            }}
          />
        </div>
      )}
      {coming.length || files.length ? (
        <ul className="lm-br-lines" aria-label={t("bring.files")}>
          {coming.map((c) => (
            <li key={`c${c.key}`} className="lm-br-line" data-reading={c.why ? "cannot" : "waiting"}>
              <p className="lm-br-name">
                <b dir="auto">{c.name}</b>
                <span role={c.why ? "alert" : "status"}>{c.why ? t("bring.notKept") : t("bring.coming")}</span>
              </p>
              {c.why ? (
                <>
                  <p className="lm-br-why">{c.why}</p>
                  <div className="lm-br-do">
                    <button type="button" className="lm-link" onClick={() => forget(c.key)}>
                      {t("bring.dismiss")}
                    </button>
                  </div>
                </>
              ) : null}
            </li>
          ))}
          {files.map((f) => (
            <Line key={f.id} file={f} leaving={f.id in leaving} closed={closed} {...on} />
          ))}
        </ul>
      ) : (
        <p className="lm-br-none">{t("bring.none")}</p>
      )}
    </div>
  );
};
