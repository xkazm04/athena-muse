// Think lab's place (ADR 0101). `#lab` begins a design from one sentence and lists the ones there are; a
// design itself stands on the same stage at its project's address: its canvas, the conversation beside it,
// and the question box under both, whose words go to her reading of them and never to her chat.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import * as api from "../../lib/api";
import { LAB_SENTENCE_MAX, type AppEvent, type Lab, type LabSummary, type SpaceSummary } from "../../lib/contract";
import { lumenRoute } from "../../main/route";
import { reasonOf, useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import type { PictureLoader } from "../needs/Decision";
import { Beside } from "../consult/Beside";
import { stopGone } from "../consult/store";
import { useAskBeside, useAskHandler, useHeardHandler, usePrompts, useStageHead } from "../shell/api";
import { withRefs } from "../shell/Dock";
import { PanelGrid } from "../shell/Panel";
import { addRef, writeAsk, type HeadSpec } from "../shell/state";
import type { PanelDef, PointedRef, Prompt, StageProps } from "../shell/types";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { ago } from "../places/load";
import { Fit } from "../places/parts";
import { LabStage } from "./LabStage";
import { HerWords, Leading, useHerLead, useLeads } from "./mind/Led";
import { obey, useWished } from "./mind/obey";
import { emptyOf } from "./mind/tree";
import { useSettled } from "./mind/settled";
import { Wished } from "./mind/Wished";
import { areaOf, asksOf, calledOf, nameOf, pointOf } from "./model";
import { picturesOf } from "./pictures";
import { choose, LabNote, LabPanel, LabPill, Now } from "./Panel";
import { answerOffer, askOf, beginLab, closeLab, decide, hand, keep, loadLabs, lookBeside, looked, onLabEvent, openLab, panels, putAway, say, stepAhead, stepBack, take, useLab, useLabs, write } from "./store";
import { WayPair } from "./Way";
import { canRead } from "../voice/readout";
import { dropHalf, halfOf, keepHalf } from "./views/half";
import { lookedWords } from "./words";
import "./lab.css";

export function LabPlace({ project }: StageProps) {
  return project ? <Design key={project.id} space={project} /> : <Door />;
}

// ---------- a design ----------

const NO_PROMPTS: Prompt[] = [];
/** Ms between two looks at the tool beside a design. */
const LOOKS = 60_000;
const WAY = <WayPair />;

/** What was pointed at, as the daemon reads it: points and areas by id; an idea, or anything else, by name. */
export function aboutOf(lab: Lab, refs: readonly PointedRef[]): { ids: string[]; names: string[] } {
  const ids: string[] = [];
  const names: string[] = [];
  for (const { id, el, label } of refs) {
    const on = id ?? el?.closest<HTMLElement>("[data-rove]")?.dataset.rove ?? el?.closest<HTMLElement>("[data-card]")?.dataset.card;
    if (on && (pointOf(lab, on) || areaOf(lab, on))) ids.push(on);
    else names.push(label);
  }
  return { ids: [...new Set(ids)], names };
}

function Design({ space }: { space: SpaceSummary }) {
  const { id, name } = space;
  const lab = useLab((s) => (s.id === id ? s.lab : null));
  const problem = useLab((s) => s.problem);
  const shown = useLab((s) => s.ask);
  const told = useLab((s) => s.told);
  const said = useLab((s) => !!(s.told || s.saying || s.unsaid || s.refused));
  const talks = useLab((s) => s.talks);
  const put = useLab((s) => s.put);
  const move = useLab((s) => s.move);
  const saying = useLab((s) => s.saying);
  const offered = useLab((s) => s.offered);
  const [over, setOver] = useState<string | null>(null);
  const [part, setPart] = useState<string[] | null>(null);
  // an answer of the next question that came to lie under a resting hand is not pointed at: the map keeps showing what the last one brought
  const meant = useSettled(told?.round.id ?? "");
  const gave = !!told;
  const point = useCallback((option: string | null, focused = false) => {
    if (option === null || focused || !gave || meant({ detail: 1 })) setOver(option);
  }, [meant, gave]);

  useEffect(() => {
    void openLab(id);
    return closeLab;
  }, [id]);
  useAppEvents(onLabEvent);
  // the tool beside it is worked in meanwhile: what moved there is known when the person is back here, and while they stay
  useEffect(() => {
    const look = () => document.visibilityState === "visible" && void lookBeside();
    const every = setInterval(look, LOOKS);
    window.addEventListener("focus", look);
    return () => {
      clearInterval(every);
      window.removeEventListener("focus", look);
    };
  }, [id]);
  usePrompts(NO_PROMPTS);
  useAskBeside(WAY);
  useAskHandler(async (text, refs) => {
    const now = useLab.getState().lab;
    if (!now || !text) return "back";
    // where to on the map is done at once; words about something pointed at are for her
    if (!refs.length && obey(text)) return true;
    const { ids, names } = aboutOf(now, refs);
    return (await say(withRefs(text, names), ids)) || "back";
  }, t("lab.ask.hint"));
  // heard, a thought goes by itself while she speaks too: the two of them talk (ADR 0176)
  useHeardHandler((text, alone) => (alone && obey(text)) || (canRead() && !useLab.getState().saying ? "goes" : false));
  const wished = useWished((s) => s.line !== null);
  useHerLead();
  const leads = useLeads();

  const picture = useMemo<PictureLoader>(() => picturesOf((ref) => api.spacePicture(id, ref.src.split("/").pop() ?? "")), [id]);
  const about = useCallback((of: string) => {
    const now = useLab.getState().lab;
    // a place nobody wrote is asked for where it is missing
    const none = emptyOf(of);
    const at = none?.of ?? of;
    const label = now && calledOf(now, at);
    if (label) addRef({ label, el: null, id: at });
    writeAsk(none ? t("lab.empty.words", { name: none.name }) : undefined);
  }, []);
  const sorts = useCallback((ids: readonly string[]) => void say(t("lab.sort.ask"), ids, undefined, true), []);
  const back = useCallback((of: string) => {
    const now = useLab.getState().lab;
    writeAsk(t("lab.taken.words", { name: (now && nameOf(now, of)) ?? "" }));
  }, []);
  const onPanel = useCallback((open: boolean) => void panels.set(id, open), [id]);
  // Ctrl+Z takes the newest step back and Ctrl+Shift+Z puts it there again, wherever the keyboard is, also after a change
  // of view; in a field they are the field's own
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((key !== "z" && (key !== "y" || e.shiftKey)) || !(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) stepAhead();
      else stepBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const heard = useHeard(lab);
  // a question that was answered or put away: whoever still thinks about it is stopped
  const asks = lab?.asks;
  useEffect(() => {
    if (asks) stopGone("lab", (ref) => ref.startsWith(asksOf(id, "")), asks.map((a) => asksOf(id, a.id)));
  }, [id, asks]);

  if (!lab)
    return (
      <div className="lm-lab-open" role="region" aria-label={name}>
        {problem ? (
          <div className="lm-problem" role="alert">
            <p dir="auto">{problem}</p>
            <button type="button" className="lm-btn" onClick={() => void openLab(id)}>
              {t("panel.retry")}
            </button>
          </div>
        ) : (
          <p role="status">{t("lab.opening")}</p>
        )}
      </div>
    );
  const ask = askOf(lab, shown);
  const picked = move?.kind === "answer" && move.ask === shown ? (move.option ?? null) : null;
  const waits = !!move || (!!saying?.ask && saying.ask === shown);
  // before the first question nothing stands beside the sentence, unless the person has said something
  const has = !!ask || lab.areas.length > 0 || said || talks || !!lab.offer;
  return (
    <>
      <LabStage
        lab={lab}
        ask={ask}
        // what their words brought came after her answer: that is what is new on the map then
        last={put?.round ?? told?.round ?? null}
        before={put?.before ?? told?.before}
        offer={part ?? ask?.options.find((o) => o.id === over)?.touches ?? null}
        stays={!!(lab.offer || offered)}
        talks={talks}
        over={over}
        onOver={point}
        onPick={(e, option) => ask && choose(e, ask, option)}
        onOwn={() => ask && write(ask.id)}
        onLater={() => ask && void putAway(ask)}
        onParts={(take, leave) => void answerOffer(take, leave)}
        onPart={(part, take) => void answerOffer(take ? [part] : [], take ? [] : [part])}
        picked={picked}
        waits={waits}
        looked={looked}
        picture={picture}
        start={panels.get(id) ?? null}
        onPanel={onPanel}
        panel={has ? (fold, looks, page) => <LabPanel onClose={fold} over={over} onOver={point} onOffer={setPart} onLooks={looks} onPage={page} picture={picture} /> : undefined}
        pill={(open) => <LabPill onOpen={open} />}
        begin={has ? null : <Now lab={lab} />}
        brief={(panel) => (wished ? <Wished /> : leads ? <Leading /> : <LabNote panel={panel} drawn={has} />)}
        answer={<HerWords />}
        voices={(panel, open) => (
          <Beside
            line={!panel}
            onTake={
              ask && !waits
                ? (text, from) => {
                    take(ask.id, text, from);
                    if (!panel) open();
                  }
                : undefined
            }
          />
        )}
        onKeep={(ids, on) => void keep(ids, on)}
        onIdea={(idea, take) => void decide(idea, take)}
        onAbout={about}
        onPlaces={sorts}
        onChange={hand}
        onUndo={stepBack}
        onRedo={stepAhead}
        onBack={back}
      />
      <p className="lm-lab-sr" role="status">
        {heard}
      </p>
    </>
  );
}

/** What comes by itself is heard: a question after a wait or in place of another one, and what she found for the
 *  person. The keyboard goes on from that question when it stood nowhere, as after the door, where the sentence was. */
function useHeard(lab: Lab | null): string {
  const shown = useLab((s) => s.ask);
  const found = useLab((s) => s.found);
  const spoke = useLab((s) => s.spoke);
  const writes = useLab((s) => !!s.paging);
  const [heard, setHeard] = useState("");
  const had = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!lab) return;
    const ask = askOf(lab, shown);
    // one that followed an answer has the keyboard, and is read there
    if (ask && had.current !== undefined && had.current !== shown && !document.activeElement?.closest(".lm-lab-panel")) {
      setHeard(t("lab.ask.ready", { ask: ask.ask }));
      if (document.activeElement === document.body) document.querySelector<HTMLElement>(".lm-lab-panel .lm-dc-q__ask")?.focus({ preventScroll: true });
    }
    had.current = shown;
  }, [lab, shown]);
  // what she would change of her own accord; what came of their words is read where they wrote them
  const own = lab?.offer?.why === "own" ? `${lab.offer.id}:${lab.offer.parts.length}` : "";
  const parts = lab?.offer?.parts.length ?? 0;
  const knew = useRef<string | null>(null);
  useEffect(() => {
    if (!lab) return;
    const [id, n] = own.split(":");
    const [was, had] = (knew.current ?? own).split(":");
    if (own && (id !== was || Number(n) > Number(had))) setHeard(t("lab.offer.ready", { n: parts }));
    knew.current = own;
  }, [lab, own, parts]);
  // the page may come while they are at something else
  const page = lab?.sheet?.at;
  const waited = useRef<string | null>(null);
  useEffect(() => {
    if (writes) waited.current ??= page ?? "";
    else if (waited.current !== null) {
      if ((page ?? "") !== waited.current) setHeard(t("lab.page.ready"));
      waited.current = null;
    }
  }, [writes, page]);
  // she spoke by herself: whoever has the keyboard nowhere can answer at once
  useEffect(() => {
    if (!spoke) return;
    setHeard(spoke.reply ?? "");
    if (document.activeElement === document.body) document.querySelector<HTMLElement>(".lm-lab-tell textarea")?.focus({ preventScroll: true });
  }, [spoke]);
  useEffect(() => {
    if (found) setHeard([lookedWords(found), found.reply].join(" "));
  }, [found]);
  return heard;
}

// ---------- the door ----------

const onDoorEvent = (e: AppEvent) => {
  if (e.type === "lab_changed" || e.type === "resync" || e.type === "space_changed") void loadLabs();
};

function Door() {
  const { labs, load, problem } = useLabs();
  useEffect(() => void loadLabs(), []);
  useAppEvents(onDoorEvent);
  usePrompts(NO_PROMPTS);
  const head = useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("lab.title")], title: t("lab.door.title") }), []);
  useStageHead(head);
  const parts: PanelDef[] = [
    { id: "begin", title: t("lab.door.begin"), span: 7, rows: 2, focusable: false, state: "ready", body: <Begin /> },
    {
      id: "designs",
      title: t("lab.door.list"),
      sub: labs.length ? t("lab.door.n", { n: labs.length }) : undefined,
      span: 5,
      rows: 2,
      focusable: false,
      state: labs.length ? "ready" : load === "problem" ? "error" : load === "ready" ? "empty" : "loading",
      wait: t("lab.door.reading"),
      problem: problem || t("lab.list.problem"),
      retry: () => void loadLabs(),
      empty: t("lab.door.none"),
      body: labs.length ? (
        <Fit className="lm-rows">
          {labs.map((l) => (
            <DesignRow key={l.space_id} lab={l} />
          ))}
        </Fit>
      ) : null,
    },
  ];
  return <PanelGrid panels={parts} label={t("lab.title")} />;
}

function DesignRow({ lab }: { lab: LabSummary }) {
  // a name that is only the sentence's beginning is not said beside it
  const named = !lab.sentence.startsWith(lab.name.replace(/(…|\.\.\.)$/, "").trimEnd());
  const size = [t("lab.areas", { n: lab.areas }), t("lab.points", { n: lab.points })].join(comma());
  return (
    <button type="button" className="lm-row lm-lab-row" title={lab.sentence} onClick={() => useMain.getState().navigate(lumenRoute(lab.space_id))}>
      <span className="lm-lab-row__words">
        {named ? <b dir="auto">{lab.name}</b> : null}
        <span className="lm-lab-row__said" data-name={named ? undefined : ""} dir="auto">
          {lab.sentence}
        </span>
      </span>
      <small>
        <span>{size}</span>
        <span>{ago(lab.updated)}</span>
      </small>
    </button>
  );
}

/** What was written there and not begun yet waits under this. */
const DOOR = "door";
/** One sentence to begin with; refused, it stays where it was written. */
function Begin() {
  const [sentence, setSentence] = useState(halfOf(DOOR) ?? "");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const begin = async () => {
    const words = sentence.trim();
    if (!words || busy) return;
    // said beside the field, where nothing of it is cut
    if (words.length > LAB_SENTENCE_MAX) return setRefused(t("lab.write.long", { n: words.length - LAB_SENTENCE_MAX, most: LAB_SENTENCE_MAX }));
    setBusy(true);
    setRefused("");
    try {
      await beginLab(words);
      dropHalf(DOOR);
    } catch (e) {
      setRefused(reasonOf(e, t("lab.door.problem")));
      setBusy(false);
      box.current?.focus();
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void begin();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void begin();
  };
  return (
    <form className="lm-lab-first" onSubmit={submit}>
      <textarea
        ref={box}
        className="lm-lab-first__in"
        dir={sentence ? "auto" : undefined}
        rows={3}
        value={sentence}
        aria-label={t("lab.door.begin")}
        placeholder={t("lab.door.hint")}
        readOnly={busy}
        onChange={(e) => {
          setSentence(e.target.value);
          keepHalf(DOOR, e.target.value);
        }}
        onKeyDown={onKey}
      />
      {refused ? (
        <p className="lm-dc__problem" role="alert" dir="auto">
          {refused}
        </p>
      ) : null}
      <button type="submit" className="lm-btn" data-primary="" disabled={busy || !sentence.trim()}>
        {t(busy ? "lab.door.going" : "lab.door.go")}
      </button>
      <ol className="lm-lab-first__steps" role="list">
        <li>{t("lab.door.step.ask")}</li>
        <li>{t("lab.door.step.draw")}</li>
        <li>{t("lab.door.step.back")}</li>
      </ol>
    </form>
  );
}
