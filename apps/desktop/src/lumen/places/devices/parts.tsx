// The parts of Devices (ADR 0197): the page's state, the answer to a device that asks, a device added with her in
// place, doing it by hand once that failed, and the facts and acts of one device. What they do is in
// settings/devices/store.ts, which the bar and the waiting card read too.

// the code a phone scans looks as it does in Settings: dark on light, whatever the palette
import "../../settings/devices/devices.css";
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GRANTS, type DeviceKind, type DevicesView, type PeerView } from "../../../lib/fleet";
import { useMain } from "../../../main/store";
import { useNow } from "../../home/now";
import { t, useLocale, wordsDir } from "../../locale/t";
import { readBehind } from "../../motion/turns";
import { buildWords, CHECK_STATE, checkedWords, connectingOf, reasonWords, type Next } from "../../settings/devices/connecting";
import { groupCode, isLive, joinPicks, msLeft, WINDOW_MS } from "../../settings/devices/pairing";
import { QrSvg, qrPicture } from "../../settings/devices/QrSvg";
import { isArmed, startDevices, useDevices } from "../../settings/devices/store";
import { useShownHere } from "../../settings/devices/asks";
import { figuresOf } from "../../settings/devices/vitals";
import { joinWords } from "../../settings/devices/words";
import { WorksFor } from "../../settings/devices/work";
import { useAskHandler, useBackHandler, useStageHead } from "../../shell/api";
import { inLetters, onLetters } from "../../theme/letters";
import { focusPanel, openSheet, unfocus, useLayers } from "../../shell/state";
import { failedThere, farOf, MILES, useAdding, LOOKS_MS } from "./adding";
import { type Device, devicesOf, mayOf, stays } from "./model";
import { addressHere, askWords, needsWords, roomWords, shareWords, sinceWords, stepWords } from "./words";

/** The shell's layer a whole view stands on: Escape closes it as it closes every other. */
const LAYER = "devices-page";
/** Where the road between the devices is got by hand. */
const TAILSCALE = "https://tailscale.com/download";

/** What is open over the page. */
export type At = { what: "device"; key: string } | { what: "add"; kind: DeviceKind };

export interface Page {
  view: DevicesView | null;
  problem: string | null;
  now: number;
  w: number;
  h: number;
  /** A length that holds letters, times this, at the text size chosen (theme/letters.ts). */
  grow: number;
  /** The page is read from right to left. */
  mirror: boolean;
  all: Device[];
  at: At | null;
  /** The device that is open. */
  open: Device | null;
  /** `how`: she tries again with one that came to nothing before, the person does it by hand, or the other computer is
   *  asked at once. */
  show(at: At, how?: "again" | "hand" | "ask"): void;
  close(): void;
}

/** Where one of them stands on the line. */
export const thingOf = (key: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>(".lm-dl-row [data-key]")].find((el) => el.dataset.key === key);

function useWindow(): { w: number; h: number; grow: number } {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight, grow: inLetters(1) });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const again = () => setSize(read());
    addEventListener("resize", again);
    const letters = onLetters(again);
    return () => {
      removeEventListener("resize", again);
      letters();
    };
  }, []);
  return size;
}

export function usePage(): Page {
  const [picks] = useState(stays);
  const view = useDevices(picks);
  const problem = useDevices((s) => s.problem);
  const now = useNow();
  const size = useWindow();
  const mirror = useLocale() === "ar";
  const [at, setAt] = useState<At | null>(null);
  const from = useRef<HTMLElement | null>(null);
  const on = useLayers((s) => s.focused === LAYER);
  // who else is near is asked where one of them can be picked (`ByHand`)
  useEffect(() => {
    let stop: (() => void) | undefined;
    const off = readBehind(useDevices.getState().view !== null, () => (stop = startDevices(false)));
    return () => {
      off();
      stop?.();
    };
  }, []);
  useStageHead(useMemo(() => ({ kicker: [t("brand.name"), t("devices.title")], title: t("devices.title") }), []));

  const show = useCallback((next: At, how?: "again" | "hand" | "ask") => {
    const el = document.activeElement;
    if (!useLayers.getState().focused) from.current = el instanceof HTMLElement && el !== document.body ? el : null;
    setAt(next);
    focusPanel(LAYER);
    if (next.what !== "add") return;
    const adding = useAdding.getState();
    if (how === "hand") adding.byHandNow(next.kind);
    else if (next.kind === "pc" && how !== "again") {
      adding.connect();
      if (how === "ask") void useDevices.getState().connect();
    }
    else void adding.begin(next.kind).then(() => (how === "again" && useAdding.getState().failed?.by === "her" ? useAdding.getState().again() : undefined));
  }, []);
  const close = useCallback(() => unfocus(), []);

  // however the layer closed, the page goes back to the devices, and the keyboard to where it came from
  useEffect(() => {
    if (on || !at) return;
    setAt(null);
    useAdding.getState().end();
    // what was pressed may be gone: then to the device itself
    const key = at.what === "device" ? at.key : `add.${at.kind}`;
    requestAnimationFrame(() => (from.current?.isConnected ? from.current : thingOf(key))?.focus({ preventScroll: true }));
  }, [on, at]);
  useEffect(
    () => () => {
      if (useLayers.getState().focused === LAYER) unfocus();
      useAdding.getState().end();
    },
    [],
  );

  const all = useMemo(() => devicesOf(view, now), [view, now]);
  const open = at?.what === "device" ? (all.find((d) => d.key === at.key) ?? null) : null;
  // it was removed, or let in: nothing is left to show of it here
  useEffect(() => {
    if (at?.what === "device" && view && !open) unfocus();
  }, [at, view, open]);
  return { view, problem, now, ...size, mirror, all, at: on ? at : null, open: on ? open : null, show, close };
}

/** Moves on every second while something runs down. */
function useSecond(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [on]);
  return now;
}

export function Back({ onClick, children }: { onClick(): void; children?: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <button ref={ref} type="button" className="lm-dl-back" onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M10 3 5 8l5 5" />
      </svg>
      {children ?? t("devices.back")}
    </button>
  );
}

/** What is shown is as old as the last read that came through. */
export function Stale() {
  return (
    <p className="lm-dl-note">
      {t("devices.say.stale")}{" "}
      <button type="button" className="lm-dl-quiet" onClick={() => void useDevices.getState().load()}>
        {t("devices.again")}
      </button>
    </p>
  );
}

/** Nothing was read yet, or it could not be. */
export function Nothing({ page }: { page: Page }) {
  return (
    <div className="lm-dl-head" role={page.problem ? "alert" : undefined}>
      <h2>{t(page.problem ? "devices.say.refused" : "devices.say.reading")}</h2>
      {page.problem ? (
        <>
          <p>{page.problem}</p>
          <div className="lm-dl-deeds">
            <button type="button" className="lm-dl-deed" data-main="" onClick={() => void useDevices.getState().load()}>
              {t("devices.again")}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---------- it asks to be let in ----------

/** What it may do, to be unticked, and yes or no. Yes wakes a moment after it was shown (store.ts ARM_MS). */
export function Answer({ of }: { of: Device }) {
  const row = of.pending!;
  const id = row.pairing_id;
  useShownHere(id);
  const seen = useDevices((s) => s.seenAt[id]);
  const off = useDevices((s) => s.unticked[id]) ?? [];
  const busy = useDevices((s) => !!s.busy[id]);
  const error = useDevices((s) => s.errors[id]);
  const [armed, setArmed] = useState(() => isArmed(seen, Date.now()));
  useEffect(() => {
    if (armed) return;
    const soon = setInterval(() => setArmed(isArmed(seen, Date.now())), 200);
    return () => clearInterval(soon);
  }, [armed, seen]);
  const asked = GRANTS.filter((g) => row.requested_grants.includes(g));
  const none = asked.every((g) => off.includes(g));
  const { answer, toggleGrant } = useDevices.getState();
  // it is answered and gone: the keyboard goes to the first of the devices, unless something else took it
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = ref.current?.closest(".lm-devices");
    return () =>
      void requestAnimationFrame(() => {
        if (useDevices.getState().view?.pending.some((p) => p.pairing_id === id)) return;
        if (document.activeElement === document.body && !page?.querySelector(".lm-dl-adding")) page?.querySelector<HTMLElement>("li > button")?.focus({ preventScroll: true });
      });
  }, [id]);
  return (
    <div ref={ref} className="lm-dl-answer">
      <div className="lm-dl-ticks" role="group" aria-label={t("devices.ask.may")}>
        {asked.map((g) => (
          <button key={g} type="button" role="checkbox" aria-checked={!off.includes(g)} onClick={() => toggleGrant(id, g)}>
            <Mark on={!off.includes(g)} />
            {t(`devices.may.${g}`)}
          </button>
        ))}
      </div>
      {row.address ? <p className="lm-dl-note">{t("settings.devices.pending.from", { address: row.address })}</p> : null}
      {row.replaces ? <p className="lm-dl-note">{t("settings.devices.pending.replaces", { name: row.replaces.name })}</p> : null}
      <div className="lm-dl-deeds">
        <button type="button" className="lm-dl-deed" data-main="" disabled={busy || !armed || none} onClick={() => void answer(id, "approve")}>
          {t(busy ? "devices.ask.answering" : "devices.ask.yes")}
        </button>
        <button type="button" className="lm-dl-deed" disabled={busy} onClick={() => void answer(id, "decline")}>
          {t("devices.ask.no")}
        </button>
      </div>
      {none ? <p className="lm-dl-note">{t("settings.devices.pending.none")}</p> : null}
      <Wrong words={error} />
    </div>
  );
}

function Mark({ on }: { on: boolean }) {
  return (
    <svg className="lm-dl-mark" data-on={on || undefined} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="8.4" />
      <path d={on ? "M6 10.4 9 13.2 14 7.4" : "M6.6 10h6.8"} />
    </svg>
  );
}

function Wrong({ words }: { words: string | null | undefined }) {
  return words ? (
    <p className="lm-dl-note" data-wrong="" role="alert">
      {words}
    </p>
  ) : null;
}

// ---------- one device, whole ----------

/** What it may do, its room, what is shared, and since when: each a heading and a sentence. */
export function Facts({ of, now }: { of: Device; now: number }) {
  const may = mayOf(of);
  const build = of.peer ? buildWords(of.peer) : null;
  const figures = figuresOf(of.vitals);
  if (of.standing === "asking")
    return (
      <section className="lm-dl-fact">
        <h3>{t("devices.ask.may")}</h3>
        <Answer of={of} />
      </section>
    );
  return (
    <>
      {of.standing === "needs" ? <p className="lm-dl-fact lm-dl-yours">{needsWords(of)}</p> : null}
      {build ? <p className="lm-dl-fact lm-dl-yours">{build}</p> : null}
      {may ? (
        <section className="lm-dl-fact">
          <h3>{t("devices.may")}</h3>
          <ul className="lm-dl-may">
            {may.map(({ grant, may }) => (
              <li key={grant} data-on={may || undefined}>
                <Mark on={may} />
                <span className="lm-dl-hear">{t(may ? "devices.may.yes" : "devices.may.no")} </span>
                {t(`devices.may.${grant}`)}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <Reach />
      )}
      {of.peer?.grants.includes("work") ? <WorksFor peer={of.peer} /> : null}
      <section className="lm-dl-fact">
        <h3>{t("devices.room")}</h3>
        <p>{roomWords(of)}</p>
        {of.vitals?.held ? <p className="lm-dl-note">{of.vitals.held}</p> : null}
        {figures ? <p className="lm-dl-note">{figures}</p> : null}
      </section>
      <section className="lm-dl-fact">
        <h3>{t("devices.share")}</h3>
        <p>{shareWords(of, now)}</p>
      </section>
    </>
  );
}

/** What the last check found, line by line. */
export function Checked({ peer }: { peer: PeerView }) {
  const lines = useDevices((s) => s.checks[peer.peer_id]);
  const busy = useDevices((s) => !!s.busy[`check.${peer.peer_id}`]);
  const error = useDevices((s) => s.errors[`check.${peer.peer_id}`]);
  return (
    <>
      <p className="lm-dl-note" role="status">
        {busy ? t("settings.devices.checking") : lines ? t("settings.devices.checked", { n: lines.filter((l) => l.state === "works").length, all: lines.length }) : null}
      </p>
      {lines ? (
        <ul className="lm-dl-checks" aria-label={t("settings.devices.check.of", { name: peer.name })}>
          {lines.map((line) => (
            <li key={line.what}>
              <Mark on={line.state === "works"} />
              <span>
                {checkedWords(line.what, peer.name)}
                {line.state === "works" ? <span className="lm-dl-hear">: {t(CHECK_STATE.works.word)}</span> : <em> · {t(CHECK_STATE[line.state].word)}</em>}
                {line.reason ? <small dir={wordsDir(reasonWords(line))}>{reasonWords(line)}</small> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <Wrong words={error} />
    </>
  );
}

/** Whether phones reach her on this computer: only this computer has a say in it. */
function Reach() {
  const on = useDevices((s) => s.view?.beacon.on ?? false);
  const busy = useDevices((s) => !!s.busy.beacon);
  const error = useDevices((s) => s.errors.beacon);
  const deaf = useDevices((s) => s.view?.listener.error);
  return (
    <section className="lm-dl-fact">
      <h3>{t("devices.reach")}</h3>
      <p>{t(on ? "devices.reach.on" : "devices.reach.off")}</p>
      <button type="button" className="lm-dl-quiet" disabled={busy} onClick={() => void useDevices.getState().setBeacon(!on)}>
        {t(on ? "devices.reach.stop" : "devices.reach.let")}
      </button>
      <Wrong words={error ?? (deaf ? t("settings.devices.self.cannotListen", { error: deaf }) : null)} />
    </section>
  );
}

/** What stands in the place of the facts when it is asked for: both do not fit beside a device. */
export type Instead = "check" | "talk" | "apps";

/** Its name and what can be done with it: renamed here when it is this computer, removed when it is another. */
export function Acts({ of, onInstead }: { of: Device; onInstead(what: Instead): void }) {
  const [doing, setDoing] = useState<"rename" | "remove" | null>(null);
  const [name, setName] = useState(of.name);
  const busy = useDevices((s) => !!s.busy[of.standing === "self" ? "rename" : of.key]);
  const error = useDevices((s) => s.errors[of.standing === "self" ? "rename" : of.key]);
  const checking = useDevices((s) => !!s.busy[`check.${of.key}`]);
  // Escape gives up the question before it leaves the device, and the keyboard goes back to what asked it
  const ask = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  useBackHandler(() => {
    if (!doing) return false;
    setDoing(null);
    return true;
  });
  useEffect(() => {
    if (!doing && asked.current) ask.current?.focus({ preventScroll: true });
    asked.current = !!doing;
  }, [doing]);
  if (of.standing === "asking") return null;
  const self = of.standing === "self";
  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await useDevices.getState().rename(name.trim());
    if (!useDevices.getState().errors.rename) setDoing(null);
  };
  const since = sinceWords(of);
  return (
    <div className="lm-dl-acts">
      {doing === "rename" ? (
        <form
          className="lm-dl-form"
          onSubmit={(e) => void rename(e)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            setDoing(null);
          }}
        >
          <label>
            <span>{t("devices.rename.label")}</span>
            <input value={name} maxLength={60} autoFocus dir="auto" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="lm-dl-deeds">
            <button type="submit" className="lm-dl-deed" data-main="" disabled={busy || !name.trim()}>
              {t("devices.rename.save")}
            </button>
            <button type="button" className="lm-dl-deed" onClick={() => setDoing(null)}>
              {t("devices.rename.cancel")}
            </button>
          </div>
        </form>
      ) : doing === "remove" ? (
        <>
          <p className="lm-dl-yours">{t("devices.remove.ask", { name: of.name })}</p>
          <div className="lm-dl-deeds">
            <button type="button" className="lm-dl-deed" data-main="" disabled={busy} onClick={() => void useDevices.getState().revoke(of.key)}>
              {t(busy ? "devices.remove.doing" : "devices.remove.yes")}
            </button>
            <button type="button" className="lm-dl-deed" autoFocus onClick={() => setDoing(null)}>
              {t("devices.remove.no")}
            </button>
          </div>
        </>
      ) : (
        <div className="lm-dl-deeds">
          {self ? (
            <button
              ref={ask}
              type="button"
              className="lm-dl-deed"
              onClick={() => {
                setName(of.name);
                setDoing("rename");
              }}
            >
              {t("devices.rename")}
            </button>
          ) : (
            <button ref={ask} type="button" className="lm-dl-deed" onClick={() => setDoing("remove")}>
              {t("devices.remove")}
            </button>
          )}
          {self ? (
            <button type="button" className="lm-dl-deed" onClick={() => onInstead("apps")}>
              {t("devices.apps")}
            </button>
          ) : of.peer?.kind === "pc" ? (
            <>
              <button type="button" className="lm-dl-deed" onClick={() => onInstead("talk")}>
                {t("devices.write")}
              </button>
              <button type="button" className="lm-dl-deed" disabled={checking} title={t("settings.devices.check.hint")} onClick={() => onInstead("check")}>
                {t("settings.devices.check")}
              </button>
            </>
          ) : null}
        </div>
      )}
      <Wrong words={error} />
      {doing ? null : <p className="lm-dl-note">{[since, self ? null : t("devices.rename.there")].filter(Boolean).join(" · ")}</p>}
    </div>
  );
}

// ---------- one is added, with her ----------

export interface Way {
  kind: DeviceKind;
  far: number;
  /** It asks to be let in. */
  asks: Device | null;
  /** It is there. */
  done: Device | null;
}

/** How far the light has come to a computer that is asked, before it asks back. */
const ASKED: Readonly<Record<string, number>> = { asking: 0.5, waiting_there: 0.7, waiting_here: 0.86 };

/** How far the device being added is, read from what she filed, what was signed and what the daemon lists. */
export function useWay(page: Page): Way | null {
  const { kind, step, known, connecting } = useAdding();
  const opened = useDevices((s) => (kind ? s.opened[kind] : undefined));
  const signed = useMain((s) => !!step && s.resolved.some((c) => c.id === step.id && c.state === "approved"));
  const second = useSecond(!!opened);
  if (!kind) return null;
  const connect = connecting ? page.view?.connect : undefined;
  const done = page.all.find((d) => d.peer?.kind === kind && (!known.includes(d.key) || (connect?.state === "connected" && connect.peer_id === d.key))) ?? null;
  // the one that came through the door that was opened here, or one that this computer asked first
  const asks = page.all.find((d) => d.pending?.kind === kind && (d.pending.pairing_id === opened?.pairing_id || d.pending.pair_back || d.pending.knock)) ?? null;
  const door = !!opened && msLeft(opened, second) > 0;
  const asked = connecting ? ASKED[connect?.state ?? ""] : undefined;
  if (asked && !asks && !done) return { kind, far: asked, asks, done };
  const { far } = farOf({ step, signed, road: page.view?.overlay.state === "up", door, asks: !!asks, done: !!done });
  return { kind, far, asks, done };
}

const onWindows = () => /windows/i.test(navigator.userAgent);

/** One state of the way. What was pressed may be gone with the state before it: the keyboard then stands here. */
function Now({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  });
  return (
    <div ref={ref} className="lm-dl-adding" tabIndex={-1}>
      {children}
    </div>
  );
}

/** Her words, her step, the code, the device that asks: whatever is next, and nothing beside it. */
export function Adding({ page, way }: { page: Page; way: Way }) {
  const { kind, said, busy, step, underway, failed, byHand, connecting } = useAdding();
  const cards = useMain((s) => s.resolved);
  const card = step ? cards.find((c) => c.id === step.id) : undefined;
  const opened = useDevices((s) => s.opened[way.kind]);
  const second = useSecond(!!opened);
  const words = useRef<HTMLDivElement>(null);
  const { signed, say, told, again, hand, stuck } = useAdding.getState();
  const there = failedThere(page.view);

  // a signed step: she goes on once it did its work
  const approved = card?.state === "approved";
  useEffect(() => {
    if (approved) void signed();
  }, [approved, step?.id, signed]);
  // a step that did not come about ends her way; one that came about late takes it up again
  const why = there?.words;
  const done = !!way.done;
  useEffect(() => {
    if (!done && !connecting) void told(why === undefined ? null : { by: "her", words: why });
  }, [why, done, told, connecting]);
  // the newest of her words stay in sight
  useEffect(() => void words.current?.scrollTo({ top: words.current.scrollHeight }), [said, step, failed]);

  const talks = !connecting && !failed && !way.done && !way.asks;
  useAskHandler(
    talks
      ? (text) => {
          if (busy) return "back";
          void say(text);
          return true;
        }
      : null,
    talks ? t("devices.add.answer") : null,
  );

  if (!kind) return null;
  // the short way goes on to the check, so it says itself that the other one is here
  if (connecting && !way.asks) return <Connecting page={page} />;
  if (way.done)
    return (
      <Now>
        <p className="lm-dl-says">{t("devices.add.done", { name: way.done.name })}</p>
        <div className="lm-dl-deeds">
          <button type="button" className="lm-dl-deed" data-main="" autoFocus onClick={page.close}>
            {t("devices.add.good")}
          </button>
        </div>
      </Now>
    );
  if (way.asks)
    return (
      <Now>
        <p className="lm-dl-says">{askWords(way.asks, page.view?.connect)}</p>
        <Answer key={way.asks.key} of={way.asks} />
        {connecting && page.view?.connect?.state === "waiting_here" ? <StopAsking /> : null}
      </Now>
    );
  if (byHand) return <ByHand page={page} kind={kind} />;
  if (failed)
    return (
      <Now>
        <p className="lm-dl-says">{t("devices.add.failed.title")}</p>
        <p className="lm-dl-why" role="alert">
          {failed.words}
        </p>
        <div className="lm-dl-deeds">
          <button type="button" className="lm-dl-deed" data-main="" onClick={() => void again()}>
            {t("devices.add.retry")}
          </button>
          <button type="button" className="lm-dl-deed" onClick={hand}>
            {t("devices.add.hand")}
          </button>
        </div>
      </Now>
    );

  const live = isLive(opened, second, []);
  const last = said.at(-1);
  const goes = !!step && underway === step.id && approved && !busy && step.tool !== "open_pairing";
  return (
    <Now>
      <div ref={words} className="lm-dl-talk" aria-live="polite">
        {said.slice(0, -1).map((x, i) => (
          <p key={i} data-who={x.who} dir="auto">
            <span className="lm-dl-hear">{t(x.who === "you" ? "devices.add.you" : "devices.add.her")}: </span>
            {x.text.trim()}
          </p>
        ))}
        <p className="lm-dl-says" data-who={last?.who ?? "her"} dir="auto">
          {last?.text.trim() || t("devices.add.thinking")}
        </p>
      </div>
      {live && !busy ? <Code page={page} kind={kind} /> : null}
      {step && !card && !busy && !(live && step.tool === "open_pairing") ? (
        <button type="button" className="lm-dl-step" onClick={() => openSheet(step.id)}>
          <small>{t("devices.add.step")}</small>
          <b>{stepWords(step.tool)}</b>
          <span>{t("devices.add.sign")}</span>
        </button>
      ) : null}
      {goes ? <p className="lm-dl-note">{t("devices.add.underway")}</p> : null}
      {card && card.state !== "approved" && !busy ? (
        <div>
          <p className="lm-dl-note">{t("devices.add.declined")}</p>
          <div className="lm-dl-deeds">
            <button type="button" className="lm-dl-deed" onClick={() => void again()}>
              {t("devices.add.askAgain")}
            </button>
          </div>
        </div>
      ) : null}
      <footer>
        {onWindows() ? null : <p className="lm-dl-note">{t("devices.add.elsewhere")}</p>}
        <button type="button" className="lm-dl-quiet" onClick={stuck}>
          {t("devices.add.stuck")}
        </button>
      </footer>
    </Now>
  );
}

export function StopAsking() {
  const busy = useDevices((s) => !!s.busy.stop);
  const error = useDevices((s) => s.errors.stop);
  return (
    <>
      <button type="button" className="lm-dl-quiet" disabled={busy} onClick={() => void useDevices.getState().stopConnecting()}>
        {t("settings.devices.connect.stop")}
      </button>
      <Wrong words={error} />
    </>
  );
}

/** The other computer is asked: where that stands, and the next step. A code is under it for when it cannot be asked. */
function Connecting({ page }: { page: Page }) {
  const refusal = useDevices((s) => s.refusal);
  const checks = useDevices((s) => s.checks);
  const busy = useDevices((s) => !!s.busy.connect);
  const error = useDevices((s) => s.errors.connect);
  const stands = connectingOf({ view: page.view, refusal, checks });
  const peer = page.view?.peers.find((p) => p.peer_id === stands.peerId);
  const checking = useDevices((s) => !!s.busy[`check.${stands.peerId}`]);
  const { connect, check } = useDevices.getState();
  const act: Record<Next, () => void> = {
    connect: () => void connect(),
    again: () => void connect(stands.address),
    // she does it here, in place
    setup: () => void useAdding.getState().begin("pc"),
    check: () => void check(stands.peerId!),
  };
  return (
    <Now>
      <div role="status">
        <p className="lm-dl-says">{stands.title}</p>
        <p className="lm-dl-note">{stands.hint}</p>
      </div>
      {stands.choices.length ? (
        <div className="lm-dl-deeds" role="group" aria-label={stands.title}>
          {stands.choices.map((c) => (
            <button key={c.address} type="button" className="lm-dl-deed" disabled={busy} onClick={() => void connect(c.address)}>
              <bdi>{c.name}</bdi>
              {c.online ? null : ` (${t("settings.devices.connect.off")})`}
            </button>
          ))}
        </div>
      ) : null}
      {peer ? <Checked peer={peer} /> : null}
      {stands.next ? (
        <div className="lm-dl-deeds">
          <button type="button" className="lm-dl-deed" data-main="" disabled={busy || checking} onClick={act[stands.next.act]}>
            {busy ? t("settings.devices.connect.looking") : stands.next.label}
          </button>
        </div>
      ) : null}
      <Wrong words={error} />
      {stands.live ? (
        <StopAsking />
      ) : peer ? null : (
        <footer>
          <button type="button" className="lm-dl-quiet" onClick={() => useAdding.getState().byHandNow("pc")}>
            {t("devices.connect.code")}
          </button>
        </footer>
      )}
    </Now>
  );
}

/** The three miles of the way: what is behind is filled, where it is has a ring. */
export function Miles({ way }: { way: Way }) {
  const at = way.done ? 3 : way.asks ? 2 : way.far >= 0.5 ? 1 : 0;
  return (
    <ol className="lm-dl-miles" aria-label={t("devices.add.miles")}>
      {MILES.map((m, i) => (
        <li key={m} data-at={i < at ? "was" : i === at ? "is" : "comes"} aria-current={i === at ? "step" : undefined}>
          <i aria-hidden="true" />
          {t(`devices.add.mile.${m}`)}
        </li>
      ))}
    </ol>
  );
}

const clockOf = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;

/** The way in, while its window lives: a phone scans it, a computer types it. The address is a key; it is drawn and never said. */
function Code({ page, kind }: { page: Page; kind: DeviceKind }) {
  const opened = useDevices((s) => s.opened[kind]);
  const busy = useDevices((s) => !!s.busy[`pairing.${kind}`]);
  const error = useDevices((s) => s.errors[`pairing.${kind}`]);
  const now = useSecond(true);
  const url = opened?.url ?? null;
  const picture = useMemo(() => (url ? qrPicture(url) : null), [url]);
  const left = opened ? msLeft(opened, now) : 0;
  const mint = () => void useDevices.getState().openPairing(kind);
  if (!opened || left <= 0)
    return (
      <div className="lm-dl-code">
        <p className="lm-dl-note">{t(busy ? "devices.code.making" : "devices.code.over")}</p>
        <button type="button" className="lm-dl-deed" data-main="" disabled={busy} onClick={mint}>
          {t("devices.code.new")}
        </button>
        <Wrong words={error} />
      </div>
    );
  const address = addressHere(page.view);
  return (
    <div className="lm-dl-code">
      {kind === "phone" && picture ? (
        <span className="lm-dl-qr">
          <QrSvg picture={picture} label={t("settings.devices.qr")} />
        </span>
      ) : null}
      <div>
        <p>{t(kind === "pc" ? "devices.code.type" : picture ? "devices.code.scan" : "devices.code.noRoad")}</p>
        {kind === "pc" ? <strong dir="ltr">{groupCode(opened.code)}</strong> : null}
        {kind === "pc" && address ? (
          <p className="lm-dl-note">
            {t("devices.code.address")} <bdi dir="ltr">{address}</bdi>
          </p>
        ) : null}
        <span className="lm-dl-left" role="timer">
          <i aria-hidden="true" style={{ inlineSize: `${Math.min(100, (left / WINDOW_MS) * 100).toFixed(1)}%` }} />
          {t("devices.code.left", { time: clockOf(left) })}
        </span>
      </div>
    </div>
  );
}

/** By hand the road comes first as well: without it no code leads here. What to do is said, and once it is there the way
 *  goes on by itself. */
function Road({ page, kind }: { page: Page; kind: DeviceKind }) {
  useEffect(() => {
    const looks = setInterval(() => void useDevices.getState().load(), LOOKS_MS);
    return () => clearInterval(looks);
  }, []);
  const absent = page.view?.overlay.state === "absent";
  return (
    <>
      <p className="lm-dl-says">{t("devices.hand.road")}</p>
      <p className="lm-dl-why">{t(absent ? (kind === "phone" ? "devices.hand.road.phone" : "devices.hand.road.pc") : "devices.hand.road.signIn")}</p>
      {absent ? (
        <div className="lm-dl-deeds">
          <a className="lm-dl-deed" data-main="" href={TAILSCALE} target="_blank" rel="noreferrer">
            {t("devices.hand.road.get")}
          </a>
        </div>
      ) : null}
      <p className="lm-dl-note">{t("devices.hand.road.goes")}</p>
    </>
  );
}

/** Without her, once her way failed: this computer shows a code, or it types the other one's. */
function ByHand({ page, kind }: { page: Page; kind: DeviceKind }) {
  const road = page.view?.overlay.state === "up";
  const [side, setSide] = useState<"this" | "other" | null>(kind === "phone" ? "this" : null);
  const { again } = useAdding.getState();
  const live = useRef(false);
  // one step before the form that lists them, so that they stand in it when it opens
  const picks = kind === "pc" && road;
  useEffect(() => (picks ? startDevices() : undefined), [picks]);
  // a phone's code is made when it is asked for, and only if none lives
  useEffect(() => {
    if (side !== "this" || !road || live.current) return;
    live.current = true;
    if (!isLive(useDevices.getState().opened[kind], Date.now(), [])) void useDevices.getState().openPairing(kind);
  }, [side, kind, road]);
  return (
    <Now>
      {road ? <p className="lm-dl-says">{t(side === null ? "devices.hand.which" : kind === "phone" ? "devices.add.phone" : "devices.add.pc")}</p> : null}
      {!road ? (
        <Road page={page} kind={kind} />
      ) : side === null ? (
        <div className="lm-dl-deeds">
          <button type="button" className="lm-dl-deed" data-main="" onClick={() => setSide("this")}>
            {t("devices.hand.this")}
          </button>
          <button type="button" className="lm-dl-deed" onClick={() => setSide("other")}>
            {t("devices.hand.other")}
          </button>
        </div>
      ) : side === "this" ? (
        <Code page={page} kind={kind} />
      ) : (
        <Join page={page} />
      )}
      <footer>
        <button type="button" className="lm-dl-quiet" onClick={() => void again()}>
          {t("devices.add.retry")}
        </button>
      </footer>
    </Now>
  );
}

function Join({ page }: { page: Page }) {
  const overlay = useDevices((s) => s.overlay);
  const busy = useDevices((s) => !!s.busy.join);
  const error = useDevices((s) => s.errors.join);
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const { rows } = joinPicks(overlay);
  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (address.trim() && code.trim()) void useDevices.getState().join(address, code);
  };
  return (
    <form className="lm-dl-form" onSubmit={ask}>
      {rows.length ? (
        <div className="lm-dl-deeds" role="group" aria-label={t("settings.devices.join.picksLabel")}>
          {rows.map((r) => (
            <button key={r.ip} type="button" className="lm-dl-deed" aria-pressed={address === r.ip} onClick={() => setAddress(r.ip)}>
              <bdi>{r.name}</bdi>
            </button>
          ))}
        </div>
      ) : null}
      <label>
        <span>{t("devices.hand.address")}</span>
        <input dir="ltr" value={address} autoComplete="off" spellCheck={false} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <label>
        <span>{t("devices.hand.code")}</span>
        <input dir="ltr" className="lm-dl-codebox" value={code} maxLength={9} autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} />
      </label>
      <div className="lm-dl-deeds">
        <button type="submit" className="lm-dl-deed" data-main="" disabled={busy || !address.trim() || !code.trim()}>
          {t("devices.hand.ask")}
        </button>
      </div>
      {page.view?.joining.map((j) => (
        <p key={j.join_id} className="lm-dl-note">
          {t("devices.hand.asked", { name: j.name || j.address, state: joinWords(j.state) })}
        </p>
      ))}
      <p className="lm-dl-note">{t("devices.hand.next")}</p>
      <Wrong words={error} />
    </form>
  );
}
