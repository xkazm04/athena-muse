// Left of the switch: the ways she thinks with now, on all of the person's computers (ADRs 0118, 0214). In the bar each has
// its mark, two or three words and its line; as many stand there as have room. Under it opens the panel with all there
// are, five plans of one provider as well as one: by the month on one side, by use on the other, in groups of a kind. One
// that is pressed has all its limits. The panel is there with the press; its rows come a few with each frame.

import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { UsageAcross, UsageWay } from "../../lib/contract";
import { useNow } from "../home/now";
import { comma, numberFormat, semicolon } from "../locale/format";
import { t } from "../locale/t";
import { type BrandId, type GlyphId, Mark } from "../setup/marks";
import { Pop } from "../shell/Pop";
import { closePop, togglePop, usePop } from "../shell/state";
import { Line } from "./Line";
import { columnsOf, type Group as Kinds, hereOn, inUse, lineOf, oldestOf, toSee } from "./model";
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
  leonardo: "brush", // never a way to think, so never here
  local: "chip",
};

/** Between two of them, and what "+10" needs with some air before the words in the middle of the bar. */
const GAP = 22;
const MORE = 42;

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
  const ways = inUse(across.ways);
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

/** So many rows of each side come with a frame. */
const ROWS = 2;

/** How many rows of each side are there already: more with every frame, so none of them has all to draw. */
function useComing(all: number): number {
  const [n, setN] = useState(ROWS);
  const whole = n >= all;
  useEffect(() => {
    if (whole) return;
    const next = requestAnimationFrame(() => setN((was) => was + ROWS));
    return () => cancelAnimationFrame(next);
  }, [n, whole]);
  return whole ? Infinity : n;
}

type Reading = "no" | "now" | "failed";

function Panel({ across: { ways, silent }, now, old }: { across: UsageAcross; now: number; old: boolean }) {
  const [reading, setReading] = useState<Reading>("no");
  const read = oldestOf(ways);
  const { plans, keys } = columnsOf(ways);
  const count = (groups: readonly Kinds[]) => groups.reduce((sum, g) => sum + g.ways.length, 0);
  const come = useComing(Math.max(count(plans), count(keys)));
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
        <div className="lm-wg" data-two={(plans.length && keys.length) || undefined} aria-busy={come < Infinity || undefined}>
          {plans.length ? <Column title={t("around.plans")} groups={plans} come={come} now={now} alone={alone} /> : null}
          {keys.length ? <Column title={t(keys.some((g) => g.kind !== "local") ? "around.keys" : "around.own")} groups={keys} come={come} now={now} alone={alone} /> : null}
        </div>
        {silent.map((o) => (
          <p key={o.peer_id} className="lm-wp__silent">
            {silentOf(o)}
          </p>
        ))}
      </div>
      <footer className="lm-wp__foot">
        <p>
          <span className="lm-wg__key">
            <i className="lm-wp__notch" aria-hidden="true" />
            {t("around.col.gone")}
          </span>
          {unusedWords(ways)}
        </p>
        <a href="#settings/engine" onClick={closePop}>
          {t("around.engine")}
        </a>
      </footer>
    </Pop>
  );
}

function Column({ title, groups, come, now, alone }: { title: string; groups: readonly Kinds[]; /** So many of its rows are there. */ come: number; now: number; alone: boolean }) {
  let before = 0;
  const there = groups.flatMap(({ kind, ways }) => {
    const shown = ways.slice(0, Math.max(0, come - before));
    before += ways.length;
    return shown.length ? [{ kind, ways, shown }] : [];
  });
  return (
    <section className="lm-wg__side">
      <h5>{title}</h5>
      {there.map(({ kind, ways, shown }) => (
        <div key={kind} className="lm-wg__kind">
          {ways.length > 1 ? (
            <p className="lm-wg__name">
              <span className="lm-way__mark">
                <Mark id={MARKS[ways[0]!.engine]} />
              </span>
              <b>{t(`around.kind.${kind as Exclude<Kinds["kind"], "trial">}`)}</b>
              <span>{numberFormat().format(ways.length)}</span>
            </p>
          ) : null}
          <ul>
            {shown.map((w) => (
              <Way key={w.id} way={w} now={now} alone={alone} one={ways.length === 1} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Among others of its kind it is called by what sets it apart: the person's name for the account, or whose key it is. */
const apartOf = (way: UsageWay): string => way.name ?? (way.kind === "key" ? way.on.map((o) => o.name).join(comma()) : nameOf(way));

/** One of them: what it is called, how much is gone and until when. `one`: it is the only one of its kind and has the
 *  mark itself. */
const Way = memo(function Way({ way, now, alone, one }: { way: UsageWay; now: number; alone: boolean; one: boolean }) {
  const [amount, where, note, rows] = [amountOf(way), whereOf(way, alone), noteOf(way, now), rowsOf(way, now)];
  const here = hereOn(way);
  const [open, setOpen] = useState(!!here?.in_use);
  const id = useId();
  const first = rows.find((r) => r.id === way.first) ?? rows[0];
  const more = rows.length > 1;
  const words = (
    <>
      {one ? (
        <span className="lm-way__mark">
          <Mark id={MARKS[way.engine]} />
        </span>
      ) : (
        <i className="lm-wg__dot" aria-hidden="true" />
      )}
      <b dir="auto">{one ? nameOf(way) : apartOf(way)}</b>
      <span className="lm-wg__used">{way.spent || !first ? amount : first.used}</span>
    </>
  );
  return (
    <li className="lm-wg__way" data-room={way.room} data-here={here?.in_use ? "" : undefined} data-used={way.on.some((o) => o.online && o.in_use) ? "" : undefined}>
      {more ? (
        <button type="button" className="lm-wg__row" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {words}
        </button>
      ) : (
        <div className="lm-wg__row">{words}</div>
      )}
      {first && !(more && open) ? <Line share={first.share} room={way.room} /> : null}
      {more && open ? (
        <ul id={id} className="lm-wg__limits">
          {rows.map((r) => (
            <li key={r.id} data-first={r.id === way.first ? "" : undefined}>
              <span>{r.name}</span>
              <Line share={r.share} room={r.id === way.first || way.kind !== "plan" ? way.room : "ok"} />
              <span>{r.used}</span>
              <span>{r.again}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <small>{[one || way.kind !== "key" ? where : "", first?.again && !(more && open) ? (way.trial ? first.again : t("around.again", { when: first.again })) : "", way.trial ? amount : ""].filter(Boolean).join(" · ")}</small>
      {note ? <p className="lm-wg__note">{note}</p> : null}
      {way.kind === "trial" && here ? <Trial /> : null}
    </li>
  );
});

/** The free trial of this computer: how far it reached so far, and how to go on. */
function Trial() {
  const trial = useTrial();
  if (!trial) return null;
  const costs = costsOf(trial);
  const over = trial.state === "used_up";
  return (
    <div className="lm-wp__trial">
      {costs ? <p>{costs}</p> : null}
      {over ? (
        <TrialEnded onLeave={closePop} />
      ) : (
        <a href={toHash({ view: "settings", item: "engine" })} onClick={closePop}>
          {t("trial.way_on")}
        </a>
      )}
    </div>
  );
}
