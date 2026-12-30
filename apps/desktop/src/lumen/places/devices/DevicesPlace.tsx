// Devices (ADR 0197): everything the person has stands on her line. The ones that are here now, and the ones that ask,
// are large; the ones that are away for long stand small and together, under her; pale outlines at the end are what can be
// added. A thread of light goes from her to each. The one that is pressed comes forward on the same line and the others
// go. The first view is shape and light: a name stands under what is here, and the rest is said to who points at it or
// goes along the line with the arrow keys.

import { type CSSProperties, type KeyboardEvent, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motionStilled } from "../../../ui/look";
import type { Stand } from "../../her/scene";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { frameOf } from "../../home/poses";
import { t } from "../../locale/t";
import { OVAL } from "../../meeting/stage/camera";
import { Later } from "../../motion/turns";
import { type Stopped, useAdding, useStopped } from "./adding";
import { Drawing, Knocks, type Look, lookOf, seedOf } from "./Drawing";
import { type Device, type Form, isLit, isLongAway, type Placed, SIZE, standAll, waitsForYou } from "./model";
import { connectingOf } from "../../settings/devices/connecting";
import { useDevices } from "../../settings/devices/store";
import { Acts, Adding, Answer, Back, Checked, Facts, Miles, Nothing, type Page, Stale, StopAsking, thingOf, usePage, useWay, type Way } from "./parts";
import { useWorn } from "./portrait";
import { Trial, useTrial } from "./trial";
import { headOf, lineOf, needsWords, othersWait } from "./words";

/** Px between the line and the question box: the words of a device. The most of the window a device is high; the room a
 *  name has; what is said under one to add that came to nothing. */
const WORDS = 104;
const HIGH = 0.4;
const NAME = 124;
const WHY = 316;
/** The line one writes on is so wide at most (shell/dock.css), in the middle: words that may be long stand beside it. */
const ASK = 600;
/** So many letters have the room of a name, in one line. */
const LETTERS = 12.5;
/** So much of the letters' growth a name's room follows: it breaks into another line for the rest. */
const NAME_GROWS = 0.4;
/** What is said stands so far above the highest of them, and they are never lower than this. */
const CLEAR = 26;
const LEAST = 96;
/** One that was here today and is not now stands further back. */
const BACK = 0.78;
/** One that came forward: its height, and where it stands. The words are beside it. */
const NEAR = 0.52;
const NEAR_AT = 0.28;
const NEAR_WIDE = 0.4;
/** Its knocks are so much larger then, and no more: they would reach the bar. */
const KNOCKS = 1.5;
/** One that is being added stands between her and the words. */
const COMES = 0.4;
const COMES_AT = 0.475;
/** So much of the width it takes at most, or it would stand in the words. */
const COMES_WIDE = 0.24;
/** Her eyes: a share of the width, how large she is between the bar and the line, and how far to her side her face goes. */
const EYES = { x: 0.215, near: 0.14, of: 0.335, side: 1.02 };
/** So often something moves in a screen, in ms, and for so long. */
const LIVES = { least: 5000, most: 11_000, ms: 5200 };

interface Thing {
  key: string;
  form: Form;
  look: Look;
  name: string;
  line: string;
  in: "near" | "far" | "adds";
  device?: Device;
  add?: "phone" | "pc";
}

export function DevicesPlace() {
  const page = usePage();
  const way = useWay(page);
  const stopped = useStopped(page.view);
  const { w, h, all, at, open, now, mirror, grow } = page;
  const name = NAME * (1 + (grow - 1) * NAME_GROWS);
  const there = useHer((s) => s.seen === "home");
  const { bar, dock } = frameOf(h);
  const ly = Math.round(h - dock - WORDS * grow) + 0.5;
  const stand = useMemo(() => poseOf(w, h, bar, ly, at?.what ?? null), [w, h, bar, ly, at?.what]);

  const things = useMemo<Thing[]>(() => {
    const thing = (d: Device, group: "near" | "far"): Thing => ({ key: d.key, form: d.form, look: lookOf(d), name: d.name, line: lineOf(d, now), in: group, device: d });
    const add = (kind: "phone" | "pc"): Thing => ({
      key: `add.${kind}`,
      form: kind === "phone" ? "phone" : "laptop",
      look: stopped && (stopped.kind ?? kind) === kind ? "stopped" : "outline",
      name: t(kind === "phone" ? "devices.add.phone" : "devices.add.pc"),
      line: t("devices.add.hint"),
      in: "adds",
      add: kind,
    });
    return [...all.filter((d) => !isLongAway(d, now)).map((d) => thing(d, "near")), ...all.filter((d) => isLongAway(d, now)).map((d) => thing(d, "far")), add("phone"), add("pc")];
  }, [all, now, stopped]);

  const root = useRef<HTMLDivElement>(null);
  const said = useSaid(root, page);
  const edge = Math.max(24, w * 0.03);
  // she looks to the right: her face ends there, and her chin is as high as the ones under her may be
  const ry = ovalOf(w, bar, ly);
  const [ex, ey] = [w * EYES.x, bar + ry * 1.22];
  const [hx, hy] = [ex + ry * 0.13, ey + ry];
  const line = useMemo(
    () =>
      standAll({
        near: things.filter((x) => x.in === "near").map((x) => ({ form: x.form, back: x.look === "dim" ? BACK : 1, name: roomFor(x.name, name) })),
        far: things.filter((x) => x.in === "far").map((x) => x.form),
        adds: things.filter((x) => x.in === "adds").map((x) => x.form),
        w,
        edge,
        face: ex + ry * EYES.side,
        high: Math.max(LEAST, Math.min(h * HIGH, ly - said - CLEAR)),
        under: ly - hy - CLEAR,
        name,
        said: stopped ? Math.min(w * 0.26, WHY * grow, (w - ASK) / 2 - edge - 16) : name * 1.3,
        mirror,
      }),
    [things, w, h, ly, said, ex, ry, hy, edge, name, grow, stopped, mirror],
  );
  const worn = useWorn(useTrial((s) => s.way) === "her");
  const placed = [...line.near, ...line.far.at, ...line.adds.at];

  // what she is made of steps back where they stand
  const her = useHer((s) => s.her);
  const read = !!page.view;
  const [alone, adds] = [at?.what === "device", at?.what === "add"];
  const low = placed.length ? Math.min(...placed.map((p) => p.x - p.w / 2)) : 0;
  const top = Math.min(ly, ...placed.map((p) => ly - p.h));
  useEffect(() => {
    if (!her || !there || !read) return;
    if (adds) her.words({ left: w * (COMES_AT - 0.07), right: w * (COMES_AT + 0.07), top: h * 0.4, bottom: ly }, true);
    else her.words({ left: alone ? 0 : low, right: w, top: alone ? 0 : Math.max(top, hy), bottom: ly - 3 }, true);
    return () => her.words(null);
  }, [her, there, read, w, h, ly, hy, top, low, alone, adds]);

  useLives(root, !at && read);
  const { tab, onKeyDown, onFocus } = useAlong(things, placed);
  const picked = at?.what === "device" ? at.key : at ? `add.${at.kind}` : null;
  return (
    <div ref={root} className="lm-devices" data-at={at?.what} data-there={there || undefined} style={{ "--dl-ly": `${ly}px`, "--dl-top": `${bar}px` } as CSSProperties}>
      <Seat id="home" stand={stand} />
      <h1 className="lm-dl-hear">{t("devices.title")}</h1>
      <i className="lm-dl-line" aria-hidden="true" />
      {page.view ? (
        <>
          <svg className="lm-dl-threads" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {things.map((x, i) => {
              const p = placed[i]!;
              const on = picked === x.key;
              if (x.add ? !on : at) return null;
              const to: [number, number] = [on ? w * COMES_AT : p.x, ly - (on ? nearH(x.form, h, COMES, w, COMES_WIDE) : p.h)];
              return <Thread key={x.key} of={on ? "coming" : x.look} small={x.in === "far"} far={on ? (way?.far ?? 0) : 1} from={[hx, hy]} to={to} under={at ? 0 : said + CLEAR / 4} />;
            })}
          </svg>
          <ul className="lm-dl-row" aria-label={t("devices.list")} onKeyDown={onKeyDown} onFocus={onFocus} {...(at ? { inert: "" } : {})}>
            {things.map((x, i) => (
              <Stands key={x.key} of={x} at={placed[i]!} i={i} words={x.in === "near" ? (line.named ? null : groupOf(line.near)) : line[x.in]} page={page} on={picked === x.key} way={way} ly={ly} tab={tab === x.key} name={name} worn={worn} />
            ))}
          </ul>
          {at ? null : (
            <>
              {line.named || !line.near.length ? null : <Together of="near" at={groupOf(line.near)} page={page} words={t("devices.group.here", { n: all.filter(isLit).length })} />}
              {line.far.at.length > 1 ? <Together of="far" at={line.far} page={page} words={t("devices.group.away", { n: line.far.at.length })} /> : null}
              {stopped ? <Stop of={stopped} at={line.adds} page={page} told={!all[0] || !waitsForYou(all[0])} /> : <Together of="adds" at={line.adds} page={page} words={t("devices.add")} />}
              <Head page={page} stopped={stopped} />
              <Trial />
            </>
          )}
          {open ? <Whole page={page} of={open} /> : null}
          {at?.what === "add" && way ? <Comes page={page} way={way} /> : null}
        </>
      ) : (
        <Nothing page={page} />
      )}
    </div>
  );
}

/** The room of one name: a short one leaves the devices more of the line, a long one breaks. */
const roomFor = (words: string, name: number) => Math.min(name, Math.max(...words.split(/\s+/).map((x) => x.length), words.length / 2) * (name / LETTERS) + 16);

const groupOf = (at: readonly Placed[]) => {
  const [from, to] = [Math.min(...at.map((p) => p.x - p.slot / 2)), Math.max(...at.map((p) => p.x + p.slot / 2))];
  return { x: from, w: to - from };
};

/** One of them on the line. `words`: where its name stands when it shares that place with others; null: under itself. */
function Stands({ of: x, at: p, i, words, page, on, way, ly, tab, name, worn: { who, portrait } }: { of: Thing; at: Placed; i: number; words: { x: number; w: number } | null; page: Page; on: boolean; way: Way | null; ly: number; tab: boolean; name: number; worn: ReturnType<typeof useWorn> }) {
  const { w, h, mirror } = page;
  const coming = !!x.add && on;
  const big = nearH(x.form, h, coming ? COMES : NEAR, w, coming ? COMES_WIDE : NEAR_WIDE) / p.h;
  const goal = coming ? w * COMES_AT : mirror ? w - w * NEAR_AT : w * NEAR_AT;
  // the only one that is away has the place of its words to itself, and they stand there at once
  const shared = words && !(x.in === "far" && words.w <= name);
  const room = words ? Math.max(words.w, name) : p.slot;
  const mid = words ? words.x + words.w / 2 : p.x;
  const birds = Math.max(14, Math.round(Math.sqrt(p.w * p.h) / 1.7));
  return (
    <li data-in={x.in} data-on={on || undefined} style={{ left: p.x - p.slot / 2, inlineSize: p.slot, insetBlockStart: ly - p.h, "--dl-i": i } as CSSProperties}>
      <button type="button" data-key={x.key} data-look={x.look} tabIndex={tab ? 0 : -1} onClick={() => page.show(x.add ? { what: "add", kind: x.add } : { what: "device", key: x.key })}>
        <span className="lm-dl-pic" style={{ inlineSize: p.w, blockSize: p.h, transform: on ? `translateX(${(goal - p.x).toFixed(1)}px) scale(${big.toFixed(4)})` : undefined, "--dl-k": on ? big.toFixed(3) : 1, "--dl-knock": (on ? KNOCKS / big : Math.max(0.5, Math.min(1, p.h / 96))).toFixed(3) } as CSSProperties}>
          <Later order={i}>
            <Drawing form={x.form} seed={seedOf(x.key)} look={coming ? (way?.done ? "lit" : way?.asks ? "asking" : "coming") : x.look} far={coming ? (way?.far ?? 0) : 0} birds={birds} near={on} who={who} portrait={portrait} />
          </Later>
          {x.look === "asking" ? <Knocks /> : null}
        </span>
        <span className="lm-dl-name" data-shared={shared ? "" : undefined} style={{ inlineSize: room, left: mid - room / 2 - (p.x - p.slot / 2), insetBlockStart: p.h }}>
          <b dir="auto">{x.name}</b>
          <small>{x.line}</small>
        </span>
      </button>
    </li>
  );
}

/** What is said of several that stand together, until one of them is pointed at. */
function Together({ of, at, page, words }: { of: Thing["in"]; at: { x: number; w: number }; page: Page; words: string }) {
  const w = Math.max(at.w, NAME);
  const left = Math.max(8, Math.min(page.w - w - 8, at.x + at.w / 2 - w / 2));
  return (
    <p className="lm-dl-together" data-of={of} aria-hidden="true" style={{ left, inlineSize: w }}>
      {words}
    </p>
  );
}

/** One that was being added and came to nothing: at the place where it would stand, why, and the ways on. `told`: that it
 *  did is said over the line already. */
function Stop({ of, at, page, told }: { of: Stopped; at: { x: number; w: number }; page: Page; told: boolean }) {
  const kinds = of.kind ? [of.kind] : (["phone", "pc"] as const);
  return (
    <section className="lm-dl-stop" aria-label={t(titleOf(of.kind))} style={{ left: at.x, inlineSize: at.w }}>
      {told && !of.kind ? null : <b>{t(!told ? titleOf(of.kind) : of.kind === "phone" ? "devices.add.phone.title" : "devices.add.pc.title")}</b>}
      <p>{of.failure.words}</p>
      <div className="lm-dl-deeds">
        {kinds.map((kind) => (
          <button key={kind} type="button" className="lm-dl-quiet" onClick={() => page.show({ what: "add", kind }, "again")}>
            {t(of.kind ? "devices.add.retry" : kind === "phone" ? "devices.add.phone" : "devices.add.pc")}
          </button>
        ))}
        {of.kind ? (
          <button type="button" className="lm-dl-quiet" onClick={() => page.show({ what: "add", kind: of.kind! }, "hand")}>
            {t("devices.add.hand")}
          </button>
        ) : null}
      </div>
    </section>
  );
}

const titleOf = (kind: Stopped["kind"]) => (kind === "phone" ? "devices.stopped.phone" : kind === "pc" ? "devices.stopped.pc" : "devices.stopped.one");

/** One stop for the Tab key, and the arrows go along the line as it is seen; Home and End to its ends. */
function useAlong(things: readonly Thing[], placed: readonly Placed[]) {
  const [last, setLast] = useState<string | null>(null);
  const tab = things.some((x) => x.key === last) ? last : (things[0]?.key ?? null);
  const seen = things.map((x, i) => ({ key: x.key, x: placed[i]!.x })).sort((a, b) => a.x - b.x);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const i = seen.findIndex((x) => x.key === (e.target as HTMLElement).dataset.key);
    const to = e.key === "Home" ? 0 : e.key === "End" ? seen.length - 1 : step && i >= 0 ? Math.max(0, Math.min(seen.length - 1, i + step)) : -1;
    if (to < 0) return;
    e.preventDefault();
    thingOf(seen[to]!.key)?.focus({ preventScroll: true });
  };
  return { tab, onKeyDown, onFocus: (e: { target: EventTarget }) => setLast((e.target as HTMLElement).dataset.key ?? null) };
}

/** Now and then a swallow, or what else she is made of, passes through one of the screens she is in, and what is there
 *  moves on a little. Then all is still
 *  again: nothing moves for good, and nothing at all while nobody looks or less movement is asked for. */
function useLives(root: RefObject<HTMLElement>, on: boolean): void {
  useEffect(() => {
    if (!on) return;
    let wait: ReturnType<typeof setTimeout>;
    const next = () => (wait = setTimeout(live, LIVES.least + Math.random() * (LIVES.most - LIVES.least)));
    const live = () => {
      const lit = [...(root.current?.querySelectorAll<SVGElement>('.lm-dl-dev[data-look="lit"]') ?? [])];
      const one = lit[Math.floor(Math.random() * lit.length)];
      if (one && !document.hidden && !motionStilled() && typeof one.animate === "function") {
        const { w, h } = one.dataset.form ? SIZE[one.dataset.form as Form] : SIZE.desk;
        const opts = { duration: LIVES.ms, easing: "ease-in-out" };
        one.querySelector(".lm-dl-passes path")?.parentElement?.animate(
          [
            { opacity: 1, transform: `translate(${-0.1 * w}px, ${0.62 * h}px) rotate(-14deg)` },
            { opacity: 1, transform: `translate(${0.5 * w}px, ${0.36 * h}px) rotate(-24deg)` },
            { opacity: 1, transform: `translate(${1.12 * w}px, ${0.02 * h}px) rotate(-10deg)` },
          ],
          opts,
        );
        one.querySelector(".lm-dl-stirs")?.animate([{ transform: "none" }, { transform: `translate(${0.022 * w}px, ${-0.02 * h}px)` }, { transform: "none" }], opts);
      }
      next();
    };
    next();
    return () => clearTimeout(wait);
  }, [root, on]);
}

const nearH = (form: Form, h: number, of: number, w: number, wide: number) => {
  // a small thing comes as near as a large one, but a phone is never as large as a screen
  const high = h * of * (form === "phone" ? 0.94 : form === "tablet" ? 0.96 : 1);
  return Math.min(high, ((w * wide) / SIZE[form].w) * SIZE[form].h);
};

/** Where the words over the line end: no device stands behind them, however large the letters are. */
function useSaid(root: RefObject<HTMLElement>, { all, w, h, now, grow, at }: Page): number {
  const [end, setEnd] = useState(0);
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(".lm-dl-head");
    if (!el) return;
    const read = () => setEnd(el.offsetTop + el.offsetHeight);
    read();
    // it grows with the letters, and with what an answer says back
    const grown = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    grown?.observe(el);
    return () => grown?.disconnect();
  }, [root, all, w, h, now, grow, at]);
  return end;
}

/** Half the height of the oval around her face. */
const ovalOf = (w: number, bar: number, ly: number) => Math.min((ly - bar) * EYES.of, w * 0.15);

/** She stands to the left whichever way the page is read: her hair flies there. */
function poseOf(w: number, h: number, bar: number, ly: number, at: "device" | "add" | null): Stand {
  const ry = ovalOf(w, bar, ly);
  const x = w * (at === "add" ? EYES.near : EYES.x);
  return {
    line: ly / h,
    her: {
      eyeX: x / w,
      eyeY: (bar + ry * 1.22) / h,
      zoom: Math.min(h, w / 1.12) / (ry / OVAL.ry),
      near: 0.9,
      ringA: 0,
      ringR: 1,
      rel: 0,
      cutA: ly / h - 0.03,
      cutB: ly / h - 0.24,
      field: at === "device" ? 0.4 : 1,
      below: at === "device" ? 0.2 : 0.35,
      turn: 0.2,
    },
  };
}

/** From her to one of them; it never rises above `under`, where the words and the answer are. */
function Thread({ of, small, far, from: [x1, y1], to: [x2, y2], under }: { of: Look; small: boolean; far: number; from: [number, number]; to: [number, number]; under: number }) {
  const wide = Math.abs(x2 - x1);
  const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}C${(x1 + (x2 - x1) * 0.3).toFixed(1)} ${Math.max(under, y1 - wide * 0.05).toFixed(1)} ${x2.toFixed(1)} ${Math.max(under, y2 - 30 - wide * 0.14).toFixed(1)} ${x2.toFixed(1)} ${(y2 - 5).toFixed(1)}`;
  return (
    <g data-look={of} data-small={small || undefined}>
      {of === "coming" ? <path d={d} className="lm-dl-ahead" /> : null}
      <path d={d} pathLength={100} style={of === "coming" ? { strokeDasharray: `${(far * 100).toFixed(1)} 101` } : of === "asking" ? { strokeDasharray: "84 101" } : undefined} />
      {of === "lit" ? <circle cx={x2} cy={y2 - 5} r="3" /> : null}
    </g>
  );
}

/** What matters now, and the answer to it. */
function Head({ page, stopped }: { page: Page; stopped: Stopped | null }) {
  const { all } = page;
  const first = all[0];
  const stands = connectingOf({ view: page.view, refusal: null, checks: {} });
  const asking = stands.live && !stopped && !(first && waitsForYou(first)) ? stands : null;
  const { text, yours } = asking ? { text: asking.title, yours: false } : stopped && !(first && waitsForYou(first)) ? { text: t(titleOf(stopped.kind)), yours: true } : headOf(all, page.view?.connect);
  const more = othersWait(all);
  const second = all.filter(waitsForYou)[1];
  return (
    <div className="lm-dl-head" data-yours={yours || undefined}>
      <h2 dir="auto">{text}</h2>
      {first?.standing === "asking" ? <Answer key={first.key} of={first} /> : null}
      {first?.standing === "needs" ? <p>{needsWords(first)}</p> : null}
      {asking ? <p role="status">{asking.hint}</p> : null}
      {stands.live ? <StopAsking /> : stopped || (first && waitsForYou(first)) ? null : <ConnectIt page={page} />}
      {more && second ? (
        <button type="button" className="lm-dl-quiet" onClick={() => page.show({ what: "device", key: second.key })}>
          {t("devices.say.asksMore", { n: more })}
        </button>
      ) : null}
      {page.problem ? <Stale /> : null}
    </div>
  );
}

/** The other computer is not asked yet, and one press asks it. Where there is one already another is added from the line. */
function ConnectIt({ page }: { page: Page }) {
  if (page.all.some((d) => d.peer?.kind === "pc")) return null;
  return (
    <div className="lm-dl-deeds">
      <button type="button" className="lm-dl-deed" data-main="" onClick={() => page.show({ what: "add", kind: "pc" }, page.view?.overlay.state === "up" ? "ask" : undefined)}>
        {t("settings.devices.connect.first")}
      </button>
    </div>
  );
}

function Whole({ page, of }: { page: Page; of: Device }) {
  // what a check finds stands in the place of the facts: both do not fit beside a device
  const [tried, setTried] = useState<string | null>(null);
  const trying = of.peer && tried === of.key ? of.peer : null;
  return (
    <section className="lm-dl-whole" aria-label={of.name}>
      <Back onClick={page.close} />
      <h2 dir="auto">{of.name}</h2>
      <p className="lm-dl-is" data-yours={waitsForYou(of) || undefined}>
        {lineOf(of, page.now)}
      </p>
      {trying ? (
        <>
          <Checked peer={trying} />
          <button type="button" className="lm-dl-quiet" onClick={() => setTried(null)}>
            {t("devices.connection.all")}
          </button>
        </>
      ) : (
        <Facts of={of} now={page.now} />
      )}
      <div className="lm-dl-under">
        <Acts
          key={of.key}
          of={of}
          onCheck={() => {
            setTried(of.key);
            void useDevices.getState().check(of.key);
          }}
        />
      </div>
    </section>
  );
}

function Comes({ page, way }: { page: Page; way: Way }) {
  const connecting = useAdding((s) => s.connecting);
  return (
    <section className="lm-dl-whole" aria-label={t(way.kind === "phone" ? "devices.add.phone.title" : "devices.add.pc.title")}>
      <Back onClick={page.close} />
      <Adding page={page} way={way} />
      <div className="lm-dl-under">{connecting ? null : <Miles way={way} />}</div>
    </section>
  );
}
