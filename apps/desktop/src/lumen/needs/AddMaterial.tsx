// Filling a gap (docs/features/needs.md): a text file read here, or pasted words, sent as the person's own
// message, so what she draws from it is theirs rather than assumed. Nothing else of the file leaves the
// window, and a file that is not text is said so.

import { useState, type ChangeEvent } from "react";
import { TEXT_MAX } from "../../lib/contract";
import { numberFormat } from "../locale/format";
import { t } from "../locale/t";
import { unfocus } from "../shell/state";
import { runTurn } from "../shell/turn";

/** Bytes read from a file: enough to fill one message in any script. */
const READ_BYTES = TEXT_MAX * 4;

export function AddMaterial({ spaceId, disabled }: { spaceId: string; disabled: boolean }) {
  const [pasted, setPasted] = useState("");
  const [problem, setProblem] = useState("");
  const [read, setRead] = useState("");

  /** `bytes`: how long the whole is. When only its beginning fits, she is told so, and the person too. */
  const send = (content: string, name: string, bytes: number) => {
    const whole = `${t("once.add.message", { name })}\n${content}`;
    const cut = whole.length > TEXT_MAX || bytes > READ_BYTES;
    setPasted("");
    setProblem("");
    setRead("");
    if (!cut) {
      unfocus();
      void runTurn(whole, spaceId);
      return;
    }
    // the head is as long as its numbers, and those say what is left beside it: room for the longest first
    const said = (part: string) => {
      const pct = Math.min(99, Math.max(1, Math.round((new Blob([part]).size / bytes) * 100)));
      return { name, read: numberFormat().format(part.length), pct: numberFormat({ style: "percent" }).format(pct / 100) };
    };
    const room = TEXT_MAX - t("once.add.message.cut", said(content.slice(0, TEXT_MAX))).length - 1;
    const part = content.slice(0, room);
    setRead(t("once.add.read", said(part)));
    unfocus();
    void runTurn(`${t("once.add.message.cut", said(part))}\n${part}`.slice(0, TEXT_MAX), spaceId);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const content = await file.slice(0, READ_BYTES).text();
      if (content.includes("\u0000")) setProblem(t("once.add.binary"));
      else if (content.trim()) send(content, file.name, file.size);
    } catch {
      setProblem(t("once.add.unread"));
    }
    input.value = ""; // the same file may be chosen again
  };

  const long = pasted.length > TEXT_MAX;
  return (
    <div className="lm-on-add">
      <label className="lm-on-field">
        <span>{t("once.add.file")}</span>
        <input type="file" accept=".txt,.csv,.md,.json,.tsv,text/*" disabled={disabled} onChange={(e) => void onFile(e)} />
        <small>{t("once.add.file.help")}</small>
      </label>
      <label className="lm-on-field">
        <span>{t("once.add.paste")}</span>
        <textarea rows={6} dir="auto" value={pasted} onChange={(e) => setPasted(e.target.value)} />
      </label>
      <div className="lm-on-acts">
        <button type="button" className="lm-btn" data-primary="" disabled={disabled || !pasted.trim()} onClick={() => send(pasted, t("once.add.pasted"), new Blob([pasted]).size)}>
          {t("once.add.send")}
        </button>
        {long ? <small className="lm-on-quiet">{t("once.add.cut")}</small> : null}
      </div>
      {read ? (
        <p className="lm-on-quiet" role="status">
          {read}
        </p>
      ) : null}
      {problem ? (
        <p className="lm-on-warn" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
