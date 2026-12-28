// Devices, version two: cards (ADR NEXT-sp). Each device has a tall card of its own, and one line runs through all of
// them, on which it stands, as large as the card holds. Three are in view and the rest is to the side; the two that can
// be added stay in view beside them. A card that is pressed opens where it stands until it is the whole page: the device over the line, and what is to be known
// about it hanging from the line. One that is added stands at the far end of the line, this computer at the near one,
// and the line between them fills with light.

import "./devices.css";
import { type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState, type WheelEvent } from "react";
import { frameOf } from "../../home/poses";
import { t } from "../../locale/t";
import { Drawing, Knocks, lookOf } from "./Drawing";
import { type Device, type Form, SIZE, waitsForYou } from "./model";
import { Acts, Adding, Answer, Back, Facts, Miles, Nothing, type Page, Stale, usePage, useWay, type Way } from "./parts";
import { comesAs, lineOf, needsWords } from "./words";

/** Px at the sides and between two cards; so many of them in view; the one that waits is so much wider. */
const EDGE = 28;
const GAP = 16;
const VIEW = 2.8;
const WIDE = 1.22;
/** With no more devices than this, everything is in view and the cards that add one are as large as the rest. */
const FEW = 2;
/** The cards that add one: as wide, as a share of the window and at least, and the least room their words have. */
const ADDS = 0.15;
const ADDS_LEAST = 200;
const ADDS_UNDER = 112;
/** The least room under the line, for a name and an answer: px, or a share of the card's height; words that need more
 *  get it, and are this far from the edge. The room a device has over the
 *  line and beside it. */
const UNDER = 204;
const UNDER_OF = 0.27;
const FOOT = 22;
const OVER = 0.9;
const BESIDE = 0.86;
/** The same for the whole page, where the facts hang from it, and where one is added. */
const WHOLE = 0.585;
const ADD = 0.74;

/** As large as it fits into a box. */
const fit = (form: Form, w: number, h: number) => {
  const k = Math.min(w / SIZE[form].w, h / SIZE[form].h);
  return { inlineSize: SIZE[form].w * k, blockSize: SIZE[form].h * k };
};

export default function Two() {
  const page = usePage();
  const way = useWay(page);
  const { w, h, at, open } = page;
  const { bar, dock } = frameOf(h);
  const high = h - bar - dock - 20;
  const n = page.all.length;
  const few = n <= FEW;
  const root = useRef<HTMLDivElement>(null);
  const need = useNeed(root, page);
  const line = Math.round(high - Math.max(UNDER, high * UNDER_OF, need.reel, few ? need.adds : 0)) + 0.5;
  const third = Math.min(620, (w - 2 * EDGE - (n + 1) * GAP) / (n + 2 + (page.all.some(waitsForYou) ? WIDE - 1 : 0)));
  const adds = few ? 2 * third + GAP : Math.max(ADDS_LEAST, w * ADDS) * Math.sqrt(page.grow);
  const cw = few ? third : Math.min(560, (w - 2 * EDGE - 3 * GAP - adds) / VIEW);
  const [from, setFrom] = useState<DOMRect | null>(null);
  const press = (el: HTMLElement, next: NonNullable<Page["at"]>) => {
    setFrom(el.closest("li")?.getBoundingClientRect() ?? null);
    page.show(next);
  };
  const grows = from ? ({ "--ppd-t": `${from.top}px`, "--ppd-r": `${w - from.right}px`, "--ppd-b": `${h - from.bottom}px`, "--ppd-l0": `${from.left}px` } as CSSProperties) : undefined;
  return (
    <div ref={root} className="lm-pp" data-lm-pp="devices" data-v="two" data-at={at?.what} style={{ "--ppd-top": `${bar}px`, "--ppd-high": `${high}px`, "--ppd-cw": `${cw}px`, "--ppd-ly": `${bar + 8 + line}px`, "--ppd-line": `${line}px` } as CSSProperties}>
      <h1 className="lm-ppd-hear">{t("pp.devices.title")}</h1>
      {page.view ? (
        <>
          <Cards page={page} cw={cw} line={line} adds={adds} addsLine={few ? line : Math.round((high - GAP) / 2 - Math.max(ADDS_UNDER, need.adds)) + 0.5} onPress={press} />
          {page.problem ? <Stale /> : null}
          {open ? (
            <section className="lm-ppd-big" aria-label={open.name} style={{ ...grows, "--ppd-ly": `${h * WHOLE}px` } as CSSProperties}>
              <Whole page={page} of={open} />
            </section>
          ) : null}
          {at?.what === "add" && way ? (
            <section className="lm-ppd-big" data-adds="" aria-label={t(way.kind === "phone" ? "pp.devices.add.phone.title" : "pp.devices.add.pc.title")} style={{ ...grows, "--ppd-ly": `${h * ADD}px` } as CSSProperties}>
              <Comes page={page} way={way} />
            </section>
          ) : null}
        </>
      ) : (
        <Nothing page={page} />
      )}
    </div>
  );
}

/** The room that the words under the line take in the fullest card: an answer is never cut, however large the type is. */
function useNeed(root: RefObject<HTMLElement>, page: Page): { reel: number; adds: number } {
  const [need, setNeed] = useState({ reel: 0, adds: 0 });
  const { all, w, h, now, grow } = page;
  useLayoutEffect(() => {
    const read = () => {
      const under = (of: string) =>
        [...(root.current?.querySelectorAll<HTMLElement>(`${of} > li`) ?? [])].reduce((most, li) => {
          const top = li.querySelector<HTMLElement>(".lm-ppd-title")!.offsetTop;
          const last = li.lastElementChild as HTMLElement;
          return Math.max(most, last.offsetTop + last.offsetHeight - top + FOOT);
        }, 0);
      const next = { reel: under(".lm-ppd-reel > ul"), adds: under(".lm-ppd-adds") };
      setNeed((n) => (n.reel === next.reel && n.adds === next.adds ? n : next));
    };
    read();
    void document.fonts?.ready.then(read);
  }, [root, all, w, h, now, grow]);
  return need;
}

function Cards({ page, cw, line, adds, addsLine, onPress }: { page: Page; cw: number; line: number; adds: number; addsLine: number; onPress(el: HTMLElement, at: NonNullable<Page["at"]>): void }) {
  const { all, now, mirror, at } = page;
  const ref = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const read = () => {
    const el = ref.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft);
    const next = { start: x < 4, end: x > el.scrollWidth - el.clientWidth - 4 };
    setEnds((e) => (e.start === next.start && e.end === next.end ? e : next));
  };
  useLayoutEffect(read, [all.length, cw]);
  const go = (by: 1 | -1) => ref.current?.scrollBy({ left: by * (mirror ? -1 : 1) * (cw + GAP) * 2, behavior: "smooth" });
  // a wheel turns the row; a pad that goes sideways does so by itself
  const wheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) ref.current?.scrollBy({ left: e.deltaY * (mirror ? -1 : 1) });
  };
  // the arrows go from card to card
  const key = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const doors = [...e.currentTarget.querySelectorAll<HTMLElement>(".lm-ppd-door")];
    const i = doors.findIndex((d) => d.closest("li")!.contains(document.activeElement));
    const next = doors[i + ((e.key === "ArrowRight") !== mirror ? 1 : -1)];
    if (i < 0 || !next) return;
    e.preventDefault();
    next.focus({ preventScroll: true });
    next.closest("li")!.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  };
  const over = line * OVER;
  return (
    <div className="lm-ppd-cards" onKeyDown={key} {...(at ? { inert: "" } : {})}>
      <div className="lm-ppd-reel" data-more={ends.end ? undefined : ""}>
        <ul ref={ref} aria-label={t("pp.devices.list")} onScroll={read} onWheel={wheel}>
          {all.map((d, i) => {
            const yours = waitsForYou(d);
            const wide = yours ? cw * WIDE : cw;
            return (
              <li key={d.key} data-look={lookOf(d)} style={{ inlineSize: wide, "--ppd-i": Math.min(i, 5) } as CSSProperties}>
                <button type="button" className="lm-ppd-door" onClick={(e) => onPress(e.currentTarget, { what: "device", key: d.key })}>
                  <Stands form={d.form} w={wide * BESIDE} h={over}>
                    <Drawing form={d.form} look={lookOf(d)} birds={d.form === "phone" ? 26 : 38} />
                    {d.standing === "asking" ? <Knocks /> : null}
                  </Stands>
                  <span className="lm-ppd-title">
                    <b dir="auto">{d.name}</b>
                    <small>{lineOf(d, now)}</small>
                  </span>
                </button>
                {d.standing === "asking" ? <Answer of={d} /> : d.standing === "needs" ? <p className="lm-ppd-note">{needsWords(d)}</p> : null}
              </li>
            );
          })}
        </ul>
        {at ? null : (
          <>
            {ends.start ? null : <Turn to="start" onClick={() => go(-1)} />}
            {ends.end ? null : <Turn to="end" onClick={() => go(1)} />}
          </>
        )}
      </div>
      <ul className="lm-ppd-adds" data-few={all.length <= FEW || undefined} style={{ inlineSize: adds, "--ppd-line": `${addsLine}px` } as CSSProperties}>
        {(["phone", "pc"] as const).map((kind, i) => (
          <li key={kind} data-look="outline" style={{ "--ppd-i": 3 + i } as CSSProperties}>
            <button type="button" className="lm-ppd-door" onClick={(e) => onPress(e.currentTarget, { what: "add", kind })}>
              <Stands form={comesAs(kind)} w={(all.length <= FEW ? cw * 0.86 : adds - 36) * 0.84} h={addsLine * (all.length <= FEW ? 0.74 : 0.86)}>
                <Drawing form={comesAs(kind)} look="outline" />
              </Stands>
              <span className="lm-ppd-title">
                <b>{t(kind === "phone" ? "pp.devices.add.phone" : "pp.devices.add.pc")}</b>
                <small>{t(all.length < 2 && kind === "phone" ? "pp.devices.say.alone" : "pp.devices.add.hint")}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stands({ form, w, h, children }: { form: Form; w: number; h: number; children: ReactNode }) {
  return (
    <span className="lm-ppd-stands">
      <span className="lm-ppd-pic" style={fit(form, w, h)}>
        {children}
      </span>
    </span>
  );
}

function Turn({ to, onClick }: { to: "start" | "end"; onClick(): void }) {
  return (
    <button type="button" className="lm-ppd-turn" data-to={to} aria-label={t(to === "start" ? "pp.devices.previous" : "pp.devices.next")} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d={to === "start" ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} />
      </svg>
    </button>
  );
}

function Whole({ page, of }: { page: Page; of: Device }) {
  const { w, h } = page;
  const { bar } = frameOf(h);
  return (
    <>
      <i className="lm-ppd-line" aria-hidden="true" />
      <Stands form={of.form} w={w * 0.44} h={(h * WHOLE - bar) * 0.94}>
        <Drawing form={of.form} look={lookOf(of)} />
        {of.standing === "asking" ? <Knocks /> : null}
      </Stands>
      <header>
        <Back onClick={page.close} />
        <h2 dir="auto">{of.name}</h2>
        <p className="lm-ppd-is" data-yours={waitsForYou(of) || undefined}>
          {lineOf(of, page.now)}
        </p>
      </header>
      <div className="lm-ppd-hang">
        <Facts of={of} now={page.now} />
        <Acts key={of.key} of={of} />
      </div>
    </>
  );
}

function Comes({ page, way }: { page: Page; way: Way }) {
  const { w, h, all } = page;
  const self = useMemo(() => all.find((d) => d.standing === "self"), [all]);
  const form = way.done?.form ?? way.asks?.form ?? comesAs(way.kind);
  const over = h * ADD - frameOf(h).bar - 84;
  // the light starts once the page has opened
  const [far, setFar] = useState(0);
  useEffect(() => {
    const soon = setTimeout(() => setFar(way.far), 260);
    return () => clearTimeout(soon);
  }, [way.far]);
  return (
    <>
      <Back onClick={page.close} />
      <i className="lm-ppd-line" aria-hidden="true" />
      <div className="lm-ppd-span">
        {self ? (
          <span className="lm-ppd-near">
            <Stands form={self.form} w={w * 0.17} h={over * 0.5}>
              <Drawing form={self.form} look="lit" birds={24} />
            </Stands>
            <b dir="auto">{self.name}</b>
          </span>
        ) : null}
        <i className="lm-ppd-fills" aria-hidden="true" style={{ "--ppd-far": far } as CSSProperties} />
        <span className="lm-ppd-near" data-comes="">
          <Stands form={form} w={w * 0.2} h={over * (form === "phone" || form === "tablet" ? 0.74 : 0.62)}>
            <Drawing form={form} look={way.done ? "lit" : way.asks ? "asking" : "coming"} far={far} />
            {way.asks && !way.done ? <Knocks /> : null}
          </Stands>
          <b dir="auto">{way.done?.name ?? way.asks?.name ?? t(way.kind === "phone" ? "pp.devices.add.phone.title" : "pp.devices.add.pc.title")}</b>
        </span>
      </div>
      <Miles way={way} />
      <Adding page={page} way={way} />
    </>
  );
}
