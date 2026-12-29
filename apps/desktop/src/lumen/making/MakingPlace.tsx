// An Athena of one's own is made here (ADR 0192), in five places on her line: talk, pictures, alive, day, yours. It
// looks like the first meeting and the page where she is chosen, because it is the same line: what is asked is over it
// and what can be answered hangs from it. `#make` is the door, where nothing is kept before the first answer; whoever
// is being made stands at the address of their project. The daemon does what takes time (store.ts), the window finds
// and wakes whoever is in a picture (looks.ts, useWaking.ts), and she is the one of the whole window (../her).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import * as api from "../../lib/athenas";
import type { AppEvent, MakingDraws } from "../../lib/contract";
import { useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import { motionStilled } from "../../ui/look";
import { useKept } from "../avatar/now";
import { worn } from "../avatar/worn";
import { said } from "../locale/said";
import { dirOf, t, useLocale } from "../locale/t";
import { LIGHT_OF } from "../meeting/lights";
import { useView } from "../meeting/page/part";
import { Words } from "../meeting/page/Words";
import type { RowAt } from "../meeting/seats/hung";
import { createView } from "../meeting/view";
import { useAskHandler, usePrompts } from "../shell/api";
import { withRefs } from "../shell/Dock";
import { writeAsk } from "../shell/state";
import type { Prompt, StageProps } from "../shell/types";
import "../meeting/page/meeting.css";
import "../meeting/page/decks.css";
import { Alive, type Mood } from "./Alive";
import { redrawn } from "./bring";
import { Decided } from "./Decided";
import { asksFor, type Part } from "./fields";
import { useBorrowedLight } from "./light";
import { createLooker } from "./looks";
import { forgetName, nameOf, useOfferedName } from "./name";
import { Path } from "./Path";
import { PICTURES_FROM, placeNow, placeOfStep, poseFor, reached, type PlaceId } from "./places";
import { printsOf } from "./prints";
import { Round } from "./Round";
import type { Room } from "./layout";
import * as moves from "./store";
import { closeMaking, goTo, onMakingEvent, openMaking, readMaking, useMaking } from "./store";
import { Talk } from "./Talk";
import { Under } from "./Under";
import { useCopied } from "./useCopied";
import { useFollow } from "./useFollow";
import { useLate } from "./useLate";
import { useSeat, useStanding } from "./useSeat";
import { useWaking } from "./useWaking";
import { whyWords, type Whys } from "./whys";
import { answered, saysAt } from "./words";
import { Yours } from "./Yours";
import "./making.css";

const NO_PROMPTS: Prompt[] = [];

/** What hangs from the line is drawn rolled up first, so that it unrolls. */
function useHang(key: string, gone: boolean): RowAt {
  const [down, setDown] = useState("");
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDown(key));
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return gone ? "gone" : down === key ? "down" : "up";
}

/** Who would draw for one that begins now: asked at the door alone, and again when a setting was changed. */
function useDoor(open: boolean): { draws: MakingDraws | undefined; read: () => void } {
  const [draws, setDraws] = useState<MakingDraws>();
  const read = useCallback(() => {
    // not known, nothing is said of it: the first answer finds out
    void api.recipes().then((r) => setDraws(r.draws), () => undefined);
  }, []);
  useEffect(() => {
    if (open) read();
  }, [open, read]);
  return { draws, read };
}

/** The size of the page, for what is laid out in numbers. */
function useSize(root: RefObject<HTMLElement>): { w: number; bar: number; gutter: number } {
  const [size, setSize] = useState({ w: 1280, bar: 56, gutter: 24 });
  useEffect(() => {
    const el = root.current!;
    const px = (name: string, or: number) => parseFloat(getComputedStyle(el).getPropertyValue(name)) || or;
    const read = () => setSize({ w: el.clientWidth || innerWidth, bar: px("--lm-bar", 56), gutter: px("--lm-gutter", 24) });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [root]);
  return size;
}

export function MakingPlace({ project, step: like }: StageProps) {
  const id = project?.id ?? null;
  const state = useMaking();
  const making = state.id && (state.id === id || id === null) ? state.making : null;
  const locale = useLocale();
  const kept = useKept();
  const light = LIGHT_OF[kept.palette];
  const calm = motionStilled();
  const rtl = dirOf(locale) === "rtl";
  const place: PlaceId = making ? placeNow(making, state.at) : "talk";
  const card = making?.card?.id;

  const root = useRef<HTMLElement>(null);
  const behind = useRef<HTMLDivElement>(null);
  const string = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const open = useRef<HTMLImageElement>(null);
  const shut = useRef<HTMLImageElement>(null);
  const layers = useMemo(() => ({ root, picture, over, open, shut }), []);
  const [view] = useState(() => createView({ light, mode: "talk" }));
  const lay = useView(view, (v) => v.lay);
  const size = useSize(root);

  const [part, setPart] = useState<Part | null>(null);
  const [large, setLarge] = useState<{ key: string; since: string } | null>(null);
  const [whys, setWhys] = useState<Whys>({});
  const [mood, setMood] = useState<Mood | null>(null);
  const [typing, setTyping] = useState(false);
  const [notRead, setNotRead] = useState(false);
  const [copied, copy] = useCopied();
  const [name, setName] = useOfferedName(making?.space_id);
  const [line, setLine] = useState<string | null>(null);

  useEffect(() => void (id ? openMaking(id) : closeMaking()), [id]);
  useEffect(() => closeMaking, []);
  useEffect(() => {
    if (id && state.gone) forgetName(id);
  }, [id, state.gone]);
  const door = useDoor(!project);
  const { read } = door;
  const onEvent = useCallback(
    (e: AppEvent) => {
      onMakingEvent(e);
      if (!id && (e.type === "settings" || e.type === "resync")) read();
    },
    [id, read],
  );
  useAppEvents(onEvent);
  usePrompts(NO_PROMPTS);

  const book = useMemo(() => {
    if (!making?.space_id) return null;
    const prints = printsOf(making.space_id);
    return { ...prints, looker: createLooker(making.space_id, prints.print, (of, { not }) => setWhys((w) => ({ ...w, [of]: not }))) };
  }, [making?.space_id]);
  useEffect(
    () => () => {
      book?.looker.stop();
      book?.free();
    },
    [book],
  );
  useEffect(() => void (making && book?.looker.at(making)), [making, book]);

  // while nobody is there yet the kept picture lies higher, and whoever wakes stands where everybody stands
  const [awake, setAwake] = useState(false);
  const stands = useMemo(() => poseFor(place, rtl), [place, rtl]);
  const waits = useMemo(() => poseFor("alive", rtl, true), [rtl]);
  const pose = place === "alive" && !card && !awake ? waits : stands;
  const her = useSeat({ root, behind, string, view, pose });
  const waking = useWaking({ making, here: place === "alive", her, pose: stands, waits, layers, book, busy: typing });
  useEffect(() => setAwake(waking.at === "works" || waking.at === "wakes"), [waking.at]);
  const reading = !!making?.reading || state.move === "say" || (state.move === "begin" && !making);
  const drawing = making?.doing?.what === "pictures";
  const about = place === "alive" || place === "day" || place === "yours";
  useStanding(her, { root, pose, guest: card && about ? card : null, room: place === "alive" && !card, at: waking.at, mood: card ? mood : null, works: reading || drawing });
  useBorrowedLight(her, place, light);
  // each place finds everybody awake and at rest
  useEffect(() => setMood(null), [place]);

  const since = making?.said[making.said.length - 1]?.at ?? "";
  const look = useCallback((key: string | null) => setLarge((was) => (key === null ? null : { key, since: was?.since ?? since })), [since]);
  useEffect(() => setLarge(null), [place]);

  // the question is not asked anew with every letter
  const [offered, setOffered] = useState("");
  useEffect(() => setOffered(nameOf(making?.space_id ?? "").trim()), [making?.space_id, place, waking.at]);

  const words = ((): string => {
    if (!making) return id ? "" : t("codes.makings.ask.who");
    if (part) return asksFor(part);
    if (place === "alive") {
      if (waking.at === "works") return t("making.wakes");
      if (waking.at === "wakes" || mood === "sleeping") return "";
      if (mood === "speaking") return t("making.mood.said");
    }
    // one picture alone is looked at in silence, unless she has something to say to it
    if (place === "pictures" && large) return answered(making, large.since);
    return saysAt(place, making, offered);
  })();
  useEffect(() => her?.say(words), [her, words]);
  // hers step back while what the person said is read
  useEffect(() => {
    const { heard } = view.getState();
    if (!reading && heard && !heard.done) view.setState({ heard: { ...heard, done: true } });
  }, [view, reading, place, making?.doing?.what, large]);

  const say = async (text: string): Promise<true | "back"> => {
    if (place === "yours" && making?.step === "finish") {
      setName(text);
      return true;
    }
    view.setState({ heard: { text, done: false } });
    const took = making
      ? large
        ? await moves.draw({ like: large.key, wish: text })
        : await moves.say(text)
      : await moves.begin(like, (made) => api.sayInMaking(made, { words: text }));
    if (!took) view.setState({ heard: null });
    else setPart(null);
    return took || "back";
  };
  const hint = t(place === "yours" && making?.step === "finish" ? "making.name" : large ? "making.hint.wish" : "making.hint");
  useAskHandler((text, refs) => (text ? say(withRefs(text, refs.map((r) => r.label))) : Promise.resolve("back" as const)), hint);

  const choose = (field: Part | "who", value: string) => {
    void (making ? moves.choose(field, value) : moves.begin(like, (made) => api.chooseInMaking(made, { field, value }))).then((took) => took && setPart(null));
  };
  const file = useRef<HTMLInputElement>(null);
  const bring = async (from: Blob | undefined) => {
    if (!from) return;
    setNotRead(false);
    const picture = await redrawn(from);
    if ("not" in picture) return setNotRead(true);
    // the second one where that is what is missing; anywhere else it is somebody to come alive
    const second = place === "alive" && !!making?.kept && !card;
    void (making ? moves.bring(picture, second ? "lids" : undefined) : moves.begin(like, (made) => api.bringPicture(made, picture)));
  };
  const pick = useCallback(() => file.current?.click(), []);
  const navigate = useMain((s) => s.navigate);
  const settings = useCallback(() => navigate({ view: "settings", item: "lab" }), [navigate]);
  const copyWords = useCallback(() => copy((place === "alive" ? making?.words_lids : undefined) ?? making?.words ?? ""), [copy, place, making?.words, making?.words_lids]);

  const finish = async (wear: boolean) => {
    if (making && (await moves.finish(name.trim(), (line ?? making.card?.line ?? "").trim(), wear))) forgetName(making.space_id);
  };

  const busy = state.move !== null;
  const late = useLate(making?.doing);
  const hang = useHang(`${place}:${part ?? making?.ask?.id ?? ""}`, reading);
  useFollow(root, `${place}:${part}:${making?.step}:${making?.ask?.id}:${waking.at}:${making?.doing?.what}`);
  const room: Room = {
    width: size.w,
    line: lay.line,
    words: size.bar + 58 * lay.z,
    top: size.bar + (large && words ? 58 : 10) * lay.z,
    from: size.w * PICTURES_FROM,
    to: size.w - size.gutter,
  };
  const wears = worn(kept);
  const lost = state.gone ? t("making.gone") : id && !making ? state.problem : "";
  const trouble = making?.trouble;

  return (
    <section
      ref={root}
      className="lm-mt lm-mk"
      aria-label={t("making.title")}
      data-lumen=""
      {...wears}
      data-light={light}
      data-place={place}
      data-waking={waking.at}
      data-calm={calm ? "" : undefined}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void bring(e.dataTransfer.files[0]);
      }}
      style={{ ...wears.style, "--lm-mt-ly": `${lay.line}px`, "--lm-mt-z": lay.z, "--lm-mk-way": rtl ? -1 : 1 } as CSSProperties}
    >
      <div ref={behind} className="lm-mt-behind" aria-hidden="true" />
      {making && book && place === "alive" ? (
        <Alive
          making={making}
          waking={waking}
          drawn={!!her?.alive}
          layers={layers}
          print={book.print}
          mood={mood}
          busy={busy}
          late={late}
          copied={copied}
          name={name}
          onName={setName}
          onTyping={setTyping}
          onMood={setMood}
          onBring={pick}
          onCopy={copyWords}
        />
      ) : null}
      <div ref={string} className="lm-mt-string" aria-hidden="true" />
      <Words view={view} meeting={null} scene={her?.alive ?? null} root={root} />
      {lost ? (
        <Under
          says={lost}
          dos={[
            state.gone ? { id: "make", label: t("making.another"), strong: true, onPress: () => navigate({ view: "making", like: null }) } : { id: "again", label: t("making.again"), strong: true, onPress: () => void readMaking() },
            { id: "projects", label: t("making.projects"), onPress: () => navigate({ view: "projects" }) },
          ]}
        />
      ) : null}
      {making ? <Path at={place} reached={reached(making)} onGo={goTo} /> : null}
      {place === "talk" && !lost && (making || !id) ? (
        <Talk making={making} draws={making ? undefined : door.draws} part={part} hang={hang} busy={busy} copied={copied} onChoose={choose} onSay={(words) => void say(words)} onBring={pick} onCopy={copyWords} onSettings={settings} />
      ) : null}
      {place === "pictures" && making && book ? (
        <Round making={making} room={room} print={book.print} whys={whys} busy={busy} large={large?.key ?? null} copied={copied} onLarge={look} onAgain={book.looker.again} onBring={pick} onCopy={copyWords} onSettings={settings} />
      ) : null}
      {place === "day" && making ? (
        <Under
          dos={[
            { id: "yes", label: t("making.day.yes"), strong: true, pressed: making.day === undefined ? undefined : making.day, off: busy, onPress: () => void moves.day(true) },
            { id: "no", label: t("making.day.no"), pressed: making.day === undefined ? undefined : !making.day, off: busy, onPress: () => void moves.day(false) },
          ]}
        />
      ) : null}
      {place === "yours" && making?.card ? (
        making.step === "done" ? (
          <Under
            dos={[
              ...(kept.form === card ? [] : [{ id: "wear", label: t("making.wear"), strong: true, off: busy, onPress: () => void moves.finish(making.card!.name ?? "", making.card!.line ?? "", true) }]),
              { id: "page", label: t("making.look"), strong: kept.form === card, onPress: () => navigate({ view: "avatar", step: null }) },
              { id: "like", label: t("making.another.like"), quiet: true, onPress: () => navigate({ view: "making", like: card! }) },
            ]}
          />
        ) : (
          <Yours name={name} line={line ?? making.card.line ?? ""} busy={busy} onName={setName} onLine={setLine} onFinish={(wear) => void finish(wear)} />
        )
      ) : null}
      {making ? <Decided making={making} open={part} onWho={() => writeAsk(making.who)} onPart={(p) => (goTo("talk"), setPart(part === p ? null : p))} /> : null}
      <div className="lm-mk-ends">
        {making?.doing && making.doing.what !== "talk" ? (
          <button type="button" className="lm-mk-do" onClick={() => void moves.stop()}>
            {t("making.stop")}
          </button>
        ) : null}
        {making?.can_undo ? (
          <button type="button" className="lm-mk-do" disabled={busy} onClick={() => void moves.undo()}>
            {t("making.undo")}
          </button>
        ) : null}
      </div>
      <p className="lm-mk-note" data-on={reading || (late && place !== "alive") ? "" : undefined} data-soon={reading ? "" : undefined} role="status">
        {reading ? t("making.reading") : late && place !== "alive" ? t("making.late") : ""}
      </p>
      {state.refused || trouble || notRead ? (
        <p className="lm-mk-refused" role="alert">
          {notRead ? whyWords("unread").says : (state.refused?.why ?? said(trouble!.reason, trouble!.reason_code))}{" "}
          {trouble && !notRead && !state.refused ? (
            <button type="button" className="lm-mt-link" disabled={busy} onClick={() => retry(making!, () => goTo(placeOfStep(making!.step)))}>
              {t("making.again")}
            </button>
          ) : null}
        </p>
      ) : null}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void bring(e.target.files?.[0]), (e.target.value = ""))} />
    </section>
  );
}

/** What did not work is asked for once more: the same words, the same pictures. */
function retry(making: NonNullable<ReturnType<typeof useMaking.getState>["making"]>, stay: () => void): void {
  stay();
  const { trouble, said: talk, kept } = making;
  if (trouble?.what === "pictures") void moves.draw();
  else if (trouble?.what === "lids" && kept) void moves.keep(kept.picture_id);
  else {
    const last = [...talk].reverse().find((s) => s.by === "you");
    if (last) void moves.say(last.text);
  }
}
