// The files a window hears and speaks with by itself (ADR 0112), as Settings shows them: what they take on this
// computer, and one button that deletes them. They come back only when the person says yes to them again.

import { useState } from "react";
import { create } from "zustand";
import * as api from "../../lib/api";
import type { LivePart, LiveStatus } from "../../lib/contract";
import { t } from "../locale/t";
import { onLiveStatus } from "../voice/status";
import { Refused } from "./parts";
import { useWrites } from "./reads";

const PARTS: readonly LivePart[] = ["ears", "voice"];

/** `deleted`: they went while this window was open, so their row stays to say so. */
export const useVoiceFiles = create<{ files: LiveStatus | null; deleted: boolean }>()(() => ({ files: null, deleted: false }));

const take = (files: LiveStatus | undefined): void => {
  if (files?.ears && files.voice) useVoiceFiles.setState({ files });
};

/** Reads how they stand and follows every change, until the returned function is called. */
export function watchVoiceFiles(): () => void {
  const off = onLiveStatus(take);
  void (async () => {
    try {
      take(await api.liveStatus());
    } catch {
      // not read: there is no row, and nothing is promised
    }
  })();
  return off;
}

const there = (files: LiveStatus | null): LivePart[] => PARTS.filter((p) => files?.[p].state === "ready" || files?.[p].state === "broken");
const coming = (files: LiveStatus | null): boolean => PARTS.some((p) => files?.[p].state === "installing");

/** What they take in megabytes, or 0 where one of them is not as it was downloaded and its size is not known. */
export const sizeOf = (files: LiveStatus | null): number =>
  there(files).some((p) => files![p].state === "broken") ? 0 : there(files).reduce((sum, p) => sum + files![p].size_mb, 0);

/** The row's value; null where there is nothing to show a row for. */
export function filesLine(files: LiveStatus | null, deleted: boolean): string | null {
  if (coming(files)) return t("settings.voice.state.installing");
  if (there(files).length) return sizeOf(files) ? t("settings.voice.files.size", { n: sizeOf(files) }) : t("settings.voice.state.broken");
  return deleted ? t("settings.voice.files.none") : null;
}

export function VoiceFiles() {
  const files = useVoiceFiles((s) => s.files);
  const [asking, setAsking] = useState(false);
  const writes = useWrites();
  const mb = sizeOf(files);
  const remove = () =>
    void writes.run("files", async () => {
      // as they stand by now: the same call stops a download, and one may have begun since
      const now = await api.liveStatus();
      take(now);
      if (coming(now)) return;
      for (const part of there(now)) take(await api.removeLive(part));
      useVoiceFiles.setState({ deleted: true });
    }).then(() => setAsking(false));

  return (
    <section className="lm-st-sec" aria-label={t("settings.t.voice_files")}>
      {coming(files) ? (
        <p role="status">{t("settings.voice.files.coming")}</p>
      ) : !there(files).length ? (
        <p role="status">{t("settings.voice.files.gone")}</p>
      ) : asking ? (
        <>
          <p>{t("settings.voice.files.sure")}</p>
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" data-danger="" disabled={writes.busy !== null} onClick={remove}>
              {t(writes.busy ? "settings.voice.files.deleting" : "settings.voice.files.yes")}
            </button>
            <button type="button" className="lm-btn lm-st-mini" autoFocus disabled={writes.busy !== null} onClick={() => setAsking(false)}>
              {t("settings.voice.files.no")}
            </button>
          </div>
        </>
      ) : (
        <div className="lm-st-acts">
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {mb ? t("settings.voice.files.delete", { n: mb }) : t("settings.voice.files.deleteAll")}
          </button>
        </div>
      )}
      <Refused reason={writes.refused.files} />
    </section>
  );
}
