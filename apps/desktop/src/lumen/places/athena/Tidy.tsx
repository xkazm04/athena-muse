// What she did with her memory by herself (ADR 0180), told on the day she did it: one quiet line in numbers, which opens to
// what she kept out of what was said, what she ended because it changed and what she joined, each with the person's words it
// comes from. One press takes a line back, one the whole day, in every project at once. That she does it, how far she is
// with the older talk, or that it is switched off, is said at the foot of what she knows of the person.

import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import { CORE, type TidiedLine, type TidiedWhat } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { motionStilled } from "../../../ui/look";
import { isolated, t, type MessageKey } from "../../locale/t";
import { act, goTo, usePlaceName, usePlaces, Waiting } from "./kit";
import { noonOf } from "./model";
import { readTidied, useTidied } from "./store";
import { dated, DOT, whole } from "./words";

const WHATS = ["kept", "changed", "ended", "joined"] as const satisfies readonly TidiedWhat[];
const WHAT: Record<TidiedWhat, MessageKey> = { kept: "athena.tidy.kept", changed: "athena.tidy.changed", ended: "athena.tidy.ended", joined: "athena.tidy.joined" };

/** The day that is gone to for its tidying: its line is open there. */
const useLed = create<{ day: string | null }>()(() => ({ day: null }));

/** What was tidied in core and in every project where there is anything to tidy, read once and then as it changes. */
function useTidying() {
  const places = usePlaces();
  const known = useTidied();
  const ids = useMemo(() => [CORE, ...places.filter((p) => p.counts.facts || p.counts.episodes).map((p) => p.id)], [places]);
  useEffect(() => {
    const asked = useTidied.getState();
    void readTidied(ids.filter((id) => !asked[id]));
  }, [ids]);
  const parts = ids.flatMap((id) => (known[id] ? [{ space: id, ...known[id]! }] : []));
  const wrong = parts.filter((p) => p.problem);
  return { parts, problem: wrong[0]?.problem ?? "", again: () => void readTidied(wrong.map((p) => p.space)) };
}

interface Of {
  space: string;
  line: TidiedLine;
}

/** Whether something was tidied on a day. */
export const useTidiedOn = (day: string): boolean => useTidied((all) => Object.values(all).some((p) => p.data?.days.some((d) => d.day === day)));

/** The day's line. Nothing stands there while nothing was tidied. */
export function TidiedOn({ day }: { day: string }) {
  const { parts, problem, again } = useTidying();
  const all: Of[] = parts.flatMap(({ space, data }) => (data?.days.find((d) => d.day === day)?.lines ?? []).map((line) => ({ space, line })));
  const [open, setOpen] = useState(() => useLed.getState().day === day);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const seen = useRef(!open);
  const there = all.length > 0;
  // what was opened is brought into the window, also when it was led to
  useEffect(() => {
    if (!open || !there || !seen.current) return;
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: motionStilled() ? "auto" : "smooth" });
  }, [open, there]);
  useEffect(() => {
    if (seen.current || !there) return;
    seen.current = true;
    useLed.setState({ day: null });
    ref.current?.scrollIntoView?.({ block: "nearest" });
    // after the day itself, which takes the keyboard when it opens
    requestAnimationFrame(() => ref.current?.querySelector("button")?.focus({ preventScroll: true }));
  }, [there]);
  if (!there) return problem ? <Waiting part={{ data: null, problem }} again={again} /> : null;
  const stands = all.filter((x) => !x.line.undone);
  const counts = WHATS.flatMap((what) => {
    const n = stands.filter((x) => x.line.what === what).length;
    return n ? [whole(t(`athena.tidy.${what}.n`, { n }))] : [];
  });
  const undoDay = async () => {
    setBusy(true);
    const spaces = [...new Set(stands.map((x) => x.space))];
    const run = async () => {
      let stayed = 0;
      for (const space of spaces) stayed += (await api.undoTidiedDay(space, day)).stayed;
      return stayed;
    };
    await act(run, (stayed) => (stayed ? t("athena.tidy.stayed", { n: stayed }) : t("athena.said.undone")));
    await readTidied(spaces);
    setBusy(false);
    ref.current?.querySelector("button")?.focus({ preventScroll: true });
  };
  return (
    <>
      <ul className="lm-ath-groups">
        <li ref={ref} className="lm-ath-group" data-tidy="" data-open={open || undefined}>
          <button type="button" className="lm-ath-group__line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <b>{t("athena.tidy")}</b>
            {open ? null : <span>{counts.length ? counts.join(DOT) : t("athena.tidy.undone")}</span>}
          </button>
          {open ? (
            <div className="lm-ath-group__all">
              <ul className="lm-ath-tidied" aria-label={t("athena.tidy")}>
                {all.map((x) => (
                  <Line key={x.line.id} {...x} />
                ))}
              </ul>
              {stands.length > 1 ? (
                <div className="lm-ath-deeds">
                  <button type="button" className="lm-ath-do" disabled={busy} onClick={() => void undoDay()}>
                    {t("athena.tidy.undoDay")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </li>
      </ul>
      {problem ? <Waiting part={{ data: null, problem }} again={again} /> : null}
    </>
  );
}

function Line({ space, line }: Of) {
  const project = usePlaceName(space);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const undo = async () => {
    setBusy(true);
    await act(() => api.undoTidied(space, line.id), t("athena.said.undone"));
    await readTidied([space]);
    setBusy(false);
    ref.current?.focus({ preventScroll: true });
  };
  const { what, was, said } = line;
  // taken back, what ended holds again and what was kept does not; what was joined stands either way
  const holds = what === "joined" || (what === "ended") === !!line.undone;
  const label = t(line.always && what === "kept" ? "athena.tidy.always" : WHAT[what]);
  return (
    <li ref={ref} tabIndex={-1} data-undone={line.undone || undefined}>
      <div>
        <p dir="auto">{holds ? line.line : <del>{line.line}</del>}</p>
        {was ? (
          <p className="lm-ath-fact__was">
            {t(what === "joined" ? "athena.tidy.with" : "athena.was")} {what === "joined" || line.undone ? <bdi>{was}</bdi> : <del dir="auto">{was}</del>}
          </p>
        ) : null}
        <p className="lm-ath-fact__was">
          {[label, space ? isolated(project) : ""].filter(Boolean).join(" · ")}
          {said ? (
            <>
              {" · "}
              {t("athena.tidy.said", { day: dated(said.created) })} <bdi>{said.line}</bdi>
            </>
          ) : null}
        </p>
      </div>
      {line.undone ? (
        <small>{t("athena.said.undone")}</small>
      ) : (
        <button type="button" className="lm-ath-do" aria-label={t("athena.tidy.undo.of", { what: line.line })} disabled={busy} onClick={() => void undo()}>
          {t("athena.did.undo")}
        </button>
      )}
    </li>
  );
}

/** That she does it at all, once and quietly. */
export function TidyHabit() {
  const { parts, problem, again } = useTidying();
  const simulated = useMain((s) => s.engine?.simulated);
  const on = parts.find((p) => p.space === CORE)?.data?.on;
  if (on === undefined) return problem ? <Waiting part={{ data: null, problem }} again={again} /> : null;
  const older = parts.reduce((all, { data }) => ({ read: all.read + (data?.older?.read ?? 0), of: all.of + (data?.older?.of ?? 0) }), { read: 0, of: 0 });
  const last = parts.flatMap(({ data }) => data?.days.map((d) => d.day) ?? []).sort().pop();
  return (
    <section className="lm-ath-part lm-ath-habit">
      <p className="lm-ath-quiet">
        {t(!on ? "athena.tidy.off" : simulated ? "athena.tidy.simulated" : "athena.tidy.on")}
        {on && !simulated && older.of ? ` ${t("athena.tidy.older", { n: older.read, total: older.of })}` : null}
      </p>
      <div className="lm-ath-deeds">
        {last ? (
          <button type="button" className="lm-ath-do" data-hers="" onClick={() => (useLed.setState({ day: last }), goTo({ in: "days", id: last }))}>
            {t("athena.tidy.last", { day: dated(new Date(noonOf(last)).toISOString()) })}
          </button>
        ) : null}
        {on ? null : (
          <button type="button" className="lm-ath-do" onClick={() => useMain.getState().navigate({ view: "settings", item: "data" })}>
            {t("athena.tidy.settings")}
          </button>
        )}
      </div>
    </section>
  );
}
