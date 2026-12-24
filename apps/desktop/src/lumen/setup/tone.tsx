// Setup · Tone (optional): how Athena writes to the person and, only if they want, how she talks and how
// she hears them. Writing and talking are tuned apart: a reply read and a sentence heard are judged
// differently. Three rounds of "which reply sounds right?" move four writing dials, a sample reply shows
// the result, and the dials store with the manner they map to (ADR 0082, 0090). How much she says aloud,
// her delivery and the hold-to-talk key are tone settings; whether she speaks, in which voice and at what
// pace, and what hears the person, are the voice's (ADR 0069), stored once: storing the tone writes them
// there (the daemon's seam, ADR 0096). While the voice cannot be read, its reason is shown beside each of
// those choices, never a play button that does nothing.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { TalkDelivery, TalkDetail, TalkMode, HearMode, TalkingTone, Tone, WritingTone } from "../../lib/contract";
import { useMain } from "../../main/store";
import { comma } from "../locale/format";
import { getLocale, t, translate, type MessageKey, type Vars } from "../locale/t";
import { putView, reasonOf } from "./daemon";
import { Glyph } from "./marks";
import { OptButton } from "./kinds";
import { lm, sleep, speak, useRun, decideRest } from "./run";
import { line } from "../voice/lines";
import type { KindProps, LinkDef, PartDef, PhaseDef, StepDef } from "./types";
import { has, isPv, pulse, useWalk, val, type Json, type Walk } from "./walk";
import { holdKey, keyLabel } from "../voice/keys";
import { cancelVoice, installVoice, loadVoice, sampleVoice, sideWhy, useVoice, type VoiceDirection, type VoiceEngine } from "./voice";

// ---------- writing ----------

export type DialKey = keyof WritingTone;
export const DIALS: { k: DialKey; label: MessageKey; words: MessageKey[] }[] = [
  { k: "warmth", label: "setup.tone.d.warmth", words: ["setup.tone.d.warmth.0", "setup.tone.d.warmth.1", "setup.tone.d.warmth.2", "setup.tone.d.warmth.3", "setup.tone.d.warmth.4"] },
  { k: "brevity", label: "setup.tone.d.brevity", words: ["setup.tone.d.brevity.0", "setup.tone.d.brevity.1", "setup.tone.d.brevity.2", "setup.tone.d.brevity.3", "setup.tone.d.brevity.4"] },
  { k: "challenge", label: "setup.tone.d.challenge", words: ["setup.tone.d.challenge.0", "setup.tone.d.challenge.1", "setup.tone.d.challenge.2", "setup.tone.d.challenge.3", "setup.tone.d.challenge.4"] },
  { k: "initiative", label: "setup.tone.d.initiative", words: ["setup.tone.d.initiative.0", "setup.tone.d.initiative.1", "setup.tone.d.initiative.2", "setup.tone.d.initiative.3", "setup.tone.d.initiative.4"] },
];
export const CALM: WritingTone = { warmth: 2, brevity: 3, challenge: 2, initiative: 1 };
export const PRESETS: { id: string; name: MessageKey; d: WritingTone }[] = [
  { id: "calm", name: "setup.tone.p.calm", d: CALM },
  { id: "straight", name: "setup.tone.p.straight", d: { warmth: 1, brevity: 4, challenge: 4, initiative: 2 } },
  { id: "coach", name: "setup.tone.p.coach", d: { warmth: 4, brevity: 1, challenge: 2, initiative: 2 } },
];

type Nudge = Partial<WritingTone>;
const ROUNDS: { you: MessageKey; a: [MessageKey, Nudge, MessageKey]; b: [MessageKey, Nudge, MessageKey] }[] = [
  { you: "setup.tone.r1.you", a: ["setup.tone.r1.a", { challenge: -1, brevity: 1 }, "setup.tone.r1.a.l"], b: ["setup.tone.r1.b", { challenge: 2 }, "setup.tone.r1.b.l"] },
  { you: "setup.tone.r2.you", a: ["setup.tone.r2.a", { warmth: 2, brevity: -1 }, "setup.tone.r2.a.l"], b: ["setup.tone.r2.b", { warmth: -1, brevity: 1 }, "setup.tone.r2.b.l"] },
  { you: "setup.tone.r3.you", a: ["setup.tone.r3.a", { initiative: -1 }, "setup.tone.r3.a.l"], b: ["setup.tone.r3.b", { initiative: 2 }, "setup.tone.r3.b.l"] },
];

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const X = () => useWalk.getState().walk.x;
const T = () => useWalk.getState().walk.a.tone;

function isWriting(v: unknown): v is WritingTone {
  return !!v && typeof v === "object" && DIALS.every(({ k }) => typeof (v as Record<string, unknown>)[k] === "number");
}

/** The tone's own picks, not yet stored, count only while the tone is being asked. */
const picking = () => useRun.getState().phase === "tone";

/** The dials as they stand: the picks being made, else what the daemon stores, else a calm colleague. */
export function dials(): WritingTone {
  const x = X()["tone.dials"];
  if (picking() && isWriting(x)) return x;
  const stored = useMain.getState().settings?.tone?.writing;
  return isWriting(stored) ? stored : CALM;
}
function setDials(d: WritingTone): void {
  useWalk.getState().set((w) => {
    w.x["tone.dials"] = { ...d };
  });
}
const nudge = (d: WritingTone, by: Nudge): WritingTone =>
  Object.fromEntries(DIALS.map(({ k }) => [k, clamp(d[k] + (by[k] ?? 0), 0, 4)])) as unknown as WritingTone;

export const presetOf = (d: WritingTone) => PRESETS.find((p) => DIALS.every(({ k }) => p.d[k] === d[k]));
export const toneName = (d: WritingTone) => {
  const p = presetOf(d);
  return p ? t(p.name) : t("setup.tone.p.own");
};
const dialWord = (k: DialKey, n: number) => t(DIALS.find((d) => d.k === k)!.words[n]!);
export const toneWords = (d: WritingTone) => [dialWord("brevity", d.brevity), dialWord("challenge", d.challenge), dialWord("initiative", d.initiative)].map((w) => w.toLowerCase()).join(comma());

/** A reply to one moment in the style the dials describe (the prototype's generator). */
export function reply(d: WritingTone): string {
  const warm = d.warmth ? t(`setup.tone.s.warm.${d.warmth}` as MessageKey) : "";
  const ch = d.challenge >= 2 ? t(`setup.tone.s.ch.${d.challenge}` as MessageKey) : "";
  const ini = t(`setup.tone.s.ini.${d.initiative}` as MessageKey);
  const extra = d.brevity <= 1 ? t("setup.tone.s.extra") : "";
  const max = [5, 5, 3, 2, 2][d.brevity]!;
  const pool = (
    [
      [ini, 9],
      [warm, d.warmth + 0.5],
      [ch, d.challenge],
      [extra, 1],
    ] as [string, number][]
  )
    .filter(([x]) => x)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([x]) => x);
  return [warm, ch, ini, extra].filter((x) => x && pool.includes(x)).join(" ");
}

// ---------- talking and hearing ----------

const TALK_MODES: TalkMode[] = ["text", "summaries", "talk"];
/** The four voices the prototype offers, by the ids voice on this computer gives them. */
const VOICES = [
  { v: "af_heart", label: "setup.tone.v.heart", sub: "setup.tone.v.heart.sub" },
  { v: "af_bella", label: "setup.tone.v.bella", sub: "setup.tone.v.bella.sub" },
  { v: "bf_emma", label: "setup.tone.v.emma", sub: "setup.tone.v.emma.sub" },
  { v: "bm_george", label: "setup.tone.v.george", sub: "setup.tone.v.george.sub" },
] as const satisfies readonly { v: string; label: MessageKey; sub: MessageKey }[];
const VOICE_REC = "af_heart";
const PACE: [MessageKey, number][] = [
  ["setup.tone.pace.0", 0.8],
  ["setup.tone.pace.1", 0.9],
  ["setup.tone.pace.2", 1],
  ["setup.tone.pace.3", 1.1],
  ["setup.tone.pace.4", 1.2],
];
const DETAIL: [TalkDetail, MessageKey][] = [
  ["gist", "setup.tone.detail.gist"],
  ["short", "setup.tone.detail.short"],
  ["full", "setup.tone.detail.full"],
];
const DELIVERY: [TalkDelivery, MessageKey][] = [
  ["plain", "setup.tone.delivery.plain"],
  ["friendly", "setup.tone.delivery.friendly"],
  ["warm", "setup.tone.delivery.warm"],
];
/**
 * What hears the person: the voice engine it sets and the tone row that keeps it (the tone's `system` is the
 * cloud lane, which voice calls `chatgpt`; ADR 0090, 3). Your computer's own speech service has no engine.
 */
type HearChoice = "whisper" | "chatgpt" | "os" | "type";
const HEAR: { v: HearChoice; engine: VoiceEngine | null; mode: HearMode | null; label: MessageKey; short: MessageKey; sub: MessageKey; mark: "chip" | "cloud" | "tone" }[] = [
  { v: "whisper", engine: "on_device", mode: "whisper", label: "setup.tone.hear.whisper", short: "setup.tone.hear.whisper.short", sub: "setup.tone.hear.whisper.sub", mark: "chip" },
  { v: "chatgpt", engine: "chatgpt", mode: "system", label: "setup.tone.hear.chatgpt", short: "setup.tone.hear.chatgpt.short", sub: "setup.tone.hear.chatgpt.sub", mark: "cloud" },
  { v: "os", engine: null, mode: null, label: "setup.tone.hear.system", short: "setup.tone.hear.system.short", sub: "setup.tone.hear.system.sub", mark: "cloud" },
  { v: "type", engine: "off", mode: "type", label: "setup.tone.hear.type", short: "setup.tone.hear.type.short", sub: "setup.tone.hear.type.sub", mark: "tone" },
];
/** Why a hearing choice cannot be picked, or undefined: only the one with no engine. */
const hearClosed = (h: (typeof HEAR)[number]): string | undefined => (h.engine ? undefined : t("setup.tone.hear.system.planned"));
const LISTEN: { moment: MessageKey; a: [MessageKey, Partial<Talk>, MessageKey]; b: [MessageKey, Partial<Talk>, MessageKey] }[] = [
  { moment: "setup.tone.l1.moment", a: ["setup.tone.l1.a", { pace: 1, detail: -1, warmth: -1 }, "setup.tone.l1.a.l"], b: ["setup.tone.l1.b", { pace: -1, detail: 1, warmth: 1 }, "setup.tone.l1.b.l"] },
  { moment: "setup.tone.l2.moment", a: ["setup.tone.l2.a", { detail: -1 }, "setup.tone.l2.a.l"], b: ["setup.tone.l2.b", { detail: 1 }, "setup.tone.l2.b.l"] },
];

/** How she talks, as indexes: pace 0..4, detail 0..2, warmth (delivery) 0..2. */
export interface Talk {
  pace: number;
  detail: number;
  warmth: number;
}
const TALK0: Talk = { pace: 2, detail: 1, warmth: 1 };
function isTalk(v: unknown): v is Talk {
  return !!v && typeof v === "object" && ["pace", "detail", "warmth"].every((k) => typeof (v as Record<string, unknown>)[k] === "number");
}
/** The nearest of the five paces: the voice's own rate may stand between two of them. */
const paceOf = (speed: number) => PACE.reduce((best, [, s], i) => (Math.abs(s - speed) < Math.abs(PACE[best]![1] - speed) ? i : best), 0);
const talkOf = (stored: TalkingTone): Talk => ({
  pace: paceOf(stored.speed),
  detail: Math.max(0, DETAIL.findIndex(([d]) => d === stored.detail)),
  warmth: Math.max(0, DELIVERY.findIndex(([d]) => d === stored.delivery)),
});
export function talkDials(): Talk {
  const x = X()["tone.talk"];
  if (picking() && isTalk(x)) return x;
  const stored = useMain.getState().settings?.tone?.talking;
  return stored ? talkOf(stored) : TALK0;
}
function setTalk(d: Talk): void {
  useWalk.getState().set((w) => {
    w.x["tone.talk"] = { ...d };
  });
}
const talkMode = (v: unknown): TalkMode => (TALK_MODES.includes(v as TalkMode) ? (v as TalkMode) : "text");
const voiceLabel = (v: unknown) => {
  const o = VOICES.find((x) => x.v === v || x.v.endsWith(`_${String(v)}`));
  if (o) return t(o.label);
  return useVoice.getState().status?.voices.find((n) => n.id === v)?.label ?? "";
};
/** The voices to offer: voice's own list where it gives one (the four first), else the four. */
function voiceOptions(): { v: string; label: string; sub: string }[] {
  const listed = useVoice.getState().status?.voices ?? [];
  const four = VOICES.map((o) => ({ v: o.v as string, label: t(o.label), sub: t(o.sub) }));
  if (!listed.length) return four;
  const known = four.filter((o) => listed.some((n) => n.id === o.v));
  const rest = listed.filter((n) => !VOICES.some((o) => o.v === n.id)).map((n) => ({ v: n.id, label: n.label, sub: "" }));
  return [...known, ...rest].slice(0, 6);
}


/** The talking part of the tone as it will be stored. */
export function talkingBody(): TalkingTone {
  const d = talkDials();
  const voice = T().voice;
  const stored = useMain.getState().settings?.tone?.talking;
  return {
    mode: talkMode(T().talk),
    ...(typeof voice === "string" ? { voice } : {}),
    // a pace left where it was keeps the voice's own rate
    speed: stored && paceOf(stored.speed) === d.pace ? stored.speed : PACE[d.pace]![1],
    detail: DETAIL[d.detail]![0],
    delivery: DELIVERY[d.warmth]![0],
  };
}

/** Stores the tone; talking and hearing land in the voice (the daemon's seam), so the voice is read again. */
async function storeTone(body: Parameters<typeof api.setTone>[0]): Promise<void> {
  const now = useMain.getState().settings?.tone as Record<string, object> | undefined;
  const same = Object.entries(body).every(([part, values]) =>
    Object.entries(values as object).every(([k, v]) => (now?.[part] as Record<string, unknown> | undefined)?.[k] === v),
  );
  if (same) return; // confirming what is in force writes nothing
  putView(await api.setTone(body));
  if (body.talking || body.hearing) void loadVoice();
}

/** How she talks and hears, from what the daemon stores. */
export function talkLine({ talking, hearing }: Tone): string {
  if (talking.mode === "text") return t("setup.tone.talk.text.short");
  const d = talkOf(talking);
  const parts = [t(talking.mode === "talk" ? "setup.tone.talk.talk.short" : "setup.tone.talk.summaries.short"), voiceLabel(talking.voice) || t("setup.tone.voice.none"), t(PACE[d.pace]![0]).toLowerCase()];
  const hear = HEAR.find((h) => h.mode === hearing.mode);
  if (talking.mode === "talk" && hear) parts.push(t("setup.tone.hears", { how: t(hear.short).toLowerCase() }));
  return parts.join(" · ");
}

/** Writes what is in force over the walk's answers, so a setup opened again starts from it. What was never
 *  asked is filled in only once the tone is done. */
export function toneFromDaemon(w: Walk): void {
  const tone = useMain.getState().settings?.tone;
  if (!tone?.writing || !tone.talking || !tone.hearing) return;
  const a = w.a.tone;
  const all = !!w.done.tone;
  const put = (id: string, v: Json | undefined) => {
    if (v === undefined) delete a[id];
    else if (all || a[id] !== undefined) a[id] = v;
  };
  const { mode, voice } = tone.talking;
  if (all) a.write ??= "default";
  // picks made before the stored ones are no longer picks
  if (all || a.style !== undefined) delete w.x["tone.dials"];
  if (all || a.speech !== undefined) delete w.x["tone.talk"];
  put("style", { ...tone.writing });
  put("talk", mode);
  // with speaking on and no voice named, the walk keeps the one picked
  if (mode === "text" || voice) put("voice", mode === "text" ? undefined : voice);
  put("speech", mode === "text" ? undefined : ({ ...talkOf(tone.talking) } as unknown as Json));
  put("hear", mode === "talk" ? HEAR.find((h) => h.mode === tone.hearing.mode)?.v : undefined);
}

/** A sample spoken by voice on this computer; nothing plays while it cannot. */
async function speakSample(text: string, voice: string | undefined, speed: number, onEnd: () => void): Promise<void> {
  try {
    const blob = await sampleVoice(text, voice, Math.round(speed * 100));
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.onended = () => {
      URL.revokeObjectURL(url);
      onEnd();
    };
    await audio.play();
  } catch {
    onEnd();
  }
}

/** One side of voice on this computer: ready, a download with its size stated first, or why not. */
export function VoiceSideRow({ side }: { side: VoiceDirection }) {
  const status = useVoice((v) => v.status);
  const why = useVoice((v) => v.why);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const s = status?.[side];
  const installing = s?.state === "installing";
  useEffect(() => {
    if (!installing) return;
    const id = setInterval(() => void loadVoice(), 1500);
    return () => clearInterval(id);
  }, [installing]);
  if (!s || s.engine !== "on_device") return why && side === "speak" ? <p className="lm-su-note">{t("setup.tone.voice.planned", { why })}</p> : null;
  const act = async (go: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    try {
      await go();
      await loadVoice();
    } catch (e) {
      setProblem(reasonOf(e, t("setup.problem.unknown")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="lm-su-vside" data-s={s.state}>
      <span className="lm-su-ot">
        <b>{t(side === "speak" ? "setup.voice.speak" : "setup.voice.hear")}</b>
        <small>{s.state === "ready" ? t("setup.voice.ready") : sideWhy(side)}</small>
        {problem ? (
          <small className="lm-su-why" role="alert">
            {problem}
          </small>
        ) : null}
      </span>
      {s.state === "absent" && s.size_mb ? (
        <button type="button" className="lm-su-mini" disabled={busy} onClick={() => void act(() => installVoice(side, s.size_mb!))}>
          {t("setup.voice.download", { n: s.size_mb })}
        </button>
      ) : installing ? (
        <button type="button" className="lm-su-mini" disabled={busy} onClick={() => void act(() => cancelVoice(side))}>
          {t("setup.voice.cancel")}
        </button>
      ) : null}
    </div>
  );
}

function Wave({ n = 22, seed = 3, on = false }: { n?: number; seed?: number; on?: boolean }) {
  return (
    <span className="lm-su-wave" data-on={on ? "" : undefined} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ ["--lm-su-h" as string]: (0.25 + Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.6 + seed * 2))).toFixed(2), ["--lm-su-d" as string]: `${(i % 7) * 0.07}s` }} />
      ))}
    </span>
  );
}

/**
 * What a sample says aloud: the English words, whatever the locale. The voices on this computer speak
 * English only (ADR 0089), so an Arabic page shows the Arabic and plays the English, and says so.
 */
const spoken = (key: MessageKey, vars?: Vars) => translate("en", key, vars);

/** Under Arabic, the note that the samples play in English. */
const englishNote = () => (getLocale() === "ar" ? ` ${t("locale.voice.english")}` : "");

function PlayButton({ text, voice, speed, why, label }: { text: string; voice?: string; speed: number; why: string; label: string }) {
  const [on, setOn] = useState(false);
  const closed = !!why;
  return (
    <>
      <button
        type="button"
        className="lm-su-play"
        aria-label={label}
        aria-disabled={closed || undefined}
        title={closed ? why : label}
        onClick={(e) => {
          e.stopPropagation();
          if (closed || on) return;
          setOn(true);
          void speakSample(text, voice, speed, () => setOn(false));
        }}
      >
        {Glyph.play}
      </button>
      <Wave on={on} seed={text.length % 9} n={18} />
    </>
  );
}

// ---------- kinds ----------

export function ToneAbKind({ s, pick }: KindProps) {
  const r0 = X()["tone.round"];
  const r = typeof r0 === "number" && r0 < ROUNDS.length ? r0 : 0;
  const [lock, setLock] = useState(false);
  const round = ROUNDS[r]!;
  const choose = async (side: "a" | "b" | "either") => {
    if (lock || useRun.getState().busy) return;
    setLock(true);
    const by = side === "either" ? {} : round[side][1];
    const d = nudge(dials(), by);
    setDials(d);
    const said = side === "either" ? t("setup.tone.either") : t(round[side][2]);
    pulse("writes");
    useWalk.setState({ landed: { slot: "writes", label: `${toneName(d)} · ${said.toLowerCase()}`, at: s.id } });
    await sleep(380);
    setLock(false);
    const picks = Array.isArray(X()["tone.picks"]) ? (X()["tone.picks"] as Json[]) : [];
    const next = [...picks, side];
    useWalk.getState().set((w) => {
      w.x["tone.picks"] = r === 0 ? [side] : next;
      w.x["tone.round"] = r + 1;
    });
    if (r + 1 >= ROUNDS.length) {
      useWalk.getState().set((w) => {
        w.x["tone.round"] = 0;
      });
      pick(r === 0 ? [side] : next);
    }
  };
  return (
    <div className="lm-su-ab">
      <div className="lm-su-round">
        {ROUNDS.map((_, i) => (
          <i key={i} data-s={i < r ? "done" : i === r ? "on" : undefined} />
        ))}
        <span>{t("setup.tone.round", { n: r + 1, of: ROUNDS.length })}</span>
      </div>
      <div className="lm-su-you">
        <small>{t("setup.tone.youSay")}</small>
        <q>{t(round.you)}</q>
      </div>
      {(["a", "b"] as const).map((side, i) => (
        <button key={side} type="button" className="lm-su-opt" data-reply="" data-opt="" onClick={() => void choose(side)}>
          <span className="lm-su-k" aria-hidden="true">
            {i + 1}
          </span>
          <span className="lm-su-ot">
            <b>{t(round[side][0])}</b>
          </span>
        </button>
      ))}
      <div className="lm-su-row">
        <button type="button" className="lm-su-mini" onClick={() => void choose("either")}>
          {t("setup.tone.either")}
        </button>
        <span className="lm-su-hint">{t("setup.tone.noRight")}</span>
      </div>
    </div>
  );
}

export function ToneStyleKind({ pick }: KindProps) {
  const d = dials();
  const open = X()["tone.open"] === true;
  const toggle = () =>
    useWalk.getState().set((w) => {
      w.x["tone.open"] = !open;
    });
  return (
    <div className="lm-su-style" data-open={open ? "" : undefined}>
      <div className="lm-su-name">
        <b>{toneName(d)}</b>
        <span>{toneWords(d)}</span>
      </div>
      <div className="lm-su-chat">
        <div className="lm-su-in">
          <small>{t("setup.tone.you")}</small>
          {t("setup.tone.situation")}
        </div>
        <div className="lm-su-out">
          <small>{t("brand.name")}</small>
          <p>{reply(d)}</p>
        </div>
      </div>
      {open ? (
        <div className="lm-su-dials">
          {DIALS.map(({ k, label, words }) => (
            <label key={k} className="lm-su-dial">
              <span>{t(label)}</span>
              <input
                type="range"
                min={0}
                max={4}
                step={1}
                value={d[k]}
                aria-valuetext={t(words[d[k]]!)}
                onChange={(e) => {
                  setDials({ ...dials(), [k]: Number(e.target.value) });
                }}
              />
              <em>{t(words[d[k]]!)}</em>
            </label>
          ))}
        </div>
      ) : null}
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" data-enter="" onClick={() => pick({ ...d })}>
          {t("setup.tone.right")}
        </button>
        <button type="button" className="lm-su-mini" onClick={toggle}>
          {open ? t("setup.tone.hideDials") : t("setup.tone.adjust")}
        </button>
      </div>
    </div>
  );
}

export function ToneVoiceKind({ cur, rec, pick, preview }: KindProps) {
  useVoice((v) => v.status);
  const why = useVoice((v) => v.why);
  const speed = PACE[talkDials().pace]![1];
  const opts = voiceOptions();
  const cantPlay = sideWhy("speak");
  return (
    <div className="lm-su-opts lm-su-voices" data-n={opts.length}>
      <VoiceSideRow side="speak" />
      {opts.map((o, i) => {
        return (
          <div
            key={o.v}
            role="button"
            tabIndex={0}
            className="lm-su-opt"
            data-opt=""
            data-on={cur === o.v ? "" : undefined}
            data-sug={rec === o.v ? "" : undefined}
            aria-pressed={cur === o.v}
            onClick={() => pick(o.v)}
            onKeyDown={(e) => {
              // a key on the play button inside is that button's own
              if (e.target === e.currentTarget && (e.key === " " || e.key === "Enter")) {
                e.preventDefault();
                pick(o.v);
              }
            }}
            onMouseEnter={() => preview(o.v)}
            onMouseLeave={() => preview(undefined)}
            onFocus={() => preview(o.v)}
            onBlur={() => preview(undefined)}
          >
            <span className="lm-su-k" aria-hidden="true">
              {i + 1}
            </span>
            <PlayButton text={spoken("setup.tone.voice.sample", { name: o.label })} voice={o.v} speed={speed} why={cantPlay} label={t("setup.tone.play", { name: o.label })} />
            <span className="lm-su-ot">
              <b>{o.label}</b>
              {o.sub ? <small>{o.sub}</small> : null}
            </span>
            {rec === o.v ? (
              <em className="lm-su-tag" data-sug="">
                {t("setup.tag.suggested")}
              </em>
            ) : null}
          </div>
        );
      })}
      {why ? null : <p className="lm-su-note">{t("setup.tone.voice.note") + englishNote()}</p>}
    </div>
  );
}

export function ToneListenKind({ s, pick }: KindProps) {
  useVoice((v) => v.status);
  const why = sideWhy("speak");
  const r0 = X()["tone.moment"];
  const r = typeof r0 === "number" ? r0 : 0;
  const d = talkDials();
  const voice = typeof T().voice === "string" ? (T().voice as string) : undefined;
  const name = voiceLabel(voice) || t("setup.tone.voice.none");
  const move = (n: number) =>
    useWalk.getState().set((w) => {
      w.x["tone.moment"] = n;
    });
  if (r >= LISTEN.length) {
    const line = spoken("setup.tone.listen.line");
    return (
      <div className="lm-su-listen">
        <div className="lm-su-name">
          <b>{`${name} · ${t(PACE[d.pace]![0]).toLowerCase()}`}</b>
          <span>{`${t(DETAIL[d.detail]![1])} · ${t(DELIVERY[d.warmth]![1]).toLowerCase()}`}</span>
        </div>
        <div className="lm-su-clip">
          <PlayButton text={line} voice={voice} speed={PACE[d.pace]![1]} why={why} label={t("setup.tone.play", { name })} />
        </div>
        <label className="lm-su-dial">
          <span>{t("setup.tone.speed")}</span>
          <input
            type="range"
            min={0}
            max={4}
            step={1}
            value={d.pace}
            aria-valuetext={t(PACE[d.pace]![0])}
            onChange={(e) => setTalk({ ...talkDials(), pace: Number(e.target.value) })}
          />
          <em>{`${t(PACE[d.pace]![0])} · ${PACE[d.pace]![1].toFixed(1)}×`}</em>
        </label>
        <div className="lm-su-row">
          <button type="button" className="lm-su-btn" data-primary="" data-enter="" onClick={() => pick({ ...talkDials() } as unknown as Json)}>
            {t("setup.tone.listen.right")}
          </button>
          <button
            type="button"
            className="lm-su-mini"
            onClick={() => {
              setTalk(TALK0);
              move(0);
            }}
          >
            {t("setup.tone.listen.again")}
          </button>
        </div>
      </div>
    );
  }
  const m = LISTEN[r]!;
  const choose = (side: "a" | "b") => {
    const by = m[side][1];
    const c = talkDials();
    setTalk({ pace: clamp(c.pace + (by.pace ?? 0), 0, 4), detail: clamp(c.detail + (by.detail ?? 0), 0, 2), warmth: clamp(c.warmth + (by.warmth ?? 0), 0, 2) });
    pulse("talks");
    useWalk.setState({ landed: { slot: "talks", label: t(m[side][2]), at: s.id } });
    move(r + 1);
  };
  return (
    <div className="lm-su-listen">
      <div className="lm-su-round">
        {LISTEN.map((_, i) => (
          <i key={i} data-s={i < r ? "done" : i === r ? "on" : undefined} />
        ))}
        <span>{t("setup.tone.moment", { n: r + 1, of: LISTEN.length })}</span>
      </div>
      <div className="lm-su-you">
        <small>{t("setup.tone.theMoment")}</small>
        <q>{t(m.moment)}</q>
      </div>
      {(["a", "b"] as const).map((side, i) => (
        <div
          key={side}
          role="button"
          tabIndex={0}
          className="lm-su-opt"
          data-clip=""
          data-opt=""
          onClick={() => choose(side)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === " " || e.key === "Enter")) {
              e.preventDefault();
              choose(side);
            }
          }}
        >
          <span className="lm-su-k" aria-hidden="true">
            {i + 1}
          </span>
          <PlayButton text={spoken(m[side][0])} voice={voice} speed={side === "a" ? 1.1 : 0.9} why={why} label={t("setup.tone.play", { name: t(m[side][2]) })} />
          <span className="lm-su-ot">
            <b>{t(m[side][2])}</b>
            <small>{t(m[side][0])}</small>
          </span>
        </div>
      ))}
      <p className="lm-su-note">{why ? t("setup.tone.voice.planned", { why }) : t("setup.tone.listen.note", { name }) + englishNote()}</p>
    </div>
  );
}

export function ToneHearKind({ cur, rec, pick, preview }: KindProps) {
  const why = useVoice((v) => v.why);
  return (
    <div className="lm-su-hear">
      <div className="lm-su-opts" data-n={HEAR.length}>
        {HEAR.map((o, i) => (
          <OptButton
            key={o.v}
            o={{ v: o.v, label: t(o.label), sub: t(o.sub), mark: o.mark, later: hearClosed(o) }}
            n={i}
            on={cur === o.v}
            rec={rec === o.v}
            onPick={() => pick(o.v)}
            preview={preview}
          />
        ))}
      </div>
      {why ? <p className="lm-su-note">{t("setup.tone.voice.kept", { why })}</p> : <VoiceSideRow side="hear" />}
      <div className="lm-su-key">
        <span>{t("setup.tone.hold")}</span>
        <kbd>{keyLabel(holdKey())}</kbd>
        <small>{t("setup.tone.holdChange")}</small>
      </div>
    </div>
  );
}

// ---------- the phase ----------

export function tonePhase(): PhaseDef {
  const d = dials();
  const steps: StepDef[] = [
    {
      id: "write",
      short: t("setup.tone.s.write"),
      kind: "tone-ab",
      q: t("setup.tone.write.q"),
      why: t("setup.tone.write.why"),
      noUnsure: true,
      decideLabel: t("setup.tone.keepDefaults"),
      decide: async () => {
        setDials(CALM);
        return "default";
      },
      label: (v) => (v === "default" ? t("setup.tone.p.calm") : toneName(dials())),
      said: (v) => (v === "default" ? line("setup.tone.write.said.default") : line("setup.tone.write.said", { name: toneName(dials()) })),
      more: () => (
        <>
          <p className="lm-su-lead">{t("setup.tone.write.more.lead")}</p>
          <ul>
            <li>{t("setup.tone.write.more.dials")}</li>
            <li>{t("setup.tone.write.more.either")}</li>
            <li>{t("setup.tone.write.more.next")}</li>
          </ul>
        </>
      ),
    },
    {
      id: "style",
      short: t("setup.tone.s.style"),
      kind: "tone-style",
      slot: "writes",
      q: presetOf(d) ? t("setup.tone.style.q", { name: toneName(d).toLowerCase() }) : t("setup.tone.style.q.own"),
      why: t("setup.tone.style.why"),
      noUnsure: true,
      rec: { ...d } as unknown as Json,
      decide: async () => ({ ...dials() }) as unknown as Json,
      assume: () => ({ ...dials() }) as unknown as Json,
      label: () => toneName(dials()),
      said: () => line("setup.tone.style.said"),
      commit: async (v) => {
        const w = isWriting(v) ? v : dials();
        setDials(w);
        await storeTone({ writing: { ...w } });
      },
      more: () => (
        <>
          <p className="lm-su-lead">{t("setup.tone.style.more.lead")}</p>
          <ul>
            {DIALS.map(({ k, label, words }) => (
              <li key={k}>
                <b>{t(label)}</b>
                {`: ${t(words[0]!)} … ${t(words[4]!)} (${t(words[dials()[k]]!)})`}
              </li>
            ))}
          </ul>
          <p className="lm-su-note">{t("setup.tone.style.more.manner")}</p>
        </>
      ),
    },
    {
      id: "talk",
      short: t("setup.tone.s.talk"),
      kind: "choice",
      slot: "talks",
      q: t("setup.tone.talk.q"),
      why: t("setup.tone.talk.why"),
      opts: [
        { v: "text", label: t("setup.tone.talk.text"), short: t("setup.tone.talk.text.short"), sub: t("setup.tone.talk.text.sub"), mark: "tone" },
        { v: "summaries", label: t("setup.tone.talk.summaries"), short: t("setup.tone.talk.summaries.short"), sub: t("setup.tone.talk.summaries.sub"), mark: "wave" },
        { v: "talk", label: t("setup.tone.talk.talk"), short: t("setup.tone.talk.talk.short"), sub: t("setup.tone.talk.talk.sub"), mark: "mic" },
      ],
      rec: "text",
      because: t("setup.tone.talk.because"),
      resets: ["voice", "speech", "hear"],
      said: (v) => (v === "text" ? line("setup.tone.talk.said.text") : line("setup.tone.talk.said.voice")),
      commit: async (v) => {
        await storeTone({ talking: { ...talkingBody(), mode: talkMode(v) } });
      },
      more: () => (
        <>
          <p className="lm-su-lead">{t("setup.tone.talk.more.lead")}</p>
          <ul>
            <li>{t("setup.tone.talk.more.text")}</li>
            <li>{t("setup.tone.talk.more.summaries")}</li>
            <li>{t("setup.tone.talk.more.talk")}</li>
          </ul>
          <p className="lm-su-note">{t("setup.tone.talk.more.local")}</p>
        </>
      ),
    },
    {
      id: "voice",
      short: t("setup.tone.s.voice"),
      kind: "tone-voice",
      slot: "talks",
      when: (a) => !!a.talk && a.talk !== "text",
      q: t("setup.tone.voice.q"),
      why: t("setup.tone.voice.why"),
      opts: voiceOptions().map((o) => ({ v: o.v, label: o.label })),
      rec: VOICE_REC,
      label: (v) => t("setup.tone.voice.label", { name: voiceLabel(v) }),
      said: (v) => line("setup.tone.voice.said", { name: voiceLabel(v) }),
      commit: async (v) => {
        if (typeof v !== "string") return;
        await storeTone({ talking: { ...talkingBody(), voice: v } });
      },
    },
    {
      id: "speech",
      short: t("setup.tone.s.speech"),
      kind: "tone-listen",
      slot: "talks",
      noUnsure: true,
      when: (a) => !!a.talk && a.talk !== "text",
      q: t("setup.tone.speech.q"),
      why: t("setup.tone.speech.why"),
      rec: { ...talkDials() } as unknown as Json,
      decideLabel: t("setup.tone.keepDefaults"),
      decide: async () => {
        setTalk(TALK0);
        return { ...TALK0 } as unknown as Json;
      },
      label: () => `${t(PACE[talkDials().pace]![0])} · ${t(DETAIL[talkDials().detail]![1]).toLowerCase()}`,
      said: () => (T().talk === "talk" ? line("setup.tone.speech.said.hear") : line("setup.tone.speech.said")),
      commit: async (v) => {
        if (isTalk(v)) setTalk(v);
        await storeTone({ talking: talkingBody() });
      },
      more: () => (
        <>
          <p className="lm-su-lead">{t("setup.tone.speech.more.lead")}</p>
          <ul>
            <li>{t("setup.tone.speech.more.speed")}</li>
            <li>{t("setup.tone.speech.more.detail")}</li>
            <li>{t("setup.tone.speech.more.delivery")}</li>
          </ul>
        </>
      ),
    },
    {
      id: "hear",
      short: t("setup.tone.s.hear"),
      kind: "tone-hear",
      slot: "hears",
      when: (a) => a.talk === "talk",
      q: t("setup.tone.hear.q"),
      why: t("setup.tone.hear.why"),
      opts: HEAR.map((o) => ({ v: o.v, label: t(o.label), short: t(o.short), later: hearClosed(o) })),
      rec: "whisper",
      because: t("setup.tone.hear.because"),
      said: (v) => (v === "chatgpt" ? line("setup.tone.hear.said.chatgpt") : line("setup.saved")),
      commit: async (v) => {
        const h = HEAR.find((x) => x.v === v);
        if (!h?.engine || !h.mode) throw new Error(t("setup.tone.hear.system.planned"));
        await storeTone({ hearing: { mode: h.mode, hold_key: holdKey() } });
      },
      more: () => (
        <>
          <p className="lm-su-lead">{t("setup.tone.hear.more.lead")}</p>
          <ul>
            <li>{t("setup.tone.hear.more.whisper")}</li>
            <li>{t("setup.tone.hear.more.chatgpt")}</li>
            <li>{t("setup.tone.hear.more.system")}</li>
          </ul>
        </>
      ),
    },
  ];
  return {
    id: "tone",
    label: t("setup.tone"),
    need: t("setup.optional"),
    head: { kicker: [t("setup.kicker"), t("setup.firstRun"), t("setup.tone.kicker")], title: t("setup.tone.title"), em: t("setup.tone.title.em") },
    steps,
    hi: (first, cur) => (first ? line("setup.tone.hi") : line("setup.resume", { step: (cur?.short ?? "").toLowerCase() })),
    skip: { label: t("setup.tone.skip"), run: () => void skipTone() },
    more: () => (
      <>
        <p className="lm-su-lead">{t("setup.tone.more.lead")}</p>
        <p>{t("setup.tone.more.body")}</p>
      </>
    ),
    finish: async () => {
      useWalk.getState().set((w) => {
        w.done.tone = true;
      });
      const twin = !useWalk.getState().walk.done.twin;
      void speak(twin ? line("setup.tone.finish.twin") : line("setup.tone.finish"));
      await sleep(1400);
      if (useRun.getState().phase === "tone") lm().goSetup(twin ? "twin" : "ready");
    },
    prompts: [
      {
        label: t("setup.tone.prompt.direct"),
        run: () => {
          setDials(PRESETS[1]!.d);
          void speak(line("setup.tone.prompt.direct.a"), { you: t("setup.tone.prompt.direct") });
        },
      },
      { label: t("setup.tone.prompt.talk"), run: () => void speak(line("setup.tone.prompt.talk.a"), { you: t("setup.tone.prompt.talk") }) },
      { label: t("setup.tone.prompt.rest"), run: () => decideRest(tonePhase()) },
    ],
  };
}

/** Skip tone: nothing more is stored or forgotten; she says what stays as it is. */
export async function skipTone(): Promise<void> {
  if (useRun.getState().busy) return;
  const a = T();
  const stored = a.style !== undefined || a.talk !== undefined;
  const unstored = !stored && a.write !== undefined;
  useWalk.getState().set((w) => {
    delete w.x["tone.dials"];
    delete w.x["tone.talk"];
    delete w.x["tone.round"];
    w.done.tone = true;
  });
  useRun.setState({ busy: true });
  const kept = useMain.getState().settings?.tone?.writing;
  const name = toneName(isWriting(kept) ? kept : CALM);
  void speak(stored ? line("setup.tone.skip.kept", { name }) : unstored ? line("setup.tone.skip.unstored") : line("setup.tone.skip.none"));
  await sleep(1400);
  useRun.setState({ busy: false });
  if (useRun.getState().phase === "tone") lm().goSetup(useWalk.getState().walk.done.twin ? "ready" : "twin");
}

// ---------- the blueprint's three lanes between the person and Athena ----------

export function toneParts(): PartDef[] {
  const talks = () => {
    const m = val("tone", "talk");
    return !!m && m !== "text";
  };
  return [
    {
      id: "writes",
      size: "lane",
      ph: "tone",
      at: { all: [29, 13], tone: [44, 20], "tone@center": [88, 18] },
      title: t("setup.part.writes"),
      state: () => (isPv("tone", "write") || isPv("tone", "style") ? "ghost" : has("tone", "style") || has("tone", "write") || X()["tone.dials"] ? "set" : "empty"),
      draw: (mode) => {
        const dd = dials();
        return {
          mark: "tone",
          label: t("setup.part.writes"),
          value: toneName(dd),
          extra:
            mode === "all" ? null : (
              <span className="lm-su-meter">
                {DIALS.map(({ k, label, words }) => (
                  <span key={k} title={`${t(label)}: ${t(words[dd[k]]!)}`}>
                    <small>{t(label)}</small>
                    <span>
                      {[0, 1, 2, 3, 4].map((i) => (
                        <i key={i} data-on={i <= dd[k] ? "" : undefined} />
                      ))}
                    </span>
                  </span>
                ))}
              </span>
            ),
        };
      },
      open: () => (
        <>
          <p>{reply(dials())}</p>
          <p className="lm-su-note">{`${toneName(dials())}: ${toneWords(dials())}`}</p>
        </>
      ),
    },
    {
      id: "talks",
      size: "lane",
      ph: "tone",
      at: { all: [29, 29], tone: [44, 47], "tone@center": [88, 50] },
      title: t("setup.part.talks"),
      state: () => {
        const m = val("tone", "talk");
        return isPv("tone", "talk") || isPv("tone", "voice") ? "ghost" : !m ? "empty" : m === "text" ? "later" : has("tone", "voice") ? "set" : "empty";
      },
      draw: (mode) => {
        const m = val("tone", "talk");
        const v = val("tone", "voice");
        return {
          mark: "wave",
          label: t("setup.part.talks"),
          value: !talks() ? t("setup.tone.talk.text.short") : v ? `${voiceLabel(v)} · ${t(m === "talk" ? "setup.tone.talk.talk.short" : "setup.tone.talk.summaries.short").toLowerCase()}` : t(m === "talk" ? "setup.tone.talk.talk.short" : "setup.tone.talk.summaries.short"),
          extra: talks() && mode !== "all" ? <Wave n={14} seed={4} /> : null,
        };
      },
      open: () => {
        const stored = useMain.getState().settings?.tone;
        return <p>{talks() && stored ? talkLine(stored) : t("setup.part.talks.open.text")}</p>;
      },
    },
    {
      id: "hears",
      size: "lane",
      ph: "tone",
      at: { all: [29, 45], tone: [44, 74], "tone@center": [88, 82] },
      title: t("setup.part.hears"),
      state: () => {
        const hr = val("tone", "hear");
        return isPv("tone", "hear") ? "ghost" : val("tone", "talk") !== "talk" ? "later" : hr ? (hr === "chatgpt" ? "warm" : "set") : "empty";
      },
      draw: (mode) => {
        const hr = HEAR.find((h) => h.v === val("tone", "hear"));
        const on = val("tone", "talk") === "talk";
        return {
          mark: hr?.v === "chatgpt" ? "cloud" : "mic",
          label: t("setup.part.hears"),
          value: !on ? t("setup.part.hears.keyboard") : hr ? t(hr.short) : t("setup.part.hears.none"),
          extra: on && mode !== "all" ? <kbd className="lm-su-kbd">{keyLabel(holdKey())}</kbd> : null,
        };
      },
      open: () => {
        const hr = HEAR.find((h) => h.v === val("tone", "hear"));
        return <p>{val("tone", "talk") !== "talk" ? t("setup.part.hears.open.type") : hr ? `${t(hr.label)}: ${t(hr.sub)}` : t("setup.part.hears.open.none")}</p>;
      },
    },
  ];
}

export function toneLinks(): LinkDef[] {
  const writes = () => (isPv("tone", "write") || isPv("tone", "style") ? "ghost" : has("tone", "write") || has("tone", "style") ? "set" : "faint");
  const talks = () => (isPv("tone", "talk") ? "ghost" : val("tone", "talk") && val("tone", "talk") !== "text" ? "set" : "later");
  const hears = () => (val("tone", "talk") === "talk" ? (val("tone", "hear") === "chatgpt" ? "warm" : "set") : "later");
  return [
    { id: "a-writes", from: "athena", to: "writes", modes: ["all", "tone"], state: writes },
    { id: "writes-you", from: "writes", to: "you", modes: ["all", "tone"], state: writes },
    { id: "a-talks", from: "athena", to: "talks", modes: ["all", "tone"], state: talks },
    { id: "talks-you", from: "talks", to: "you", modes: ["all", "tone"], state: talks },
    { id: "you-hears", from: "you", to: "hears", modes: ["all", "tone"], state: hears },
    { id: "hears-a", from: "hears", to: "athena", modes: ["all", "tone"], state: hears },
  ];
}
