// A static project's schedules and what each found, on its own report (LIFECYCLE.md, 5), not only on its
// page: each schedule with when it runs and how its last run went, then the notes it kept from its site,
// newest first. A note is a schedule's find when it carries the "found" tag and its site as its origin
// (ADR 0042). Absent while the project has no schedule; the list keeps the rows that fit and counts the rest.

import { useEffect, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { RecordItem, Routine, SpaceSummary } from "../../lib/contract";
import { ROUTINES_IDLE, useMain } from "../../main/store";
import { t } from "../locale/t";
import { since } from "../places/load";
import { Fit } from "../places/parts";
import { nextLine, runLine } from "../places/project/routineWords";
import { useNow } from "../places/project/Routines";
import { hostOf } from "../places/project/Sites";
import type { PanelDef } from "../shell/types";
import { Blind, originOf, whenLine } from "./Schedules";
import "./standing.css";

/** The tag a schedule's find carries (`routines/fetch.py` TAG). */
const FOUND = "found";

/** A site however it is reached: a schedule that moved to https or `www.` keeps what it found before. */
const siteOf = (origin: string): string => origin.replace(/^https?:\/\/(www\.)?/, "");

/** The notes schedules kept, by the site they came from: each note is read once, however many schedules there are. */
function bySite(notes: readonly RecordItem[]): Map<string, RecordItem[]> {
  const sites = new Map<string, RecordItem[]>();
  for (const note of notes) {
    const tags = note.body.tags;
    if (!Array.isArray(tags) || !tags.includes(FOUND) || note.origin?.kind !== "site") continue;
    const site = siteOf(note.origin.ref);
    const there = sites.get(site);
    if (there) there.push(note);
    else sites.set(site, [note]);
  }
  return sites;
}

const textOf = (v: unknown): string => (typeof v === "string" ? v : "");

/** The figure the person asked about, and what it was before it changed: both said by name to a screen
 *  reader, struck and plain to the eye. */
function Figure({ note }: { note: RecordItem }) {
  const now = textOf(note.body.figure);
  const was = textOf(note.body.figure_was);
  if (!now) return null;
  if (!was) return <bdi className="lm-st-figure">{now}</bdi>;
  return (
    <span className="lm-st-figure">
      <span className="lm-st-said">{t("standing.finds.was")}</span>
      <s>
        <bdi>{was}</bdi>
      </s>{" "}
      <span aria-hidden="true" className="lm-st-to">
        →
      </span>{" "}
      <span className="lm-st-said">{t("standing.finds.now")}</span>
      <b>
        <bdi>{now}</bdi>
      </b>
    </span>
  );
}

const titleOf = (note: RecordItem): string => (typeof note.body.title === "string" && note.body.title) || note.key;

export function useFindsPanel(project: SpaceSummary | null): PanelDef | null {
  const spaceId = project?.id ?? "";
  const routines = useMain((s) => s.routines[spaceId]) ?? ROUTINES_IDLE;
  const loadRoutines = useMain((s) => s.loadRoutines);
  const now = useNow();
  const mine = useMemo(() => routines.list.filter((r) => r.kind === "fetch"), [routines.list]);
  // a run that ended keeps notes: they are read again
  const ran = mine.map((r) => r.last_run?.id ?? "").join(" ");
  const [notes, setNotes] = useState<{ spaceId: string; list: RecordItem[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [n, setN] = useState(0);

  useEffect(() => {
    if (spaceId) void loadRoutines(spaceId);
  }, [spaceId, loadRoutines]);

  useEffect(() => {
    if (!spaceId || !mine.length) return;
    let live = true;
    api.spaceRecords(spaceId, "note").then(
      (list) => {
        if (!live) return;
        setNotes({ spaceId, list });
        setFailed(false);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [spaceId, mine.length, ran, n]);

  const list = notes?.spaceId === spaceId ? notes.list : null;
  const sites = useMemo(() => bySite(list ?? []), [list]);
  // the hours said beside each move with the minute; the notes were read when they came
  return useMemo(() => {
    if (!project || !mine.length) return null;
    const foundBy = (r: Routine): RecordItem[] => sites.get(siteOf(originOf(r.url))) ?? [];
    const n = [...new Set(mine.map((r) => siteOf(originOf(r.url))))].reduce((sum, site) => sum + (sites.get(site)?.length ?? 0), 0);
    return {
      id: "finds",
      title: t("standing.finds.title"),
      sub: list ? t("standing.finds.sum", { n }) : undefined,
      span: 4, // beside the answer a project was kept with, or among the report's parts
      rows: 2,
      state: failed && !list ? "error" : list ? "ready" : "loading",
      wait: t("standing.finds.reading"),
      problem: t("standing.finds.problem"),
      retry: () => setN((x) => x + 1),
      body: list ? (
        <div className="lm-pl-stack lm-st-body">
          <Fit as="ul" className="lm-st-list">
            {mine.flatMap((r) => [
              <li key={r.id} className="lm-st-row">
                <b dir="auto">{r.name}</b>
                <small>
                  {whenLine(r)} · <bdi>{hostOf(originOf(r.url))}</bdi> · {r.last_run ? `${runLine(r, r.last_run)} · ` : ""}
                  {nextLine(r, now)}
                </small>
                <Blind routine={r} />
              </li>,
              ...foundBy(r).map((note) => (
                <li key={note.id} className="lm-st-find" title={typeof note.body.text === "string" ? note.body.text : undefined}>
                  <b dir="auto">{titleOf(note)}</b>
                  <Figure note={note} />
                  <small>{since(note.created, now)}</small>
                </li>
              )),
              ...(foundBy(r).length ? [] : [<li key={`${r.id}-none`} className="lm-st-find lm-st-find--none">{t("standing.finds.none")}</li>]),
            ])}
          </Fit>
        </div>
      ) : undefined,
    };
  }, [project, mine, list, sites, failed, now]);
}
