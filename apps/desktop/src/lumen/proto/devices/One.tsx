// Devices, version one: on the line (ADR NEXT-sp). Everything the person has stands on her line as large as it is
// beside the rest, and a thread of light goes from her to each: solid where she is, broken where she is not now, amber
// and short of the device that asks. Pale outlines at the end are what can be added. The one that is pressed comes
// forward on the same line and the others go.

import "./devices.css";
import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Stand } from "../../her/scene";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { frameOf } from "../../home/poses";
import { t } from "../../locale/t";
import { OVAL } from "../../meeting/stage/camera";
import { useSeated } from "../Switch";
import { Drawing, Knocks, type Look, lookOf } from "./Drawing";
import { type Device, type Form, onLine, SIZE, waitsForYou } from "./model";
import { Acts, Adding, Answer, Back, Facts, Miles, Nothing, type Page, Stale, usePage, useWay, type Way } from "./parts";
import { headOf, lineOf, needsWords, othersWait } from "./words";

/** Px between the line and the question box: the words of a device. The tallest of them; the room a name has, and between two. */
const WORDS = 122;
const HIGH = 0.4;
const HIGH_ALONE = 0.36;
const NAME = 124;
/** So much of the letters' growth a name's room follows: it breaks into another line for the rest. */
const NAME_GROWS = 0.4;
/** What is said stands so far above the highest of them, and they are never lower than this. */
const CLEAR = 26;
const LEAST = 96;
const GAP = 4;
/** What is not here now stands further away. */
const FAR = 0.74;
/** One that came forward: its height, and where it stands. The words are beside it. */
const NEAR = 0.52;
const NEAR_AT = 0.28;
/** One that is being added stands between her and the words. */
const COMES = 0.4;
const COMES_AT = 0.475;
/** Her eyes: a share of the width, and how large she is between the bar and the line. */
const EYES = { x: 0.24, near: 0.14, of: 0.335 };

interface Thing {
  key: string;
  form: Form;
  look: Look;
  name: string;
  line: string;
  device?: Device;
  add?: "phone" | "pc";
}

export default function One() {
  useSeated();
  const page = usePage();
  const way = useWay(page);
  const { w, h, all, at, open, now, mirror, grow } = page;
  const name = NAME * (1 + (grow - 1) * NAME_GROWS);
  const there = useHer((s) => s.seen === "home");
  const { bar, dock } = frameOf(h);
  const ly = Math.round(h - dock - WORDS * grow) + 0.5;
  const stand = useMemo(() => poseOf(w, h, bar, ly, at?.what ?? null), [w, h, bar, ly, at?.what]);

  const things = useMemo<Thing[]>(
    () => [
      ...all.map((d) => ({ key: d.key, form: d.form, look: lookOf(d), name: d.name, line: lineOf(d, now), device: d })),
      { key: "add.phone", form: "phone", look: "outline", name: t("pp.devices.add.phone"), line: t("pp.devices.add.hint"), add: "phone" },
      { key: "add.pc", form: "laptop", look: "outline", name: t("pp.devices.add.pc"), line: t("pp.devices.add.hint"), add: "pc" },
    ],
    [all, now],
  );
  // as many as have the room of their names; the rest is one press away
  const edge = Math.max(30, w * 0.035);
  const fits = Math.max(3, Math.floor((w - 2 * edge + GAP) / (name + GAP)));
  const [from, setFrom] = useState(0);
  const start = from < all.length ? from : 0;
  // the two that can be added stay in view: the others turn
  const shown = things.length <= fits ? things : [...things.slice(0, all.length).slice(start, start + Math.max(1, fits - 3)), ...things.slice(all.length)];
  const rest = things.length - shown.length;
  const turned = start + shown.length - 2;
  const root = useRef<HTMLDivElement>(null);
  const said = useSaid(root, page);
  const high = Math.max(LEAST, Math.min(h * (all.length < 2 ? HIGH_ALONE : HIGH), ly - said - CLEAR));
  const row = onLine(shown.map((x) => x.form), w - 2 * edge - (rest ? name * 0.7 : 0), high, name, GAP, shown.map((x) => (x.look === "dim" ? FAR : 1)));
  // few of them stand beside her, not before her face; she is to the left whichever way the page is read
  const lead = row[0] ? row[0].x - row[0].slot / 2 : 0;
  const placed = row.map((p) => ({ ...p, x: p.x + (mirror ? -lead : lead) }));

  // the threads come from under her chin
  const ry = ovalOf(w, bar, ly);
  const [hx, hy] = [(stand.her?.eyeX ?? 0) * w + ry * 0.13, (stand.her?.eyeY ?? 0) * h + ry];
  // what she is made of steps back where they stand
  const her = useHer((s) => s.her);
  const left = lead < 20 ? 0 : Math.min(...placed.map((p) => (mirror ? w - edge - p.x : edge + p.x) - p.w / 2));
  const top = Math.min(ly, ...placed.map((p) => ly - p.h));
  const read = !!page.view;
  const [alone, adds] = [at?.what === "device", at?.what === "add"];
  useEffect(() => {
    if (!her || !there || !read) return;
    if (adds) her.words({ left: w * (COMES_AT - 0.07), right: w * (COMES_AT + 0.07), top: h * 0.4, bottom: ly }, true);
    else her.words({ left: alone ? 0 : left, right: w, top: alone ? 0 : top + (ly - top) * 0.35, bottom: ly - 3 }, true);
    return () => her.words(null);
  }, [her, there, read, w, h, ly, top, left, alone, adds]);
  const picked = at?.what === "device" ? at.key : at ? `add.${at.kind}` : null;
  return (
    <div ref={root} className="lm-pp" data-lm-pp="devices" data-v="one" data-at={at?.what} data-there={there || undefined} style={{ "--ppd-ly": `${ly}px`, "--ppd-top": `${bar}px` } as CSSProperties}>
      <Seat id="home" stand={stand} />
      <h1 className="lm-ppd-hear">{t("pp.devices.title")}</h1>
      <i className="lm-ppd-line" aria-hidden="true" />
      {page.view ? (
        <>
          <svg className="lm-ppd-threads" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {shown.map((x, i) => {
              const p = placed[i]!;
              const on = picked === x.key;
              if (x.add ? !on : at) return null;
              const px = on ? w * COMES_AT : mirror ? w - edge - p.x : edge + p.x;
              const top = ly - (on ? nearH(x.form, h, COMES) : p.h);
              return <Thread key={x.key} of={on ? "coming" : x.look} far={on ? (way?.far ?? 0) : 1} from={[hx, hy]} to={[px, top]} under={at ? 0 : said + CLEAR / 4} />;
            })}
          </svg>
          <ul className="lm-ppd-row" aria-label={t("pp.devices.list")} {...(at ? { inert: "" } : {})}>
            {shown.map((x, i) => {
              const p = placed[i]!;
              const on = picked === x.key;
              const coming = !!x.add && on;
              const big = nearH(x.form, h, coming ? COMES : NEAR, w) / p.h;
              const mid = edge + p.x;
              const goal = coming ? (mirror ? w - w * COMES_AT : w * COMES_AT) : w * NEAR_AT;
              const move = (goal - mid) * (mirror ? -1 : 1);
              return (
                <li key={x.key} data-on={on || undefined} style={{ insetInlineStart: mid - p.slot / 2, inlineSize: p.slot, insetBlockStart: ly - p.h, "--ppd-i": i } as CSSProperties}>
                  <button type="button" data-look={x.look} data-hers={x.device?.standing === "self" || undefined} onClick={() => page.show(x.add ? { what: "add", kind: x.add } : { what: "device", key: x.key })}>
                    <span className="lm-ppd-pic" style={{ inlineSize: p.w, blockSize: p.h, transform: on ? `translateX(${move.toFixed(1)}px) scale(${big.toFixed(4)})` : undefined, "--ppd-k": on ? big.toFixed(3) : 1 } as CSSProperties}>
                      <Drawing form={x.form} look={coming ? (way?.done ? "lit" : way?.asks ? "asking" : "coming") : x.look} far={coming ? (way?.far ?? 0) : 0} birds={on ? undefined : Math.max(9, Math.round(Math.sqrt(p.w * p.h) / 5))} />
                      {x.look === "asking" ? <Knocks /> : null}
                    </span>
                    <span className="lm-ppd-name">
                      <b dir="auto">{x.name}</b>
                      <small>{x.line}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {rest && !at ? (
            <button type="button" className="lm-ppd-rest" onClick={() => setFrom(turned >= all.length ? 0 : turned)}>
              {t(turned >= all.length ? "pp.devices.previous" : "pp.devices.next")}
            </button>
          ) : null}
          {at ? null : <Head page={page} />}
          {open ? <Whole page={page} of={open} /> : null}
          {at?.what === "add" && way ? <Comes page={page} way={way} /> : null}
        </>
      ) : (
        <Nothing page={page} />
      )}
    </div>
  );
}

const nearH = (form: Form, h: number, of: number, w = Infinity) => {
  // a small thing comes as near as a large one, but a phone is never as large as a screen
  const high = h * of * (form === "phone" ? 0.94 : form === "tablet" ? 0.96 : 1);
  return Math.min(high, ((w * 0.4) / SIZE[form].w) * SIZE[form].h);
};

/** Where the words over the line end: no device stands behind them, however large the letters are. */
function useSaid(root: RefObject<HTMLElement>, { all, w, h, now, grow, at }: Page): number {
  const [end, setEnd] = useState(0);
  useLayoutEffect(() => {
    const read = () => {
      const el = root.current?.querySelector<HTMLElement>(".lm-ppd-head");
      if (el) setEnd(el.offsetTop + el.offsetHeight);
    };
    read();
    void document.fonts?.ready.then(read);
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

/** From her to one of them. It ends short of what has not been let in. */
/** From her to one of them; it never rises above `under`, where the words and the answer are. */
function Thread({ of, far, from: [x1, y1], to: [x2, y2], under }: { of: Look; far: number; from: [number, number]; to: [number, number]; under: number }) {
  const wide = Math.abs(x2 - x1);
  const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}C${(x1 + (x2 - x1) * 0.3).toFixed(1)} ${Math.max(under, y1 - wide * 0.05).toFixed(1)} ${x2.toFixed(1)} ${Math.max(under, y2 - 30 - wide * 0.14).toFixed(1)} ${x2.toFixed(1)} ${(y2 - 5).toFixed(1)}`;
  return (
    <g data-look={of}>
      {of === "coming" ? <path d={d} className="lm-ppd-ahead" /> : null}
      <path d={d} pathLength={100} style={of === "coming" ? { strokeDasharray: `${(far * 100).toFixed(1)} 101` } : of === "asking" ? { strokeDasharray: "84 101" } : undefined} />
      {of === "lit" ? <circle cx={x2} cy={y2 - 5} r="3" /> : null}
    </g>
  );
}

/** What matters now, and the answer to it. */
function Head({ page }: { page: Page }) {
  const { all } = page;
  const { text, yours } = headOf(all);
  const first = all[0];
  const more = othersWait(all);
  const second = all.filter(waitsForYou)[1];
  return (
    <div className="lm-ppd-head" data-yours={yours || undefined}>
      <h2 dir="auto">{text}</h2>
      {first?.standing === "asking" ? <Answer key={first.key} of={first} /> : null}
      {first?.standing === "needs" ? <p>{needsWords(first)}</p> : null}
      {more && second ? (
        <button type="button" className="lm-ppd-quiet" onClick={() => page.show({ what: "device", key: second.key })}>
          {t("pp.devices.say.asksMore", { n: more })}
        </button>
      ) : null}
      {page.problem ? <Stale /> : null}
    </div>
  );
}

function Whole({ page, of }: { page: Page; of: Device }) {
  return (
    <section className="lm-ppd-whole" aria-label={of.name}>
      <Back onClick={page.close} />
      <h2 dir="auto">{of.name}</h2>
      <p className="lm-ppd-is" data-yours={waitsForYou(of) || undefined}>
        {lineOf(of, page.now)}
      </p>
      <Facts of={of} now={page.now} />
      <div className="lm-ppd-under">
        <Acts key={of.key} of={of} />
      </div>
    </section>
  );
}

function Comes({ page, way }: { page: Page; way: Way }) {
  return (
    <section className="lm-ppd-whole" aria-label={t(way.kind === "phone" ? "pp.devices.add.phone.title" : "pp.devices.add.pc.title")}>
      <Back onClick={page.close} />
      <Adding page={page} way={way} />
      <div className="lm-ppd-under">
        <Miles way={way} />
      </div>
    </section>
  );
}
