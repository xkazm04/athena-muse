// Settings · Version (ADR NEXT-wpb): the version that runs, what the last look for a newer one said and when, a look
// now, and the switch. Nothing is downloaded or installed here: a newer version's page opens in the browser.

import { useEffect } from "react";
import * as api from "../../lib/api";
import type { UpdateState, UpdateView } from "../../lib/contract";
import { openExternal } from "../../lib/windows";
import { t, type MessageKey } from "../locale/t";
import { followUpdates, lookNow, readUpdates, useUpdates } from "../shell/updates";
import { useLabSettings } from "./lab";
import { Glance, Refused, Section, Switch, when } from "./parts";
import { panelState, useWrites } from "./reads";
import type { ItemDef } from "./types";

const SAYS: Record<Exclude<UpdateState, "newer">, MessageKey> = {
  development: "settings.version.development",
  off: "settings.version.off",
  local_only: "settings.version.local",
  unread: "settings.version.unread",
  current: "settings.version.current",
  failed: "settings.version.failed",
};
/** The states in which nobody is asked, so there is nothing to press. */
const QUIET: readonly UpdateState[] = ["development", "off", "local_only"];

const says = (v: UpdateView) => (v.state === "newer" ? t("update.out", { version: v.latest ?? "" }) : t(SAYS[v.state]));

export function useVersionItem(): ItemDef {
  const read = useUpdates();
  useEffect(followUpdates, []);
  const v = read.value;
  return {
    id: "version",
    title: t("settings.version.title"),
    question: t("settings.version.question"),
    span: 4,
    state: panelState(read),
    problem: read.problem,
    retry: () => void readUpdates(),
    glance: v ? <Glance figure={<bdi>{v.version}</bdi>} line={says(v)} /> : null,
    detail: () => (v ? <Detail view={v} /> : null),
    about: () => (
      <>
        <p>{t("settings.version.about")}</p>
        <p>{t("settings.version.about.often")}</p>
      </>
    ),
  };
}

function Detail({ view }: { view: UpdateView }) {
  const settings = useLabSettings();
  const { load } = settings;
  useEffect(() => void load(), [load]);
  const writes = useWrites();
  const looks = settings.value?.find((s) => s.key === "update_check");
  const turn = (on: boolean) =>
    void writes.run("look", async () => {
      settings.put(await api.setUsageSetting("update_check", on));
      await readUpdates();
    });
  const { url } = view;
  return (
    <>
      <Section title={t("settings.version.this")}>
        <p className="lm-st-figure">
          <bdi>{view.version}</bdi>
        </p>
      </Section>
      <Section title={t("settings.version.newer")} hint={t("settings.version.newer.hint")}>
        <p>{says(view)}</p>
        {view.checked_at ? <p className="lm-st-hint">{t("settings.version.when", { when: when(view.checked_at) })}</p> : null}
        <div className="lm-st-acts">
          {QUIET.includes(view.state) ? null : (
            <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === "now"} onClick={() => void writes.run("now", lookNow)}>
              {writes.busy === "now" ? t("settings.version.looking") : t("settings.version.now")}
            </button>
          )}
          {view.state === "newer" && url ? (
            <button type="button" className="lm-btn lm-st-mini" onClick={() => void openExternal(url)}>
              {t("update.open")}
            </button>
          ) : null}
        </div>
        <Refused reason={writes.refused.now} />
        {looks ? <Switch on={looks.value === true} label={t("settings.version.switch")} hint={t("settings.version.switch.hint")} onChange={turn} busy={writes.busy === "look"} /> : null}
        <Refused reason={writes.refused.look} what={t("settings.version.switch")} />
      </Section>
    </>
  );
}
