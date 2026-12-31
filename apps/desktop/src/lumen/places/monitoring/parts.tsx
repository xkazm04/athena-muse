// What stands around the lanes of Monitoring (ADR 0197): the frame with its states, the one sentence about now and what
// can be done, the quiet row at the foot, and the way into the whole views.

import { type ComponentType, type CSSProperties, type ReactNode, type RefObject, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import type { UsageAcross, UsageWay } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { oldestOf } from "../../around/model";
import { readAgain, useAround } from "../../around/store";
import { agoOf, nameOf, whenWord } from "../../around/words";
import { useNow } from "../../home/now";
import { Material } from "../../her/Material";
import { frameOf } from "../../home/poses";
import { useHome } from "../../home/store";
import { andList } from "../../locale/format";
import { type MessageKey, t, useLocale } from "../../locale/t";
import { useWrites } from "../../settings/reads";
import { Mark } from "../../setup/marks";
import { usePrompts, useStageHead } from "../../shell/api";
import { holdHome } from "../../shell/home";
import type { HeadSpec } from "../../shell/state";
import { onLetters } from "../../theme/letters";
import { accountsOf, halfOf, type Head, headOf, numberOf, unusedOf, withoutAccount } from "./model";
import { chosenOf, readWhole } from "./spans";
import { FIRST, followWatch, followWhole, type PartKey, readParts, readWholeSoon, useWatch } from "./store";
import { useViews, useWayBack, type View } from "./view";
import { Load, LoadLine } from "./Computer";
import { Waits } from "./Waits";
import { Went } from "./Went";
import { Whole } from "./Whole";
import { headWords, shareWord } from "./words";

export interface FaceProps {
  across: UsageAcross;
  /** The ways were known when the page came: it stands there from its first picture on. */
  atOnce: boolean;
  /** Px of the window. */
  w: number;
  h: number;
  /** How much larger the letters are than those the places were made for: 1 for the sizes of today. */
  grown: number;
  /** Where the foot under it begins, px: long words take a second row. */
  bottom: number;
  /** The page is read from the right. */
  mirror: boolean;
}

/** So far over the dock the foot stands (monitoring.css), and so far under the cards, px. */
const FOOT_AT = 6;
const UNDER = 10;

/** How high it is, px, as it is drawn; the lanes end over it. */
const useFoot = create(() => ({ high: 28 }));

/** Tells how high an element is, before it is seen and whenever that changes. */
export function useHeight(tell: (px: number) => void): RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null);
  const to = useRef(tell);
  to.current = tell;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => to.current(el.offsetHeight);
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return ref;
}

/** The body size the places were made for, px. Larger letters get more room, and what then has none waits. */
const MADE_FOR = 14;

/** What a page is told of when so much of a week would go unused, until the settings say. */
const UNUSED_PCT = 30;
/** The plans are looked at this often, minutes, until the settings say. */
const POLL_MIN = 15;

export function useWindow(): { w: number; h: number } {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const again = () => setSize(read());
    addEventListener("resize", again);
    return () => removeEventListener("resize", again);
  }, []);
  return size;
}

/** The letters as they are, held against MADE_FOR. Asked again with the window and when another size is chosen. */
function useGrown(ref: RefObject<HTMLElement>, w: number, h: number): number {
  const [grown, setGrown] = useState(1);
  useLayoutEffect(() => {
    const read = () => {
      const px = ref.current ? parseFloat(getComputedStyle(ref.current).fontSize) : 0;
      setGrown(px > 0 ? Math.max(1, px / MADE_FOR) : 1);
    };
    read();
    return onLetters(read);
  }, [ref, w, h]);
  return grown;
}

/** Escape leads back when nothing over the page took it. The frame hands Escape to panels only, and takes it before a
 *  page is asked (shell/keys.ts), so this waits until the frame had its turn and looks whether it was used. */
function useEscape(on: boolean, back: () => boolean): void {
  useEffect(() => {
    if (!on) return;
    let turn = 0;
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") turn = window.setTimeout(() => !e.defaultPrevented && back());
    };
    window.addEventListener("keydown", down);
    return () => {
      window.removeEventListener("keydown", down);
      window.clearTimeout(turn);
    };
  }, [on, back]);
}

/** The maker's mark of a way, as the bar at Home has it. */
export function WayMark({ way }: { way: UsageWay }) {
  return (
    <span className="lm-monitoring__mark" aria-hidden="true">
      <Mark id={way.engine === "claude_code" ? "claude" : (way.provider ?? "chip")} />
    </span>
  );
}

/** What a whole view needs is asked for while its door is being pressed: it is there when the view is. */
function readSoon(to: View): void {
  const way = to.kind === "way" ? useAround.getState().ways?.ways.find((w) => w.id === to.id) : undefined;
  readWholeSoon();
  if (way) readWhole(way, way.windows.find((w) => w.id === chosenOf(way)));
}

/** Opens a whole view from what was pressed. `door`: its own name on the page, for the way back. */
export function Door({ to, door, className, label, style, children, ...rest }: { to: View; door: string; className?: string; label?: string; style?: CSSProperties; children?: ReactNode } & Record<`data-${string}`, string | undefined>) {
  const open = useViews((s) => s.open);
  return (
    <button type="button" {...rest} data-door={door} className={className} aria-label={label} style={style} onPointerDown={() => readSoon(to)} onClick={(e) => open(to, e.currentTarget)}>
      {children}
    </button>
  );
}

export function Monitoring({ Face, seat }: { Face: ComponentType<FaceProps>; seat: ReactNode }) {
  const ways = useAround((s) => s.ways);
  const old = useAround((s) => s.waysOld);
  const [atOnce] = useState(ways !== null);
  const stack = useViews((s) => s.stack);
  const back = useViews((s) => s.back);
  const { w, h } = useWindow();
  const page = useRef<HTMLDivElement>(null);
  const grown = useGrown(page, w, h);
  const foot = useFoot((s) => s.high);
  const { dock } = frameOf(h);
  useWayBack();
  const mirror = useLocale() === "ar";
  useEffect(followWatch, []);
  // over a whole view her corner reads Home (her/Corner.tsx), and what runs now is not to be seen
  const deep = stack.length > 0;
  useEffect(() => (deep ? followWhole() : holdHome()), [deep]);
  useEffect(() => () => useViews.setState({ stack: [] }), []);
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("monitoring.title")], title: t("monitoring.title") }), []));
  usePrompts(null);
  useEscape(deep, back);
  const open = stack[stack.length - 1];
  return (
    <div ref={page} className="lm-monitoring" data-page="monitoring" data-deep={open ? "" : undefined} aria-busy={!ways && !old}>
      <h1 className="lm-monitoring__title">{t("monitoring.title")}</h1>
      <div className="lm-monitoring__face">
        {seat}
        <Material />
        {ways ? <Face across={ways} atOnce={atOnce} w={w} h={h} grown={grown} bottom={h - dock - FOOT_AT - foot - UNDER} mirror={mirror} /> : old ? <Refused /> : <Reading />}
      </div>
      {open && ways ? (
        <div key={stack.length} className="lm-monitoring__deep" style={open.from ? ({ transformOrigin: `${open.from[0]}px ${open.from[1]}px` } as CSSProperties) : undefined}>
          {open.view.kind === "way" ? (
            <Whole id={open.view.id} across={ways} mirror={mirror} />
          ) : open.view.kind === "went" ? (
            <Went of={open.view.of} />
          ) : open.view.kind === "load" ? (
            <Load mirror={mirror} />
          ) : (
            <Waits />
          )}
        </div>
      ) : null}
    </div>
  );
}

// ---------- the one thing that matters now ----------

/** What can be done about it, and what came of it. */
export function useDeed() {
  const writes = useWrites();
  const { run: write } = writes;
  const [told, setTold] = useState("");
  const run = useCallback(
    async (key: string, work: () => Promise<string>) => {
      setTold("");
      const said = await write(key, work);
      if (said !== undefined) setTold(said);
    },
    [write],
  );
  return { busy: writes.busy, refused: Object.values(writes.refused)[0] ?? "", told, run };
}
export type Deed = ReturnType<typeof useDeed>;

export const switchTo = (deed: Deed, account: string, way: UsageWay): void =>
  void deed.run("switch", async () => {
    const accounts = await api.switchUsageAccount(account);
    useWatch.setState({ accounts });
    void readParts();
    return t("monitoring.do.switched", { way: nameOf(way) });
  });

export const signIn = (deed: Deed, account: string): void =>
  void deed.run("sign_in", async () => {
    const { started, command } = await api.signInUsageAccount(account);
    return started ? t("monitoring.do.signing") : t("monitoring.do.command", { command });
  });

/** What came of a deed, said once where it was done. */
export function Told({ deed }: { deed: Deed }) {
  return (
    <p className="lm-monitoring__told" role="status" data-refused={deed.refused ? "" : undefined}>
      {deed.refused ? t("monitoring.do.failed", { why: deed.refused }) : deed.told}
    </p>
  );
}

export const HeadLine = memo(function HeadLine({ across, now }: { across: UsageAcross; now: number }) {
  const head = useMemo(() => headOf(across, now), [across, now]);
  const deed = useDeed();
  return (
    <div className="lm-monitoring__head">
      <p className="lm-monitoring__say">{headWords(head, now)}</p>
      {deed.told || deed.refused ? <Told deed={deed} /> : <Act head={head} deed={deed} />}
    </div>
  );
});

function Act({ head: { act }, deed }: { head: Head; deed: Deed }) {
  if (!act) return null;
  if (act.do === "engine")
    return (
      <a className="lm-monitoring__pill" data-yours="" href="#settings/engine">
        {t("monitoring.do.engine")}
      </a>
    );
  return (
    <button type="button" className="lm-monitoring__pill" data-yours="" disabled={deed.busy !== null} onClick={() => (act.do === "switch" ? switchTo(deed, act.account, act.way) : signIn(deed, act.account))}>
      {act.do === "switch" ? t("monitoring.do.switch", { way: nameOf(act.way) }) : t("monitoring.do.sign_in")}
    </button>
  );
}

// ---------- the foot ----------

type IsReading = "no" | "now" | "failed";

/** Reads everything again; a way that cannot be read says so where the time stands. */
export function ReadAgain({ ways, now }: { ways: readonly UsageWay[]; now: number }) {
  const [reading, setReading] = useState<IsReading>("no");
  const old = useAround((s) => s.waysOld);
  const read = oldestOf(ways);
  const again = () => {
    setReading("now");
    Promise.all([readAgain(), readParts()]).then(
      () => setReading("no"),
      () => setReading("failed"),
    );
  };
  const when = read === null ? null : agoOf(read, now);
  return (
    <span className="lm-monitoring__read">
      <span role="status">
        {reading === "now" ? t("monitoring.foot.reading") : reading === "failed" ? t("monitoring.foot.failed") : when === null ? null : t(old ? "monitoring.foot.old" : "monitoring.foot.read", { when })}
      </span>
      <button type="button" className="lm-monitoring__link" disabled={reading === "now"} onClick={again}>
        {t("monitoring.foot.again")}
      </button>
    </span>
  );
}

/** What is paid for and would be left over, which devices need no account, and when it was read. */
export const Foot = memo(function Foot({ across }: { across: UsageAcross }) {
  const now = useNow();
  const settings = useWatch((s) => s.settings);
  const lost = useWatch((s) => s.failed);
  const calledFailed = useWatch((s) => s.calledFailed);
  const failed = [...FIRST.filter((k) => lost.includes(k) || (k === "ledger" && calledFailed)), ...(useHome((s) => s.load === "problem") ? ["going"] : [])];
  // of this computer the line above says it already
  const apart = withoutAccount(across.ways).filter((o) => o.peer_id !== undefined || headOf(across, now).kind !== "apart");
  const unused = unusedOf(across.ways, numberOf(settings, "notify_unused_pct") ?? UNUSED_PCT, now)[0];
  // the plans are looked at so often; a forecast from longer ago says of when it is
  const round = (numberOf(settings, "poll_min") ?? POLL_MIN) * 60_000;
  const from = unused && unused.read !== null && now - unused.read > round ? agoOf(unused.read, now) : null;
  // what the keys have cost is counted here: only a subscription is asked, or what could not be read
  const old = useAround((s) => s.waysOld);
  const again = old || failed.length > 0 || halfOf(across.ways, "plan", now).length > 0;
  const ref = useHeight((high) => useFoot.setState({ high }));
  return (
    <div ref={ref} className="lm-monitoring__foot">
      {unused ? (
        <Door to={{ kind: "way", id: unused.way.id }} door="unused" className="lm-monitoring__link" data-yours="">
          {t(from ? "monitoring.foot.unused.old" : "monitoring.foot.unused", { share: shareWord(unused.share), way: nameOf(unused.way), when: whenWord(unused.at, now), read: from ?? "" })}
        </Door>
      ) : null}
      {apart.length ? <span>{t("monitoring.foot.apart", { n: apart.length, list: andList(apart.map((o) => o.name)) })}</span> : null}
      <LoadLine />
      {again ? <ReadAgain ways={accountsOf(across.ways)} now={now} /> : null}
      {failed.length ? <span className="lm-monitoring__failed">{failedWord(failed)}</span> : null}
    </div>
  );
});

const failedWord = (failed: readonly string[]): string => t("monitoring.part.failed", { list: andList(failed.map((f) => t(`monitoring.part.${f}` as MessageKey))) });

/** Says which of these could not be read the last time, where a whole view would show them. */
export function Failed({ of }: { of: readonly PartKey[] }) {
  const all = useWatch((s) => s.failed);
  const failed = of.filter((k) => all.includes(k));
  return failed.length ? <p className="lm-monitoring__note lm-monitoring__failed">{failedWord(failed)}</p> : null;
}

// ---------- what runs now ----------

/** What runs now on this computer, in a few words; nothing when nothing does. */
export function Goes() {
  const going = useHome((s) => s.view?.going);
  const spaces = useMain((s) => s.spaces);
  if (!going?.length) return null;
  const names = [...new Set(going.map((g) => spaces.find((s) => s.id === g.space_id)?.name ?? g.title).filter(Boolean))];
  const n = names.length || going.length;
  // two are still named; of more the number says it, and their names stand behind it
  return (
    <p className="lm-monitoring__goes" title={n > 1 && names.length ? andList(names) : undefined}>
      {names.length && n <= 2 ? t("monitoring.going", { what: andList(names) }) : t("monitoring.going.many", { n })}
    </p>
  );
}

// ---------- nothing to show ----------

/** The line is there at once, and says what it waits for only when that takes a while. */
function Reading() {
  return (
    <div className="lm-monitoring__nothing" data-reading="">
      <i className="lm-monitoring__line" aria-hidden="true" />
      <p className="lm-monitoring__lead" role="status">
        {t("monitoring.reading")}
      </p>
    </div>
  );
}

function Refused() {
  return (
    <div className="lm-monitoring__nothing" role="alert">
      <p className="lm-monitoring__say">{t("monitoring.refused")}</p>
      <i className="lm-monitoring__line" aria-hidden="true" />
      <button type="button" className="lm-monitoring__pill" data-yours="" onClick={() => void readAgain().catch(() => undefined)}>
        {t("monitoring.try")}
      </button>
    </div>
  );
}
