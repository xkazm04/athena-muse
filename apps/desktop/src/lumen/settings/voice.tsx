// Settings · Voice (ADR 0069): what hears the person and what reads her words out, chosen apart, both off
// until chosen. On this computer each side is a download the person asks for, its size stated first; the
// ChatGPT plan sends the sound to OpenAI and is refused under local-only. The voice, the pace, how much she
// says aloud and the hold-to-talk key are kept here; the dock's hold-to-talk and the read-out are the voice
// track's. A side that cannot run says why in the daemon's words; nothing here moves a side by itself.

import { useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { TalkDelivery, TalkDetail, TalkMode, VoiceDirection, VoiceEngine, VoiceSide, VoiceStatus } from "../../lib/contract";
import { useMain } from "../../main/store";
import { getLocale, t, wordsDir, type MessageKey } from "../locale/t";
import { Glyph } from "../setup/marks";
import { Field, Glance, Meter, Options, Refused, Section } from "./parts";
import { chooseVoice, installSide, loadVoice, removeSide, useVoiceStatus, type VoiceKnown } from "../voice/status";
import { sampleLine } from "../voice/lines";
import { panelState, reasonOf, useWrites, type Read } from "./reads";
import type { ItemDef } from "./types";

/** The window's one voice read (lumen/voice/status.ts), as an item's read: never answered, refused, or kept. */
function asRead(k: VoiceKnown): Read<VoiceStatus> {
  return { state: !k.loaded ? "loading" : k.why ? "error" : "ready", value: k.status, problem: k.why };
}

const ENGINE: Record<VoiceDirection, Record<VoiceEngine, [MessageKey, MessageKey]>> = {
  speak: {
    off: ["settings.voice.speak.off", "settings.voice.speak.off.hint"],
    on_device: ["settings.voice.speak.device", "settings.voice.speak.device.hint"],
    chatgpt: ["settings.voice.speak.chatgpt", "settings.voice.speak.chatgpt.hint"],
  },
  hear: {
    off: ["settings.voice.hear.off", "settings.voice.hear.off.hint"],
    on_device: ["settings.voice.hear.device", "settings.voice.hear.device.hint"],
    chatgpt: ["settings.voice.hear.chatgpt", "settings.voice.hear.chatgpt.hint"],
  },
};
const ENGINES: readonly VoiceEngine[] = ["off", "on_device", "chatgpt"];
const STATE: Record<VoiceSide["state"], [MessageKey, "good" | "warn" | "bad" | undefined]> = {
  off: ["settings.voice.state.off", undefined],
  absent: ["settings.voice.state.absent", "warn"],
  installing: ["settings.voice.state.installing", undefined],
  ready: ["settings.voice.state.ready", "good"],
  broken: ["settings.voice.state.broken", "bad"],
  refused: ["settings.voice.state.refused", "bad"],
};
const DETAIL: Record<TalkDetail, MessageKey> = { gist: "setup.tone.detail.gist", short: "setup.tone.detail.short", full: "setup.tone.detail.full" };
const DELIVERY: Record<TalkDelivery, MessageKey> = { plain: "setup.tone.delivery.plain", friendly: "setup.tone.delivery.friendly", warm: "setup.tone.delivery.warm" };
const MODES: Record<Exclude<TalkMode, "text">, [MessageKey, MessageKey]> = {
  summaries: ["settings.voice.mode.summaries", "settings.voice.mode.summaries.hint"],
  talk: ["settings.voice.mode.talk", "settings.voice.mode.talk.hint"],
};
const RATE_MIN = 80;
const RATE_MAX = 120;

/** A side in words: what it is, and where it stands. */
export function sideLine(side: VoiceDirection, s: VoiceSide): string {
  const what = t(ENGINE[side][s.engine][0]);
  if (s.engine === "off") return what;
  return `${what} · ${t(STATE[s.state][0])}`;
}

export function useVoiceItem(): ItemDef {
  const known = useVoiceStatus();
  const r = asRead(known);
  useEffect(() => {
    if (!known.loaded) void loadVoice();
  }, [known.loaded]);
  const v = r.value;
  const broken = v && [v.hear, v.speak].some((s) => s.engine !== "off" && (s.state === "broken" || s.state === "refused" || s.state === "absent"));
  const on = v && [v.hear, v.speak].some((s) => s.engine !== "off");
  return {
    id: "voice",
    title: t("settings.voice.title"),
    sub: t("settings.voice.sub"),
    question: t("settings.voice.question"),
    span: 3,
    state: panelState(r),
    problem: r.problem,
    retry: () => void loadVoice(),
    standing: !v ? undefined : broken ? "missing" : on ? "done" : "todo",
    word: v && !on ? t("settings.voice.allOff") : undefined,
    glance: v ? (
      <Glance
        figure={
          <>
            <span className="lm-st-marks" aria-hidden="true">
              <span className="lm-st-mark" data-on={v.speak.engine !== "off" && v.speak.state === "ready" ? "" : undefined}>
                {Glyph.wave}
              </span>
              <span className="lm-st-mark" data-on={v.hear.engine !== "off" && v.hear.state === "ready" ? "" : undefined}>
                {Glyph.mic}
              </span>
            </span>
            <small>{t("settings.voice.glance", { speak: sideLine("speak", v.speak), hear: sideLine("hear", v.hear) })}</small>
          </>
        }
      />
    ) : null,
    detail: () => <VoiceDetail />,
    about: () => <VoiceAbout />,
  };
}

function VoiceDetail() {
  const v = useVoiceStatus((k) => k.status);
  const installing = !!v && (v.hear.state === "installing" || v.speak.state === "installing");
  // A download moves on its own; its progress also arrives as `voice` events, and this keeps it honest.
  useEffect(() => {
    if (!installing) return;
    const id = setInterval(() => void loadVoice(), 2000);
    return () => clearInterval(id);
  }, [installing]);
  if (!v) return null;
  return (
    <>
      <VoiceSide side="speak" status={v} />
      <VoiceSide side="hear" status={v} />
    </>
  );
}

/** One side of the voice, with what belongs to it while it is on. */
export function VoiceSide({ side, status }: { side: VoiceDirection; status: VoiceStatus }) {
  const more = status[side].engine === "off" ? null : side === "speak" ? <Speaking status={status} /> : <Hearing />;
  return (
    <>
      <SideSection side={side} status={status} />
      {more}
    </>
  );
}

function SideSection({ side, status }: { side: VoiceDirection; status: VoiceStatus }) {
  const s = status[side];
  const view = useMain((m) => m.settings);
  const putSettings = useMain((m) => m.putSettings);
  const writes = useWrites();
  const choose = (engine: VoiceEngine) =>
    void writes.run(`engine.${side}`, async () => {
      await chooseVoice({ [side]: engine });
      // Speaking off is the tone's "text only"; speaking on from text only reads summaries (ADR 0090, 3).
      const mode = view?.tone?.talking.mode;
      if (side === "speak" && engine === "off" && mode && mode !== "text") putSettings(await api.setTone({ talking: { mode: "text" } }));
      if (side === "speak" && engine !== "off" && mode === "text") putSettings(await api.setTone({ talking: { mode: "summaries" } }));
    });
  const act = (key: string, go: () => Promise<void>) => void writes.run(key, go);
  const [stateWord, tone] = STATE[s.state];
  return (
    <Section title={t(side === "speak" ? "settings.voice.speak" : "settings.voice.hear")} hint={t(side === "speak" ? "settings.voice.speak.hint" : "settings.voice.hear.hint")}>
      <Options
        label={t(side === "speak" ? "settings.voice.speak" : "settings.voice.hear")}
        value={s.engine}
        cols={3}
        busy={writes.busy === `engine.${side}`}
        options={ENGINES.map((e) => ({
          value: e,
          label: t(ENGINE[side][e][0]),
          hint: t(ENGINE[side][e][1]),
          blocked: e === "chatgpt" && view?.local_only ? t("settings.voice.localOnly") : undefined,
        }))}
        onChoose={choose}
      />
      <Refused reason={writes.refused[`engine.${side}`]} what={t(side === "speak" ? "settings.voice.speak" : "settings.voice.hear")} />
      {s.engine !== "off" ? (
        <div className="lm-st-item">
          <span className="lm-st-mark">{side === "speak" ? Glyph.wave : Glyph.mic}</span>
          <span className="lm-st-item__words">
            <b>
              {t(ENGINE[side][s.engine][0])}
              <span className="lm-st-state" data-s={tone}>
                {t(stateWord)}
              </span>
            </b>
            {s.state === "absent" && s.size_mb ? <small>{t("settings.voice.absentSize", { n: s.size_mb })}</small> : null}
            {s.state === "installing" ? <small>{t("settings.voice.installing", { n: s.progress ?? 0 })}</small> : null}
            {s.reason && s.state !== "ready" ? <small dir={wordsDir(s.reason)}>{s.reason}</small> : null}
          </span>
          <span className="lm-st-item__acts">
            {s.engine === "on_device" && s.state === "absent" && s.size_mb ? (
              <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={writes.busy === `install.${side}`} onClick={() => act(`install.${side}`, () => installSide(side, s.size_mb!))}>
                {t("settings.voice.download", { n: s.size_mb })}
              </button>
            ) : null}
            {s.engine === "on_device" && s.state === "installing" ? (
              <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === `remove.${side}`} onClick={() => act(`remove.${side}`, () => removeSide(side))}>
                {t("settings.voice.cancel")}
              </button>
            ) : null}
            {s.engine === "on_device" && (s.state === "ready" || s.state === "broken") ? (
              <button type="button" className="lm-btn lm-st-mini" data-danger="" disabled={writes.busy === `remove.${side}`} onClick={() => act(`remove.${side}`, () => removeSide(side))}>
                {s.size_mb ? t("settings.voice.removeSize", { n: s.size_mb }) : t("settings.voice.remove")}
              </button>
            ) : null}
          </span>
          {s.state === "installing" ? (
            <div className="lm-st-item__more">
              <Meter value={(s.progress ?? 0) / 100} label={t("settings.voice.installing", { n: s.progress ?? 0 })} />
            </div>
          ) : null}
          {writes.refused[`install.${side}`] || writes.refused[`remove.${side}`] ? (
            <div className="lm-st-item__more">
              <Refused reason={writes.refused[`install.${side}`] ?? writes.refused[`remove.${side}`]} />
            </div>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}

/** One sample in the chosen voice, on this computer; nothing plays while speaking cannot. */
function Sample({ ready }: { ready: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const play = async () => {
    setProblem("");
    setPlaying(true);
    try {
      // the voices on this computer speak English only (ADR 0089): the sample is said in English, as the setup's
      // are, and in the tone's delivery, as her voice lines are (voicelines)
      const blob = await api.say(sampleLine(useMain.getState().settings?.tone?.talking?.delivery));
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      audio.current = a;
      a.onended = () => {
        URL.revokeObjectURL(url);
        setPlaying(false);
      };
      await a.play();
    } catch (e) {
      setProblem(reasonOf(e));
      setPlaying(false);
    }
  };
  return (
    <>
      <button type="button" className="lm-btn lm-st-mini" disabled={!ready || playing} title={ready ? undefined : t("settings.voice.sampleClosed")} onClick={() => void play()}>
        {Glyph.play}
        {playing ? t("settings.voice.playing") : t("settings.voice.sample")}
      </button>
      {getLocale() === "ar" ? <p className="lm-st-hint">{t("locale.voice.english")}</p> : null}
      <Refused reason={problem} />
    </>
  );
}

function Speaking({ status }: { status: VoiceStatus }) {
  const view = useMain((m) => m.settings);
  const putSettings = useMain((m) => m.putSettings);
  const writes = useWrites();
  const [rate, setRate] = useState(status.rate);
  useEffect(() => setRate(status.rate), [status.rate]);
  if (!view) return null;
  const talking = view.tone.talking;
  const voice = (body: Parameters<typeof api.setVoice>[0], key: string) => void writes.run(key, () => chooseVoice(body));
  const tone = (body: NonNullable<Parameters<typeof api.setTone>[0]["talking"]>, key: string) =>
    void writes.run(key, async () => {
      putSettings(await api.setTone({ talking: body }));
    });
  const onDevice = status.speak.engine === "on_device";
  return (
    <Section title={t("settings.voice.speaking")} hint={t("settings.voice.speaking.hint")}>
      <Options
        label={t("settings.voice.mode")}
        value={talking.mode === "text" ? undefined : talking.mode}
        cols={2}
        busy={writes.busy === "mode"}
        options={(Object.keys(MODES) as Exclude<TalkMode, "text">[]).map((m) => ({ value: m, label: t(MODES[m][0]), hint: t(MODES[m][1]) }))}
        onChoose={(m) => tone({ mode: m }, "mode")}
      />
      <Refused reason={writes.refused.mode} what={t("settings.voice.mode")} />
      {status.voices.length ? (
        <Field label={t("settings.voice.voice")}>
          {(p) => (
            <select {...p} className="lm-st-select" value={status.voice} disabled={writes.busy === "voice"} onChange={(e) => voice({ voice: e.target.value }, "voice")}>
              {status.voices.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <p className="lm-st-hint">{t("settings.voice.noVoices")}</p>
      )}
      <Refused reason={writes.refused.voice} what={t("settings.voice.voice")} />
      {onDevice ? (
        <Field label={t("settings.voice.rate", { n: rate })} hint={t("settings.voice.rate.hint")}>
          {(p) => (
            <input
              {...p}
              className="lm-st-range"
              type="range"
              min={RATE_MIN}
              max={RATE_MAX}
              step={5}
              value={rate}
              aria-valuetext={t("settings.voice.rate", { n: rate })}
              onChange={(e) => setRate(Number(e.target.value))}
              onPointerUp={() => rate !== status.rate && voice({ rate }, "rate")}
              onKeyUp={() => rate !== status.rate && voice({ rate }, "rate")}
            />
          )}
        </Field>
      ) : null}
      <Refused reason={writes.refused.rate} what={t("settings.voice.rateWhat")} />
      <Options
        label={t("settings.voice.detail")}
        value={talking.detail}
        cols={3}
        busy={writes.busy === "detail"}
        options={(Object.keys(DETAIL) as TalkDetail[]).map((d) => ({ value: d, label: t(DETAIL[d]) }))}
        onChoose={(d) => tone({ detail: d }, "detail")}
      />
      <Options
        label={t("settings.voice.delivery")}
        value={talking.delivery}
        cols={3}
        busy={writes.busy === "delivery"}
        options={(Object.keys(DELIVERY) as TalkDelivery[]).map((d) => ({ value: d, label: t(DELIVERY[d]) }))}
        onChoose={(d) => tone({ delivery: d }, "delivery")}
      />
      <Refused reason={writes.refused.detail ?? writes.refused.delivery} />
      {onDevice ? <Sample ready={status.speak.state === "ready"} /> : null}
    </Section>
  );
}

/** The key held to talk, as KeyboardEvent.code names it; pressed into the box to change it. */
function Hearing() {
  const view = useMain((m) => m.settings);
  const putSettings = useMain((m) => m.putSettings);
  const writes = useWrites();
  const [listening, setListening] = useState(false);
  if (!view) return null;
  const key = view.tone.hearing.hold_key;
  return (
    <Section title={t("settings.voice.hold")} hint={t("settings.voice.hold.hint")}>
      <div className="lm-st-acts">
        <button
          type="button"
          className="lm-btn lm-st-mini"
          aria-pressed={listening}
          onClick={() => setListening(!listening)}
          onKeyDown={(e) => {
            if (!listening || e.key === "Tab") return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape") {
              setListening(false);
              return;
            }
            const code = e.code;
            setListening(false);
            if (code && code !== key)
              void writes.run("hold", async () => {
                putSettings(await api.setTone({ hearing: { hold_key: code } }));
              });
          }}
        >
          {listening ? t("settings.voice.hold.press") : t("settings.voice.hold.now", { key })}
        </button>
      </div>
      <Refused reason={writes.refused.hold} what={t("settings.voice.hold")} />
    </Section>
  );
}

function VoiceAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.voice.about.lead")}</p>
      <p>{t("settings.voice.about.device")}</p>
      <p>{t("settings.voice.about.chatgpt")}</p>
      <p>{t("settings.voice.about.never")}</p>
    </>
  );
}
