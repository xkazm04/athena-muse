// Devices, version three: painted (ADR NEXT-sp). One device at a time fills the window as a picture, by night or by day
// as the window is (public/devices). How it is, is in the light of the picture: full while it is here, nearly out while
// it is not, amber while it asks. All of them hang small from the line below, the ones that can be added among them. One
// that is added is dark, and the light spreads in its picture from the screen outwards as far as the way has come.

import "./devices.css";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { frameOf } from "../../home/poses";
import { t } from "../../locale/t";
import { useKeyHandler, useLumen } from "../../shell/api";
import { type Look, lookOf } from "./Drawing";
import { type Device, type Form, waitsForYou } from "./model";
import { Acts, Adding, Answer, Back, Facts, Miles, Nothing, type Page, Stale, usePage, useWay, type Way } from "./parts";
import { comesAs, lineOf, needsWords } from "./words";

/** Px from the line to the question box: the small pictures and their names. */
const ROW = 124;
/** Of it, what the names take: it grows with the letters. */
const NAMES = 60;

const pictureOf = (form: Form, day: boolean) => `${import.meta.env.BASE_URL}devices/${form}-${day ? "day" : "night"}.webp`;

export default function Three() {
  const page = usePage();
  const way = useWay(page);
  const { h, all, at, open } = page;
  const { bar, dock } = frameOf(h);
  const day = useLumen().palette === "pearl";
  const [key, setKey] = useState<string | null>(null);
  const on = all.find((d) => d.key === key) ?? all[0];
  const root = useRef<HTMLDivElement>(null);
  const step = (by: 1 | -1) => {
    const i = all.findIndex((d) => d === on) + by;
    if (!all[i]) return false;
    setKey(all[i]!.key);
    // the words change with the picture: the keyboard goes along the row instead
    root.current?.querySelectorAll<HTMLElement>(".lm-ppd-small button")[i]?.focus({ preventScroll: true });
    return true;
  };
  // the arrows go from device to device
  useKeyHandler((e) => {
    if (at || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.target as Element | null)?.closest?.("input, textarea")) return false;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return false;
    return step((e.key === "ArrowRight") !== page.mirror ? 1 : -1);
  });
  // the words and the row are gone while one is open whole, so the keyboard is put back where it went in
  const last = useRef<string | null>(null);
  const came = way?.done?.key;
  const to = at || way ? (way && !came ? `[data-adds="${way.kind}"]` : ".lm-ppd-says3 .lm-ppd-deed") : null;
  useEffect(() => {
    const was = last.current;
    last.current = to;
    if (to || !was || (document.activeElement && document.activeElement !== document.body)) return;
    root.current?.querySelector<HTMLElement>(was)?.focus({ preventScroll: true });
  }, [to]);
  // the one that was just added is the one that hangs here next
  useEffect(() => {
    if (came) setKey(came);
  }, [came]);
  const form = way ? (way.done?.form ?? way.asks?.form ?? comesAs(way.kind)) : (open ?? on)?.form;
  const look: Look = way ? (way.done ? "lit" : way.asks ? "asking" : "coming") : open || on ? lookOf((open ?? on)!) : "dim";
  return (
    <div ref={root} className="lm-pp" data-lm-pp="devices" data-v="three" data-at={at?.what} style={{ "--ppd-top": `${bar}px`, "--ppd-ly": `${h - dock - Math.round(ROW + (page.grow - 1) * NAMES)}px` } as CSSProperties}>
      <h1 className="lm-ppd-hear">{t("pp.devices.title")}</h1>
      {page.view && on && form ? (
        <>
          <Painting key={way ? `add.${way.kind}.${form}` : (open ?? on).key} src={pictureOf(form, day)} look={look} far={way?.far ?? 1} />
          <i className="lm-ppd-line" aria-hidden="true" />
          {at ? null : (
            <>
              <Words key={on.key} page={page} of={on} />
              <Row page={page} on={on} day={day} onPick={setKey} />
            </>
          )}
          {open ? (
            <section className="lm-ppd-leaf" aria-label={open.name}>
              <Back onClick={page.close} />
              <h2 dir="auto">{open.name}</h2>
              <p className="lm-ppd-is" data-yours={waitsForYou(open) || undefined}>
                {lineOf(open, page.now)}
              </p>
              <Facts of={open} now={page.now} />
              <Acts key={open.key} of={open} />
            </section>
          ) : null}
          {way ? <Comes page={page} way={way} /> : null}
        </>
      ) : (
        <Nothing page={page} />
      )}
    </div>
  );
}

/** The picture, and over a dark one of itself as much of its light as there is. */
function Painting({ src, look, far }: { src: string; look: Look; far: number }) {
  const [there, setThere] = useState(false);
  const [lit, setLit] = useState(0);
  useEffect(() => {
    const soon = setTimeout(() => setLit(far), 200);
    return () => clearTimeout(soon);
  }, [far]);
  return (
    <div className="lm-ppd-painting" data-look={look} data-there={there || undefined} aria-hidden="true">
      <img src={src} alt="" draggable={false} onLoad={() => setThere(true)} />
      {look === "coming" ? <img className="lm-ppd-dawn" src={src} alt="" draggable={false} style={{ "--ppd-far": lit } as CSSProperties} /> : null}
    </div>
  );
}

function Words({ page, of }: { page: Page; of: Device }) {
  return (
    <div className="lm-ppd-says3">
      <h2 dir="auto">{of.name}</h2>
      <p className="lm-ppd-is" data-yours={waitsForYou(of) || undefined}>
        {lineOf(of, page.now)}
      </p>
      {of.standing === "asking" ? (
        <Answer of={of} />
      ) : (
        <>
          {of.standing === "needs" ? <p className="lm-ppd-note">{needsWords(of)}</p> : null}
          <div className="lm-ppd-deeds">
            <button type="button" className="lm-ppd-deed" onClick={() => page.show({ what: "device", key: of.key })}>
              {t("pp.devices.whole")}
            </button>
          </div>
        </>
      )}
      {page.all.length < 2 ? <p className="lm-ppd-note">{t("pp.devices.say.alone")}</p> : null}
      {page.problem ? <Stale /> : null}
    </div>
  );
}

function Row({ page, on, day, onPick }: { page: Page; on: Device; day: boolean; onPick(key: string): void }) {
  return (
    <ul className="lm-ppd-small" aria-label={t("pp.devices.list")}>
      {page.all.map((d) => (
        <li key={d.key}>
          <button type="button" data-look={lookOf(d)} aria-current={d === on ? "true" : undefined} onClick={() => onPick(d.key)}>
            <span>
              <img src={pictureOf(d.form, day)} alt="" draggable={false} data-form={d.form} />
            </span>
            <b dir="auto">{d.name}</b>
            <span className="lm-ppd-hear">{lineOf(d, page.now)}</span>
          </button>
        </li>
      ))}
      {(["phone", "pc"] as const).map((kind) => (
        <li key={kind}>
          <button type="button" data-look="outline" data-adds={kind} title={t("pp.devices.add.hint")} onClick={() => page.show({ what: "add", kind })}>
            <span>
              <img src={pictureOf(comesAs(kind), day)} alt="" draggable={false} data-form={comesAs(kind)} />
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <b>{t(kind === "phone" ? "pp.devices.add.phone" : "pp.devices.add.pc")}</b>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Comes({ page, way }: { page: Page; way: Way }) {
  return (
    <section className="lm-ppd-leaf" data-adds="" aria-label={t(way.kind === "phone" ? "pp.devices.add.phone.title" : "pp.devices.add.pc.title")}>
      <Back onClick={page.close} />
      <Adding page={page} way={way} />
      <Miles way={way} />
    </section>
  );
}
