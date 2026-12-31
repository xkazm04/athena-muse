// What she did (ADR 0220). On One thing the last of it hangs from the line on her side, as a thread with a bead for
// each; pulled open, it is one table over the page with everything, newest first. What is sorted and sifted is sorted
// and sifted in the head of the table.

import "./did.css";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import { clockOf } from "../locale/format";
import { t } from "../locale/t";
import { useNeeds } from "../needs/store";
import { ALL, type Deed, deedsOf, loadDid, NOWHERE, olderDid, onDidEvent, type Sieve, sifted, useDid, WHO } from "./deeds";
import { openPlace, placeName, type Places, placesOf } from "./model";
import { daysApart, dayWord } from "./words";

/** So many hang from the line. */
const HANGS = 3;

const whenWord = (at: number, now: number): string => (daysApart(at, now) === 0 ? clockOf(at) : t("home.on", { day: dayWord(at, now), time: clockOf(at) }));

export function DidThread({ places, now }: { places: Places; now: number }) {
  const { receipts, open } = useDid();
  useEffect(() => void loadDid(), []);
  useAppEvents(onDidEvent);
  const deeds = useMemo(() => deedsOf(receipts).slice(0, HANGS), [receipts]);
  if (!deeds.length) return null;
  return (
    <section className="lm-did" aria-label={t("home.deeds.all")} data-open={open || undefined}>
      <ol>
        {deeds.map((d) => (
          <li key={d.key} data-outcome={d.outcome}>
            <i aria-hidden="true" />
            <small>
              <time dateTime={new Date(d.at).toISOString()}>{whenWord(d.at, now)}</time> <bdi>{placeName(places.get(d.space_id) ?? null)}</bdi>
            </small>
            <What deed={d} />
          </li>
        ))}
      </ol>
      <button type="button" className="lm-did__all" aria-expanded={open} onClick={() => useDid.setState({ open: true })}>
        <i aria-hidden="true" />
        {t("home.deeds.all")}
      </button>
    </section>
  );
}

function What({ deed }: { deed: Deed }) {
  return (
    <p>
      <span dir="auto">{deed.what}</span>
      {deed.n > 1 ? <em> {t("home.deeds.times", { n: deed.n })}</em> : null}
      {deed.outcome === "ok" ? null : <b> {t(`home.deeds.${deed.outcome}`)}</b>}
    </p>
  );
}

/** All of it, over the page. */
export function DidAll({ now }: { now: number }) {
  const open = useDid((s) => s.open);
  return open ? <Table now={now} /> : null;
}

function Table({ now }: { now: number }) {
  const { receipts, next, busy, load, problem } = useDid();
  const spaces = useMain((s) => s.spaces);
  const needs = useNeeds((s) => s.needs);
  const places = useMemo(() => placesOf(spaces, needs), [spaces, needs]);
  const [sieve, setSieve] = useState<Sieve>(ALL);
  const all = useMemo(() => deedsOf(receipts), [receipts]);
  const shown = useMemo(() => sifted(all, sieve), [all, sieve]);
  const there = useMemo(() => [...new Set(all.map((d) => d.space_id))].map((id) => ({ id: id || NOWHERE, name: placeName(places.get(id) ?? null) })).sort((a, b) => a.name.localeCompare(b.name)), [all, places]);
  const box = useRef<HTMLElement>(null);
  const close = () => useDid.setState({ open: false });
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      close();
    };
    addEventListener("keydown", down);
    return () => {
      removeEventListener("keydown", down);
      from?.focus?.({ preventScroll: true });
    };
  }, []);
  const day = (d: Deed) => daysApart(d.at, now);
  return (
    <section ref={box} className="lm-didall" tabIndex={-1} role="dialog" aria-label={t("home.deeds.all")}>
      <header>
        <h2>{t("home.deeds.all")}</h2>
        <button type="button" onClick={close}>
          {t("home.deeds.back")}
        </button>
      </header>
      <div className="lm-didall__rows">
        <table>
          <thead>
            <tr>
              <th scope="col" aria-sort={sieve.oldest ? "ascending" : "descending"}>
                <button type="button" onClick={() => setSieve({ ...sieve, oldest: !sieve.oldest })}>
                  {t("home.deeds.when")} <span aria-hidden="true">{sieve.oldest ? "↑" : "↓"}</span>
                </button>
              </th>
              <th scope="col">
                <Pick name={t("home.deeds.what")} value={sieve.outcome} onPick={(outcome) => setSieve({ ...sieve, outcome: outcome as Sieve["outcome"] })}>
                  <option value="ok">{t("home.deeds.ok")}</option>
                  <option value="failed">{t("home.deeds.failed")}</option>
                  <option value="unknown">{t("home.deeds.unknown")}</option>
                </Pick>
              </th>
              <th scope="col">
                <Pick name={t("home.deeds.who")} value={sieve.who} onPick={(who) => setSieve({ ...sieve, who: who as Sieve["who"] })}>
                  {WHO.filter((w) => all.some((d) => d.who === w)).map((w) => (
                    <option key={w} value={w}>
                      {t(`home.deeds.who.${w}`)}
                    </option>
                  ))}
                </Pick>
              </th>
              <th scope="col">
                <Pick name={t("home.deeds.where")} value={sieve.where} onPick={(where) => setSieve({ ...sieve, where })}>
                  {there.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Pick>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((d, i) => {
              const where = places.get(d.space_id) ?? null;
              const first = !i || day(shown[i - 1]!) !== day(d);
              return (
                <tr key={d.key} data-day={first ? "" : undefined} data-outcome={d.outcome}>
                  <td>
                    {first ? <b>{dayWord(d.at, now)}</b> : null} <time dateTime={new Date(d.at).toISOString()}>{clockOf(d.at)}</time>
                  </td>
                  <td>
                    <What deed={d} />
                    {d.why ? <small dir="auto">{d.why}</small> : null}
                  </td>
                  <td>
                    <bdi>{d.by}</bdi>
                  </td>
                  <td>
                    <button type="button" onClick={() => openPlace(where)}>
                      <bdi>{placeName(where)}</bdi>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>
                {load === "problem" || problem ? <span role="alert">{problem}</span> : shown.length ? null : t("home.deeds.none")}{" "}
                {next ? (
                  <button type="button" aria-disabled={busy || undefined} onClick={() => void olderDid()}>
                    {t("home.deeds.older")}
                  </button>
                ) : null}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/** The head of a column that is also its sieve: its name while all is shown, else what is. */
function Pick({ name, value, onPick, children }: { name: string; value: string; onPick: (value: string) => void; children: ReactNode }) {
  return (
    <select value={value} aria-label={name} data-on={value ? "" : undefined} onChange={(e) => onPick(e.target.value)}>
      <option value="">{name}</option>
      {children}
    </select>
  );
}
