// What the person touches of the voice (ADR 0096): the dock's microphone and the strip above the question
// box that says what it is doing, the switch for conversation on the ChatGPT plan with what it costs, and
// the Stop and Read again controls on her reply.

import { useEffect, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { chatgptChosen, setConversation, useConversation } from "./conversation";
import { beginHold, canHear, cancelHold, finishHold, useHear, type HearOffer } from "./hold";
import { holdKey, keyLabel } from "./keys";
import { canRead, followReplies, replay, stopReading, useReading } from "./readout";
import { installSide, loadVoice, reasonOf, removeSide, useVoiceStatus } from "./status";
import { useVoice as useWords } from "../shell/words";
import "./voice.css";

/** Mounted once by the shell: the voice is read, and her replies are followed while speaking is on. */
export function useVoiceFront(): void {
  useEffect(() => {
    void loadVoice();
    return followReplies();
  }, []);
}

const micIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </svg>
);

/** The microphone's state, for its look and its words. */
function useMicState(): string {
  const phase = useHear((s) => s.phase);
  const status = useVoiceStatus((s) => s.status);
  const on = useConversation((s) => s.on);
  if (phase !== "idle" && phase !== "refused") return phase;
  const hear = status?.hear;
  const side = !hear || hear.engine === "off" ? "off" : hear.engine === "chatgpt" && hear.state === "ready" && !on ? "asleep" : hear.state;
  // Off, not downloaded or downloading keep their quiet look while the strip says so; only a hold that
  // failed on a side that is ready shows as refused.
  return phase === "refused" && side === "ready" ? "refused" : side;
}

/** The dock's microphone: press and hold to talk; Space or Enter held on it does the same. */
export function Mic() {
  const state = useMicState();
  useMain((s) => s.settings?.tone?.hearing?.hold_key);
  const key = keyLabel(holdKey());
  const can = canHear();
  const title = can.ok ? t("voice.mic.title", { key }) : can.why;
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button > 0) return; // the main button (or a touch, or a pen) only
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    void beginHold("button");
  };
  const up = () => {
    if (useHear.getState().via === "button") void finishHold();
  };
  const keyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      void beginHold("button");
    }
  };
  const keyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      up();
    }
  };
  return (
    <button
      type="button"
      className="lm-mic"
      data-state={state}
      aria-label={t("voice.mic.label")}
      aria-description={title}
      aria-pressed={state === "listening" || state === "opening"}
      title={title}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => cancelHold()}
      onKeyDown={keyDown}
      onKeyUp={keyUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {micIcon}
      <Level />
    </button>
  );
}

/** The ring around the microphone, as loud as the person is (no motion of its own). */
function Level() {
  const level = useHear((s) => (s.phase === "listening" ? s.level : 0));
  return <i className="lm-mic__level" aria-hidden="true" style={{ ["--lm-v-level" as string]: level.toFixed(2) }} />;
}

const BARS = 12;

/** The strip above the question box while a hold is open, being written down, or refused. */
export function HearStrip() {
  const phase = useHear((s) => s.phase);
  const level = useHear((s) => s.level);
  const seconds = useHear((s) => s.seconds);
  const reason = useHear((s) => s.reason);
  const offer = useHear((s) => s.offer);
  const chatgpt = useVoiceStatus((s) => s.status?.hear.engine === "chatgpt");
  // While its download runs, the strip says how far it is rather than why it was needed.
  const progress = useVoiceStatus((s) => (offer === "install" && s.status?.hear.state === "installing" ? (s.status.hear.progress ?? 0) : null));
  if (phase === "idle") return null;
  const lit = Math.round(level * BARS);
  return (
    <div className="lm-hear" data-phase={phase} role={phase === "refused" ? "alert" : "status"}>
      {phase === "listening" ? (
        <span className="lm-hear__meter" role="meter" aria-label={t("voice.hear.meter")} aria-valuemin={0} aria-valuemax={1} aria-valuenow={Number(level.toFixed(2))}>
          {Array.from({ length: BARS }, (_, i) => (
            <i key={i} data-on={i < lit ? "" : undefined} />
          ))}
        </span>
      ) : phase === "refused" ? null : (
        <span className="lm-hear__wait" aria-hidden="true" />
      )}
      <span className="lm-hear__text">
        {phase === "opening" ? (chatgpt ? t("voice.chatgpt.connecting") : t("voice.hear.opening")) : null}
        {phase === "listening" ? (
          <>
            <b>{t("voice.hear.listening")}</b>
            <span className="lm-hear__s">{t("voice.hear.seconds", { n: Math.floor(seconds) })}</span>
            <span className="lm-hear__hint">{t("voice.hear.letGo")}</span>
          </>
        ) : null}
        {phase === "hearing" ? t("voice.hear.writing") : null}
        {phase === "refused" ? (progress === null ? reason : t("voice.hear.installing", { n: progress })) : null}
      </span>
      {phase === "refused" ? <Offer offer={offer} /> : null}
      {phase === "refused" ? (
        <button type="button" className="lm-hear__x" aria-label={t("voice.hear.dismiss")} title={t("voice.hear.dismiss")} onClick={() => cancelHold()}>
          <i aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/** What a refusal offers: the side's download at the size shown, the setup's tone step, or conversation. */
function Offer({ offer }: { offer: HearOffer }) {
  const status = useVoiceStatus((s) => s.status);
  const navigate = useMain((s) => s.navigate);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const size = status?.hear.size_mb;
  const installing = status?.hear.state === "installing";
  useEffect(() => {
    if (!installing) return;
    const id = setInterval(() => void loadVoice(), 1500);
    return () => clearInterval(id);
  }, [installing]);
  // A download that finished, or a side made ready elsewhere: the strip has nothing more to say.
  useEffect(() => {
    if (offer === "install" && status?.hear.state === "ready") cancelHold();
  }, [offer, status?.hear.state]);
  const act = async (go: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    try {
      await go();
    } catch (e) {
      setProblem(reasonOf(e, t("voice.hear.failed")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {problem ? <span className="lm-hear__problem">{problem}</span> : null}
      {offer === "install" && installing ? (
        <button type="button" className="lm-hear__act" disabled={busy} onClick={() => void act(() => removeSide("hear"))}>
          {t("voice.hear.cancelDownload")}
        </button>
      ) : offer === "install" && size ? (
        <button type="button" className="lm-hear__act" data-primary="" disabled={busy} onClick={() => void act(() => installSide("hear", size))}>
          {t("voice.hear.download", { n: size })}
        </button>
      ) : null}
      {offer === "setup" ? (
        <button
          type="button"
          className="lm-hear__act"
          onClick={() => {
            cancelHold();
            navigate({ view: "setup", step: "tone" });
          }}
        >
          {t("voice.hear.choose")}
        </button>
      ) : null}
      {offer === "conversation" ? (
        <button
          type="button"
          className="lm-hear__act"
          data-primary=""
          title={t("voice.talk.cost")}
          onClick={() => {
            setConversation(true);
            cancelHold();
          }}
        >
          {t("voice.talk.turnOn")}
        </button>
      ) : null}
    </>
  );
}

/** The switch for conversation on the ChatGPT plan, with what it costs; shown only when a side is ChatGPT. */
export function ConversationSwitch() {
  const status = useVoiceStatus((s) => s.status);
  const on = useConversation((s) => s.on);
  const [asking, setAsking] = useState(false);
  if (!chatgptChosen(status)) return null;
  if (asking && !on)
    return (
      <div className="lm-talk" data-asking="" role="group" aria-label={t("voice.talk.label")}>
        <span className="lm-talk__cost">{t("voice.talk.cost")}</span>
        <button
          type="button"
          className="lm-hear__act"
          data-primary=""
          onClick={() => {
            setAsking(false);
            setConversation(true);
          }}
        >
          {t("voice.talk.turnOn")}
        </button>
        <button type="button" className="lm-hear__act" onClick={() => setAsking(false)}>
          {t("voice.talk.notNow")}
        </button>
      </div>
    );
  return (
    <div className="lm-talk" role="group" aria-label={t("voice.talk.label")}>
      <button
        type="button"
        className="lm-talk__chip"
        aria-pressed={on}
        title={`${on ? t("voice.talk.turnOff") : t("voice.talk.turnOn")}. ${t("voice.talk.cost")}`}
        onClick={() => (on ? setConversation(false) : setAsking(true))}
      >
        <i aria-hidden="true" />
        <span>{t("voice.talk.label")}</span>
        <b>{on ? t("voice.talk.on") : t("voice.talk.off")}</b>
      </button>
    </div>
  );
}

/**
 * Stop and Read again on her reply, and a mark when part of it is on screen only. When she said her spoken
 * line, the mark says so instead and holds the line whole (voicelines): no words of the text are marked as
 * read, because the spoken line is not a part of the text but her own shorter words, and the text stays
 * whole and still while she speaks. The line is there to check what was heard against what is written.
 * `of`: a text a stage has read, by its number; `again` reads that one.
 */
export function ReadControls({ of, again = replay }: { of?: number; again?: () => void }) {
  const seq = useWords((s) => of ?? s.seq);
  const speaking = useWords((s) => of === undefined && s.speaking);
  const reading = useReading();
  useVoiceStatus((s) => s.status);
  useConversation((s) => s.on);
  const mine = reading.seq === seq && reading.phase !== "idle";
  const live = mine && (reading.phase === "making" || reading.phase === "reading");
  const skipped = mine ? reading.lines.filter((l) => l.state === "skipped" || l.state === "inexact") : [];
  const said = reading.lines.map((l) => l.text).join(" ");
  return (
    <>
      {live ? (
        <span className="lm-read" data-phase={reading.phase} title={reading.phase === "making" ? t("voice.read.making") : t("voice.read.reading")}>
          <i className="lm-read__wave" aria-hidden="true">
            <i />
            <i />
            <i />
          </i>
          {/* Said to a screen reader; the wave says it on screen, where the bubble's header has no room. */}
          <span className="lm-read__label" role="status">
            {reading.phase === "making" ? t("voice.read.making") : t("voice.read.reading")}
          </span>
          <button type="button" className="lm-read__btn" onClick={() => stopReading()} aria-label={t("voice.read.stop")} title={t("voice.read.stop")}>
            <i className="lm-read__stop" aria-hidden="true" />
          </button>
        </span>
      ) : !speaking && canRead() ? (
        <button type="button" className="lm-read__btn" onClick={again} aria-label={t("voice.read.replay")} title={t("voice.read.replay")}>
          <i className="lm-read__again" aria-hidden="true" />
        </button>
      ) : null}
      {mine && reading.heard === "spoken" ? (
        <span className="lm-read__held" data-spoken="" title={t("voice.read.spoken.title", { line: said })} aria-label={t("voice.read.spoken.title", { line: said })}>
          {t("voice.read.spoken")}
        </span>
      ) : mine && reading.heldBack ? (
        <span className="lm-read__held" title={t("voice.read.heldBack.title")}>
          {t("voice.read.heldBack")}
        </span>
      ) : null}
      {mine && (reading.phase === "refused" || skipped.length) ? (
        <span className="lm-read__held" data-bad="" title={reading.reason || skipped.map((l) => l.why).join("\n")}>
          {t("voice.read.notRead")}
        </span>
      ) : null}
    </>
  );
}
