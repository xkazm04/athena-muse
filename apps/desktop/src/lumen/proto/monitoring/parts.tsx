// What the three versions of Monitoring share (ADR NEXT-sp): the frame with its states, the one sentence about now and
// what can be done, the quiet row at the foot, and the way into the whole views. A version is the face of all that.

import { type ComponentType, type CSSProperties, type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import type { UsageAcross, UsageWay } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { oldestOf } from "../../around/model";
import { readAgain, useAround } from "../../around/store";
import { agoOf, nameOf, whenWord } from "../../around/words";
import { useNow } from "../../home/now";
import { frameOf } from "../../home/poses";
import { andList } from "../../locale/format";
import { t, useLocale } from "../../locale/t";
import { useWrites } from "../../settings/reads";
import { Mark } from "../../setup/marks";
import { usePrompts, useStageHead } from "../../shell/api";
import type { HeadSpec } from "../../shell/state";
import { onLetters } from "../../theme/letters";
import { type Computer, computersOf, type Head, headOf, monthKey, numberOf, unusedOf } from "./model";
import { followWatch, readParts, useWatch } from "./store";
import { Turned } from "./Vessel";
import { useViews, useWayBack, type View } from "./view";
import { Waits } from "./Waits";
import { Went } from "./Went";
import { Whole } from "./Whole";
import { headWords, monthBrief, shareWord } from "./words";

export interface FaceProps {
  across: UsageAcross;
  computers: Computer[];
  now: number;
  /** Px of the window. */
  w: number;
  h: number;
  /** How much larger the letters are than those the places were made for: 1 for the sizes of today. */
  grown: number;
  /** Where the sentence over it ends and the foot under it begins, px: long words take a second row. */
  top: number;
  bottom: number;
  /** The page is read from the right. */
  mirror: boolean;
}

/** So far under the bar the sentence stands, as a share of the window, and so far over the dock the foot, px
 *  (monitoring.css). */
const HEAD_AT = 0.022;
const FOOT_AT = 6;

/** How high they are, px, as they are drawn; what stands between them takes its place from that. */
const useHeights = create(() => ({ head: 40, foot: 28 }));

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
    <span className="lm-pp-monitoring__mark" aria-hidden="true">
      <Mark id={way.engine === "claude_code" ? "claude" : (way.provider ?? "chip")} />
    </span>
  );
}

/** Opens a whole view from what was pressed. `door`: its own name on the page, for the way back. */
export function Door({ to, door, className, label, style, children, ...rest }: { to: View; door: string; className?: string; label?: string; style?: CSSProperties; children?: ReactNode } & Record<`data-${string}`, string | undefined>) {
  const open = useViews((s) => s.open);
  return (
    <button type="button" {...rest} data-door={door} className={className} aria-label={label} style={style} onClick={(e) => open(to, e.currentTarget)}>
      {children}
    </button>
  );
}

export function Monitoring({ Face, name, seat }: { Face: ComponentType<FaceProps>; name: string; seat?: ReactNode }) {
  const ways = useAround((s) => s.ways);
  const old = useAround((s) => s.waysOld);
  const stack = useViews((s) => s.stack);
  const back = useViews((s) => s.back);
  const now = useNow();
  const { w, h } = useWindow();
  const page = useRef<HTMLDivElement>(null);
  const grown = useGrown(page, w, h);
  const { head, foot } = useHeights();
  const { bar, dock } = frameOf(h);
  useWayBack();
  const mirror = useLocale() === "ar";
  useEffect(followWatch, []);
  useEffect(() => () => useViews.setState({ stack: [] }), []);
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("pp.monitoring.title")], title: t("pp.monitoring.title") }), []));
  usePrompts(null);
  useEscape(stack.length > 0, back);
  const computers = useMemo(() => (ways ? computersOf(ways, "") : []), [ways]);
  const open = stack[stack.length - 1];
  const some = !!ways && (ways.ways.length > 0 || ways.silent.length > 0);
  return (
    <div ref={page} className="lm-pp lm-pp-monitoring" data-lm-pp="monitoring" data-face={name} data-deep={open ? "" : undefined} aria-busy={!ways && !old}>
      <h1 className="lm-pp-monitoring__title">{t("pp.monitoring.title")}</h1>
      <div className="lm-pp-monitoring__face">
        {seat}
        {some ? <Face across={ways} computers={computers} now={now} w={w} h={h} grown={grown} top={bar + h * HEAD_AT + head} bottom={h - dock - FOOT_AT - foot} mirror={mirror} /> : ways ? <Nothing /> : old ? <Refused /> : <Reading />}
      </div>
      {open && ways ? (
        <div key={stack.length} className="lm-pp-monitoring__deep" style={open.from ? ({ transformOrigin: `${open.from[0]}px ${open.from[1]}px` } as CSSProperties) : undefined}>
          {open.view.kind === "way" ? (
            <Whole id={open.view.id} computer={open.view.computer} across={ways} now={now} mirror={mirror} face={name} />
          ) : open.view.kind === "went" ? (
            <Went now={now} mirror={mirror} />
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
    return t("pp.monitoring.do.switched", { way: nameOf(way) });
  });

export const signIn = (deed: Deed, account: string): void =>
  void deed.run("sign_in", async () => {
    const { started, command } = await api.signInUsageAccount(account);
    return started ? t("pp.monitoring.do.signing") : t("pp.monitoring.do.command", { command });
  });

/** What came of a deed, said once where it was done. */
export function Told({ deed }: { deed: Deed }) {
  return (
    <p className="lm-pp-monitoring__told" role="status" data-refused={deed.refused ? "" : undefined}>
      {deed.refused ? t("pp.monitoring.do.failed", { why: deed.refused }) : deed.told}
    </p>
  );
}

export function HeadLine({ across, now }: { across: UsageAcross; now: number }) {
  const head = useMemo(() => headOf(across, now), [across, now]);
  const deed = useDeed();
  const ref = useHeight((head) => useHeights.setState({ head }));
  return (
    <div ref={ref} className="lm-pp-monitoring__head">
      <p className="lm-pp-monitoring__say">{headWords(head, now)}</p>
      {deed.told || deed.refused ? <Told deed={deed} /> : <Act head={head} deed={deed} />}
    </div>
  );
}

function Act({ head: { act }, deed }: { head: Head; deed: Deed }) {
  if (!act) return null;
  if (act.do === "engine")
    return (
      <a className="lm-pp-monitoring__pill" data-yours="" href="#settings/engine">
        {t("pp.monitoring.do.engine")}
      </a>
    );
  return (
    <button type="button" className="lm-pp-monitoring__pill" data-yours="" disabled={deed.busy !== null} onClick={() => (act.do === "switch" ? switchTo(deed, act.account, act.way) : signIn(deed, act.account))}>
      {act.do === "switch" ? t("pp.monitoring.do.switch", { way: nameOf(act.way) }) : t("pp.monitoring.do.sign_in")}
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
    <span className="lm-pp-monitoring__read">
      <span role="status">
        {reading === "now" ? t("pp.monitoring.foot.reading") : reading === "failed" ? t("pp.monitoring.foot.failed") : when === null ? null : t(old ? "pp.monitoring.foot.old" : "pp.monitoring.foot.read", { when })}
      </span>
      <button type="button" className="lm-pp-monitoring__link" disabled={reading === "now"} onClick={again}>
        {t("pp.monitoring.foot.again")}
      </button>
    </span>
  );
}

/** What this month came to, what is paid for and left over, and when it was read: each leads to where it is whole. */
export function Foot({ across, now }: { across: UsageAcross; now: number }) {
  const { ledger, settings, failed } = useWatch();
  const month = ledger?.months?.find((m) => m.month === monthKey(now)) ?? (ledger ? { month: monthKey(now), calls: 0, cost_usd: 0, cost_estimated: false } : null);
  const unused = unusedOf(across.ways, numberOf(settings, "notify_unused_pct") ?? UNUSED_PCT, now)[0];
  // the plans are looked at so often; a forecast from longer ago says of when it is
  const round = (numberOf(settings, "poll_min") ?? POLL_MIN) * 60_000;
  const from = unused && unused.read !== null && now - unused.read > round ? agoOf(unused.read, now) : null;
  const ref = useHeight((foot) => useHeights.setState({ foot }));
  return (
    <div ref={ref} className="lm-pp-monitoring__foot">
      {month ? (
        <Door to={{ kind: "went" }} door="went" className="lm-pp-monitoring__link">
          {monthBrief(month, now)}
        </Door>
      ) : null}
      {unused ? (
        <Door to={{ kind: "way", id: unused.way.id }} door="unused" className="lm-pp-monitoring__link" data-yours="">
          {t(from ? "pp.monitoring.foot.unused.old" : "pp.monitoring.foot.unused", { share: shareWord(unused.share), way: nameOf(unused.way), when: whenWord(unused.at, now), read: from ?? "" })}
        </Door>
      ) : null}
      <ReadAgain ways={across.ways} now={now} />
      {failed.length ? <span className="lm-pp-monitoring__failed">{t("pp.monitoring.part.failed", { list: andList(failed.map((f) => t(`pp.monitoring.part.${f}`))) })}</span> : null}
    </div>
  );
}

// ---------- the computers ----------

/** What runs now on this computer, in a few words; "" when nothing does. */
export function useGoing(): string {
  const going = useWatch((s) => s.going);
  const spaces = useMain((s) => s.spaces);
  if (!going?.length) return "";
  const names = [...new Set(going.map((g) => spaces.find((s) => s.id === g.space_id)?.name ?? g.title).filter(Boolean))];
  const n = names.length || going.length;
  return n === 1 && names[0] ? t("pp.monitoring.going", { what: names[0] }) : t("pp.monitoring.going.many", { n });
}

// ---------- nothing to show ----------

const KINDS = [
  { shape: "jar", kind: "plan" },
  { shape: "glass", kind: "key" },
  { shape: "spring", kind: "local" },
] as const;

/** The three kinds there can be stand there already, only drawn and not filled; each leads to where it is chosen. */
function Nothing() {
  return (
    <div className="lm-pp-monitoring__nothing">
      <p className="lm-pp-monitoring__say">{t("pp.monitoring.head.none")}</p>
      <ul className="lm-pp-monitoring__kindsof">
        {KINDS.map(({ shape, kind }) => (
          <li key={kind}>
            <a href="#settings/engine">
              <Turned shape={shape} left={null} room="unknown" />
              <span>{t(`pp.monitoring.whole.kind.${kind}`)}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="lm-pp-monitoring__lead">{t("pp.monitoring.empty.lead")}</p>
      <a className="lm-pp-monitoring__pill" data-yours="" href="#settings/engine">
        {t("pp.monitoring.do.engine")}
      </a>
    </div>
  );
}

/** The line is there at once, and says what it waits for only when that takes a while. */
function Reading() {
  return (
    <div className="lm-pp-monitoring__nothing" data-reading="">
      <i className="lm-pp-monitoring__line" aria-hidden="true" />
      <p className="lm-pp-monitoring__lead" role="status">
        {t("pp.monitoring.reading")}
      </p>
    </div>
  );
}

function Refused() {
  return (
    <div className="lm-pp-monitoring__nothing" role="alert">
      <p className="lm-pp-monitoring__say">{t("pp.monitoring.refused")}</p>
      <i className="lm-pp-monitoring__line" aria-hidden="true" />
      <button type="button" className="lm-pp-monitoring__pill" data-yours="" onClick={() => void readAgain().catch(() => undefined)}>
        {t("pp.monitoring.try")}
      </button>
    </div>
  );
}
