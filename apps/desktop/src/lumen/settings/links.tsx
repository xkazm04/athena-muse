// Settings · Connected apps (ADR 0068): a desktop app on this computer (Claude Desktop, ChatGPT) reaches
// Athena until the person revokes it. The person names it, ticks what it may do, chooses its projects or
// every one, and signs one card in the trusted frame; until then it is waiting and can do nothing. Its
// settings hold no secret, so they can be shown again and copied.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import { LINKS_MAX, LINK_LABEL_MAX, type Link, type LinkConfig, type LinkTool } from "../../lib/contract";
import { useMain } from "../../main/store";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { openSheet } from "../shell/state";
import { Glyph } from "../setup/marks";
import { useFound } from "../places/parts";
import { CopyButton, Field, Refused, Section, when } from "./parts";
import { createRead, panelState, useWrites } from "./reads";
import type { ItemDef } from "./types";

export const useLinks = createRead(() => api.links());

const TOOLS: readonly LinkTool[] = ["projects_list", "cards_waiting", "routines_list", "show_report", "ask_athena", "routine_run", "project_propose", "card_status", "devices_list", "device_connect", "device_connect_status", "device_message", "device_check", "project_show", "project_add", "project_configure", "project_plan", "project_share", "project_offers", "project_take", "work_settings", "project_page", "project_page_put", "project_page_back", "setup_show", "setup_change"];
const TOOL_WORDS: Record<LinkTool, [MessageKey, MessageKey]> = {
  projects_list: ["settings.links.tool.projects_list", "settings.links.tool.projects_list.hint"],
  cards_waiting: ["settings.links.tool.cards_waiting", "settings.links.tool.cards_waiting.hint"],
  routines_list: ["settings.links.tool.routines_list", "settings.links.tool.routines_list.hint"],
  show_report: ["settings.links.tool.show_report", "settings.links.tool.show_report.hint"],
  ask_athena: ["settings.links.tool.ask_athena", "settings.links.tool.ask_athena.hint"],
  routine_run: ["settings.links.tool.routine_run", "settings.links.tool.routine_run.hint"],
  project_propose: ["settings.links.tool.project_propose", "settings.links.tool.project_propose.hint"],
  card_status: ["settings.links.tool.card_status", "settings.links.tool.card_status.hint"],
  devices_list: ["settings.links.tool.devices_list", "settings.links.tool.devices_list.hint"],
  device_connect: ["settings.links.tool.device_connect", "settings.links.tool.device_connect.hint"],
  device_connect_status: ["settings.links.tool.device_connect_status", "settings.links.tool.device_connect_status.hint"],
  device_message: ["settings.links.tool.device_message", "settings.links.tool.device_message.hint"],
  device_check: ["settings.links.tool.device_check", "settings.links.tool.device_check.hint"],
  project_show: ["settings.links.tool.project_show", "settings.links.tool.project_show.hint"],
  project_add: ["settings.links.tool.project_add", "settings.links.tool.project_add.hint"],
  project_configure: ["settings.links.tool.project_configure", "settings.links.tool.project_configure.hint"],
  project_plan: ["settings.links.tool.project_plan", "settings.links.tool.project_plan.hint"],
  project_share: ["settings.links.tool.project_share", "settings.links.tool.project_share.hint"],
  project_offers: ["settings.links.tool.project_offers", "settings.links.tool.project_offers.hint"],
  project_take: ["settings.links.tool.project_take", "settings.links.tool.project_take.hint"],
  work_settings: ["settings.links.tool.work_settings", "settings.links.tool.work_settings.hint"],
  project_page: ["settings.links.tool.project_page", "settings.links.tool.project_page.hint"],
  project_page_put: ["settings.links.tool.project_page_put", "settings.links.tool.project_page_put.hint"],
  project_page_back: ["settings.links.tool.project_page_back", "settings.links.tool.project_page_back.hint"],
  setup_show: ["settings.links.tool.setup_show", "settings.links.tool.setup_show.hint"],
  setup_change: ["settings.links.tool.setup_change", "settings.links.tool.setup_change.hint"],
};
/** What a new link is offered ticked: reading, never running or asking. */
const READS: readonly LinkTool[] = ["projects_list", "cards_waiting", "show_report", "card_status"];
const STATE: Record<Link["state"], [MessageKey, "good" | "warn" | undefined]> = {
  waiting: ["settings.links.state.waiting", "warn"],
  active: ["settings.links.state.active", "good"],
  revoked: ["settings.links.state.revoked", undefined],
};

export function useLinksItem(): ItemDef {
  const r = useLinks();
  useEffect(() => {
    if (r.state === "idle") void useLinks.getState().load();
  }, [r.state]);
  const live = (r.value ?? []).filter((l) => l.state !== "revoked");
  const waiting = live.filter((l) => l.state === "waiting");
  return {
    id: "links",
    title: t("settings.links.title"),
    state: panelState(r, r.value !== null && live.length === 0),
    problem: r.problem,
    retry: () => void useLinks.getState().load(),
    standing: !r.value ? undefined : waiting.length ? "missing" : live.length ? "done" : "todo",
    word: waiting.length ? t("settings.links.waitingN", { n: waiting.length }) : undefined,
    detail: () => <LinksDetail />,
    about: () => <LinksAbout />,
  };
}

function LinksDetail() {
  const list = useLinks((r) => r.value);
  if (!list) return null;
  const live = list.filter((l) => l.state !== "revoked");
  const gone = list.filter((l) => l.state === "revoked");
  return (
    <>
      {live.length ? (
        <Section title={t("settings.links.list")}>
          <ul className="lm-st-list">
            {live.map((l) => (
              <LinkRow key={l.id} link={l} />
            ))}
          </ul>
        </Section>
      ) : null}
      {live.length < LINKS_MAX ? <NewLink /> : <p className="lm-st-hint">{t("settings.links.full", { n: LINKS_MAX })}</p>}
      {gone.length ? (
        <Section title={t("settings.links.revoked")}>
          <ul className="lm-st-list">
            {gone.map((l) => (
              <LinkRow key={l.id} link={l} />
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

function LinkRow({ link }: { link: Link }) {
  const spaces = useMain((s) => s.spaces);
  const writes = useWrites();
  const [config, setConfig] = useState<LinkConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [word, tone] = STATE[link.state];
  const where = link.space_ids?.length ? link.space_ids.map((id) => spaces.find((s) => s.id === id)?.name ?? id).join(comma()) : t("settings.links.every");
  const show = () => {
    setOpen(!open);
    if (!config && !open)
      void writes.run("config", async () => {
        setConfig(await api.linkConfig(link.id));
      });
  };
  return (
    <li className="lm-st-item" data-open={open ? "" : undefined}>
      <span className="lm-st-mark">{Glyph.layers}</span>
      <span className="lm-st-item__words">
        <b>
          {link.label}
          <span className="lm-st-state" data-s={tone}>
            {t(word)}
          </span>
        </b>
        <small>{t("settings.links.may", { tools: link.tools.map((x) => t(TOOL_WORDS[x][0]).toLowerCase()).join(comma()) })}</small>
        <small>{t("settings.links.where", { where })}</small>
        <small>
          {link.state === "revoked"
            ? t("settings.links.revokedAt", { when: when(link.revoked) })
            : link.last_used
              ? t("settings.links.used", { when: when(link.last_used) })
              : t("settings.links.unused", { when: when(link.created) })}
        </small>
      </span>
      <span className="lm-st-item__acts">
        {link.state === "waiting" && link.card_id ? (
          <button type="button" className="lm-btn lm-st-mini" data-primary="" onClick={() => openSheet(link.card_id)}>
            {t("settings.links.sign")}
          </button>
        ) : null}
        {link.state !== "revoked" ? (
          <>
            <button type="button" className="lm-btn lm-st-mini" aria-expanded={open} onClick={show}>
              {t("settings.links.howTo")}
            </button>
            <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
              {t("settings.links.revoke")}
            </button>
          </>
        ) : null}
      </span>
      {asking ? (
        <div className="lm-st-item__more" role="group" aria-label={t("settings.links.revokeAsk", { name: link.label })}>
          <p className="lm-st-hint">{t("settings.links.revokeWhy", { name: link.label })}</p>
          <div className="lm-st-acts">
            <button
              type="button"
              className="lm-btn lm-st-mini"
              data-danger=""
              disabled={writes.busy === "revoke"}
              onClick={() =>
                void writes.run("revoke", async () => {
                  await api.revokeLink(link.id);
                  setAsking(false);
                  await useLinks.getState().load();
                })
              }
            >
              {t("settings.links.revokeYes")}
            </button>
            <button type="button" className="lm-btn lm-st-mini" onClick={() => setAsking(false)}>
              {t("settings.links.keep")}
            </button>
          </div>
        </div>
      ) : null}
      {open ? (
        <div className="lm-st-item__more">
          {config ? (
            <>
              <p className="lm-st-hint">{t("settings.links.claude")}</p>
              <pre className="lm-st-code">{config.claude_desktop}</pre>
              <div className="lm-st-acts">
                <CopyButton text={config.claude_desktop} label={t("settings.links.copyClaude")} />
              </div>
              <p className="lm-st-hint">{t("settings.links.chatgpt")}</p>
              <pre className="lm-st-code">{config.chatgpt}</pre>
              <div className="lm-st-acts">
                <CopyButton text={config.chatgpt} label={t("settings.links.copyChatgpt")} />
              </div>
              {config.claude_code ? (
                <>
                  <p className="lm-st-hint">{t("settings.links.claudeCode")}</p>
                  <pre className="lm-st-code" dir="ltr">
                    {config.claude_code}
                  </pre>
                  <div className="lm-st-acts">
                    <CopyButton text={config.claude_code} label={t("settings.links.copyClaudeCode")} />
                  </div>
                </>
              ) : null}
            </>
          ) : writes.refused.config ? null : (
            <p className="lm-st-hint" role="status">
              {t("settings.reading")}
            </p>
          )}
        </div>
      ) : null}
      {writes.refused.config || writes.refused.revoke ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.config ?? writes.refused.revoke} />
        </div>
      ) : null}
    </li>
  );
}

function NewLink() {
  const spaces = useMain((s) => s.spaces);
  const { list, box, foot } = useFound(spaces);
  const writes = useWrites();
  const [label, setLabel] = useState("");
  const [tools, setTools] = useState<LinkTool[]>([...READS]);
  const [every, setEvery] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const ready = label.trim().length > 0 && tools.length > 0 && (every || chosen.length > 0);
  const add = () =>
    void writes.run("add", async () => {
      const link = await api.addLink({ label: label.trim(), tools, ...(every ? {} : { space_ids: chosen }) });
      setLabel("");
      await useLinks.getState().load();
      if (link.card_id) openSheet(link.card_id);
    });
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <Section title={t("settings.links.new")} hint={t("settings.links.new.hint")}>
      <Field label={t("settings.links.name")} hint={t("settings.links.name.hint", { n: LINK_LABEL_MAX })}>
        {(p) => <input {...p} className="lm-st-input" maxLength={LINK_LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} />}
      </Field>
      <div className="lm-st-opts" role="group" aria-label={t("settings.links.tools")}>
        {TOOLS.map((x) => (
          <button key={x} type="button" role="checkbox" aria-checked={tools.includes(x)} className="lm-st-opt" onClick={() => setTools(toggle(tools, x))}>
            <span className="lm-st-opt__words">
              <b>{t(TOOL_WORDS[x][0])}</b>
              <small>{t(TOOL_WORDS[x][1])}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="lm-st-opts" role="group" aria-label={t("settings.links.projects")}>
        <button type="button" role="checkbox" aria-checked={every} className="lm-st-opt" onClick={() => setEvery(!every)}>
          <span className="lm-st-opt__words">
            <b>{t("settings.links.every")}</b>
            <small>{t("settings.links.every.hint")}</small>
          </span>
        </button>
        {every ? null : box}
        {!every
          ? list.map((s) => (
              <button key={s.id} type="button" role="checkbox" aria-checked={chosen.includes(s.id)} className="lm-st-opt" onClick={() => setChosen(toggle(chosen, s.id))}>
                <span className="lm-st-opt__words">
                  <b dir="auto">{s.name}</b>
                </span>
              </button>
            ))
          : null}
        {every ? null : foot}
      </div>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={!ready || writes.busy === "add"} onClick={add}>
          {writes.busy === "add" ? t("settings.saving") : t("settings.links.add")}
        </button>
        <span className="lm-st-hint">{t("settings.links.add.hint")}</span>
      </div>
      <Refused reason={writes.refused.add} what={t("settings.links.new")} />
    </Section>
  );
}

function LinksAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.links.about.lead")}</p>
      <p>{t("settings.links.about.sign")}</p>
      <p>{t("settings.links.about.words")}</p>
      <p>{t("settings.links.about.limits")}</p>
    </>
  );
}
