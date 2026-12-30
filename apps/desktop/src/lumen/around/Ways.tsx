// Left of the switch: the ways she can think, on all of the person's computers (ADR 0118). In the bar each has its mark,
// two or three words and its line; as many stand there as have room, the ones to see first before the others. Under it
// opens the panel with every limit of every way, where she goes it, and what could be used and is not.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { UsageAcross, UsageWay } from "../../lib/contract";
import { useNow } from "../home/now";
import { semicolon } from "../locale/format";
import { t } from "../locale/t";
import { type BrandId, type GlyphId, Mark } from "../setup/marks";
import { Pop } from "../shell/Pop";
import { closePop, togglePop, usePop } from "../shell/state";
import { Line } from "./Line";
import { hereOn, lineOf, oldestOf, reachable, toSee } from "./model";
import { followWays, readAgain, useAround } from "./store";
import { toHash } from "../../main/route";
import { TrialEnded } from "../trial/Ended";
import { useTrial } from "../trial/store";
import { costsOf } from "../trial/words";
import "./around.css";
import { agoOf, amountOf, briefOf, nameOf, noteOf, rowsOf, sayOf, silentOf, unusedWords, whereOf } from "./words";

const MARKS: Record<UsageWay["engine"], BrandId | GlyphId> = {
  scripted: "chip",
  claude_code: "claude",
  claude_api: "anthropic",
  codex: "openai",
  openai_api: "openai",
  athena_trial: "theta",
  muse_code: "meta",
  muse: "meta",
  local: "chip",
};

/** Between two of them, and what "+3" needs. */
const GAP = 22;
const MORE = 26;

/** How many of them have room. They all stand in the row, those without room unseen, so each is as wide as its words
 *  are; where nothing can be measured all have room. */
function useFit(row: RefObject<HTMLElement>, room: RefObject<HTMLElement>, ways: readonly UsageWay[]): number {
  const [n, setN] = useState(Infinity);
  const key = ways.map((w) => w.id).join();
  const now = useRef(ways);
  now.current = ways;
  useLayoutEffect(() => {
    const [r, box] = [row.current, room.current];
    if (!r || !box || typeof ResizeObserver === "undefined") return;
    const slots = [...r.querySelectorAll<HTMLElement>("[data-way]")];
    const fit = () => {
      const all = now.current;
      const wide = new Map(all.map((w, i) => [w, slots[i]?.getBoundingClientRect().width ?? 0]));
      const has = box.clientWidth;
      let fits = all.length;
      const needs = () => toSee(all, fits).reduce((sum, w) => sum + wide.get(w)! + GAP, -GAP) + (fits < all.length ? GAP + MORE : 0);
      while (fits > 1 && needs() > has) fits--;
      setN(fits);
    };
    fit();
    const seen = new ResizeObserver(fit);
    for (const el of [box, ...slots]) seen.observe(el);
    return () => seen.disconnect();
  }, [row, room, key]);
  return n;
}

export function Ways() {
  const across = useAround((s) => s.ways);
  useEffect(followWays, []);
  return across && (across.ways.length || across.silent.length) ? <Group across={across} /> : null;
}

function Group({ across }: { across: UsageAcross }) {
  const open = usePop((s) => s.open === "ways");
  const old = useAround((s) => s.waysOld);
  const now = useNow();
  const room = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLSpanElement>(null);
  const on = reachable(across.ways);
  const ways = on.length ? on : across.ways;
  const n = useFit(row, room, ways);
  const shown = toSee(ways, n);
  const rest = across.ways.length - shown.length;
  const say = [t("around.ways"), ...shown.map((w) => sayOf(w, now))].join(semicolon());
  return (
    <span ref={room} className="lm-popwrap lm-ways">
      <button type="button" className="lm-ways__all" aria-expanded={open} aria-label={say} onClick={() => togglePop("ways")}>
        <span ref={row} className="lm-ways__row" data-old={old ? "" : undefined}>
          {ways.map((w) => (
            <Slot key={w.id} way={w} now={now} off={!shown.includes(w)} />
          ))}
          {rest > 0 ? <span className="lm-ways__more">{t("around.more", { n: rest })}</span> : null}
        </span>
      </button>
      {open ? <Panel across={across} now={now} old={old} /> : null}
    </span>
  );
}

/** A plan has a line, the free trial has one, and so has a key with a budget. What has no limit has none. */
const lined = (way: UsageWay): boolean => way.kind === "plan" || way.kind === "trial" || way.spent?.budget_usd !== undefined;

function Slot({ way, now, off }: { way: UsageWay; now: number; off: boolean }) {
  return (
    <span className="lm-way" data-way={way.id} data-room={way.room} data-here={hereOn(way)?.in_use ? "" : undefined} data-off={off ? "" : undefined} title={sayOf(way, now)}>
      <span className="lm-way__mark">
        <Mark id={MARKS[way.engine]} />
      </span>
      <span className="lm-way__words">{briefOf(way, now)}</span>
      {lined(way) ? <Line share={lineOf(way, now)} room={way.room} /> : null}
    </span>
  );
}

// ---------- the panel ----------

type Reading = "no" | "now" | "failed";

function Panel({ across: { ways, silent }, now, old }: { across: UsageAcross; now: number; old: boolean }) {
  const [reading, setReading] = useState<Reading>("no");
  const read = oldestOf(ways);
  /** With one computer, where goes without saying. */
  const alone = !silent.length && ways.every((w) => w.on.every((o) => o.peer_id === undefined));
  const again = () => {
    setReading("now");
    readAgain().then(
      () => setReading("no"),
      () => setReading("failed"),
    );
  };
  return (
    <Pop
      name="ways"
      label={t("around.ways")}
      aside={
        <span className="lm-wp__read" role="status">
          {reading === "now" ? t("around.read.now") : reading === "failed" || old ? t("around.read.failed") : read !== null ? t("around.read", { when: agoOf(read, now) }) : null}
          {reading === "now" ? null : (
            <button type="button" className="lm-wp__again" onClick={again}>
              {t("around.read.again")}
            </button>
          )}
        </span>
      }
    >
      <div className="lm-long">
        <table className="lm-wp">
          {ways.some((w) => w.kind !== "trial" && rowsOf(w, now).length) ? (
            <thead>
              <tr>
                <td />
                <th scope="col">
                  <i className="lm-wp__notch" aria-hidden="true" />
                  {t("around.col.gone")}
                </th>
                <th scope="col">{t("around.col.used")}</th>
                <th scope="col">{t("around.col.again")}</th>
              </tr>
            </thead>
          ) : null}
          {ways.map((w) => (
            <Way key={w.id} way={w} now={now} alone={alone} />
          ))}
        </table>
        {silent.map((o) => (
          <p key={o.peer_id} className="lm-wp__silent">
            {silentOf(o)}
          </p>
        ))}
      </div>
      <footer className="lm-wp__foot">
        <p>{unusedWords(ways)}</p>
        <a href="#settings/engine" onClick={closePop}>
          {t("around.engine")}
        </a>
      </footer>
    </Pop>
  );
}

function Way({ way, now, alone }: { way: UsageWay; now: number; alone: boolean }) {
  const [amount, where, note] = [amountOf(way), whereOf(way, alone), noteOf(way, now)];
  const here = hereOn(way);
  return (
    <tbody data-room={way.room} data-here={here?.in_use ? "" : undefined}>
      <tr className="lm-wp__way">
        <th colSpan={4} scope="rowgroup">
          <span className="lm-way__mark">
            <Mark id={MARKS[way.engine]} />
          </span>
          <b dir="auto">{nameOf(way)}</b>
          {amount ? <span className="lm-wp__sum">{amount}</span> : null}
          {where ? <small>{where}</small> : null}
        </th>
      </tr>
      {rowsOf(way, now).map((r) => (
        <tr key={r.id} className="lm-wp__limit" data-first={r.id === way.first ? "" : undefined}>
          <th scope="row">{r.name}</th>
          <td>
            <Line share={r.share} room={r.id === way.first || way.kind !== "plan" ? way.room : "ok"} />
          </td>
          <td>{r.used}</td>
          <td>{r.again}</td>
        </tr>
      ))}
      {note ? (
        <tr className="lm-wp__note">
          <td colSpan={4}>{note}</td>
        </tr>
      ) : null}
      {way.kind === "trial" && here ? <Trial /> : null}
    </tbody>
  );
}

/** The free trial of this computer: how far it reached so far, and how to go on. */
function Trial() {
  const trial = useTrial();
  if (!trial) return null;
  const costs = costsOf(trial);
  const over = trial.state === "used_up";
  return (
    <tr className="lm-wp__trial">
      <td colSpan={4}>
        {costs ? <p>{costs}</p> : null}
        {over ? (
          <TrialEnded onLeave={closePop} />
        ) : (
          <a href={toHash({ view: "settings", item: "engine" })} onClick={closePop}>
            {t("trial.way_on")}
          </a>
        )}
      </td>
    </tr>
  );
}
