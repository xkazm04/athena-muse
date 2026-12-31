// A project begins with a talk: she says what she understood and asks one question at a time, the page beside it changes
// with every answer, and one signature on the paper ends it. The talk is the daemon's build-up (journey/session.ts);
// how the room is laid out stands in Room.tsx alone.

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../lib/api";
import { BUILDUP_SENTENCE_MAX, CORE, type BuildUp } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { reasonOf, useMain } from "../../main/store";
import { useAppEvents } from "../../ui/useAppEvents";
import { ConsultButton } from "../consult/ConsultButton";
import { Discard } from "../journey/Discard";
import { Planned, Problem } from "../journey/SentenceForm";
import { consultRef, decideRest, openSigned, readBuildUp, refreshBuildUp, startBuildUp, useSession } from "../journey/session";
import { admit, goOn, signed } from "../journey/sign";
import { t } from "../locale/t";
import { useHer } from "../her/store";
import { LIGHT_OF } from "../meeting/lights";
import type { Box } from "../meeting/types";
import { useLumen } from "../shell/api";
import { useUnfinished } from "../places/unfinished";
import { say } from "../shell/words";
import { Talk, type Step, type Turn } from "../talk";
import { canRead } from "../voice/readout";
import { Beside } from "./Beside";
import { useCourse } from "./course";
import { Ears, putWords } from "./Ears";
import { useTalkHere } from "./here";
import { Others } from "./Others";
import { Paper } from "./Paper";
import { Room } from "./Room";
import { turnsOf } from "./steps";
import { Told } from "./Told";

/** Where the line lies before the talk says so itself. */
const LINE = 0.46;

/** What she asks is read out where the person has turned her voice on; the words stand there either way. */
function aloud(step: Step | null): void {
  if (step && canRead()) void say([step.says, step.ask].filter(Boolean).join(" "));
}

/** What she always holds to for this person (Memory's page), read when the paper is laid down. */
function useStanding(on: boolean, project?: string): readonly string[] {
  const [lines, setLines] = useState<readonly string[]>([]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void api
      .memory(project ?? CORE, "fact", 1)
      .then((page) => live && setLines((page.standing ?? []).map((r) => r.line)))
      .catch(() => {}); // the paper stands without it
    return () => void (live = false);
  }, [on, project]);
  return lines;
}

/** Where the words are, she makes room: nothing of her is left behind them, and her face stays over them. The answer is
 *  how high her last sentence was. */
function useWords(): [number, (box: Box | null, high: number) => void] {
  const her = useHer((s) => s.her);
  const [high, setHigh] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    her?.words(box, true);
    return () => her?.words(null);
  }, [her, box]);
  const tell = useCallback((box: Box | null, high: number) => {
    setBox(box);
    if (high) setHigh(high);
  }, []);
  return [high, tell];
}

interface TalkingProps {
  b: BuildUp;
  again: string | null;
  onAsks: (question: string | null) => void;
  onOver: () => void;
  onLine: (line: number) => void;
  onWords: (box: Box | null, high: number) => void;
  understood: HTMLElement | null;
}

function Talking({ b, again, onAsks, onOver, onLine, onWords, understood }: TalkingProps) {
  const { palette } = useLumen();
  const [turns] = useState<readonly Turn[]>(() => turnsOf(b, again ?? undefined));
  const course = useCourse(turns, again, onAsks);
  return (
    <Suspense fallback={null}>
      <Talk
        turns={turns}
        light={LIGHT_OF[palette]}
        label={t("interview.title")}
        thinks={t(b.plan ? "interview.thinks" : "interview.reads")}
        next={async (turns, how) => {
          const step = await course(turns, how);
          aloud(step);
          return step;
        }}
        onOver={onOver}
        onLine={onLine}
        onWords={onWords}
        understood={understood}
      />
    </Suspense>
  );
}

export function Interview({ b, onGone }: { b: BuildUp; onGone?: () => void }) {
  useTalkHere();
  const navigate = useMain((s) => s.navigate);
  const { stopped, engineStopped, planned, failed } = useSession();
  // the talk is put up anew when they go back to an answer, or when she has one more question
  const [round, setRound] = useState<{ n: number; again: string | null }>({ n: 0, again: null });
  const [over, setOver] = useState(!!b.plan && !b.current);
  const standing = useStanding(over, b.grows);
  const [told, setTold] = useState(false);
  const [asks, setAsks] = useState<string | null>(null);
  const [line, setLine] = useState(LINE);
  const [high, onWords] = useWords();
  const [understood, setUnderstood] = useState<HTMLElement | null>(null);
  const [refused, setRefused] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useAppEvents((e) => {
    if (e.type === "buildup_changed" && e.buildup_id === b.id) void refreshBuildUp();
  });

  const go = useCallback((again: string | null) => {
    setTold(false);
    setOver(false);
    setRefused("");
    setRound(({ n }) => ({ n: n + 1, again }));
  }, []);
  const enough = async () => {
    if (await decideRest()) setOver(true);
  };
  const onSign = async () => {
    setRefused("");
    try {
      const made = await signed(b, b.signature!.rev);
      admit(made.space);
      openSigned(made.space.id, () => goOn(made));
      useSession.setState({ buildup: made.buildup });
    } catch (e) {
      const stale = e instanceof DaemonError && e.error === "review_stale";
      if (stale) void refreshBuildUp();
      setRefused(stale ? t("journey.sign.stale") : reasonOf(e, t("journey.unreachable")));
    }
  };

  const leave = <Discard b={b} onGone={onGone ?? (() => navigate({ view: "home" }))} />;
  const why = stopped || (failed && !failed.planned ? failed.reason : "");
  const whole = told ? (
    <Told b={b} onAgain={go} onClose={() => setTold(false)} />
  ) : over ? (
    <Paper b={b} standing={standing} refused={refused} onSign={onSign} onAsk={() => go(null)} onAll={() => setTold(true)} onMeanwhile={() => navigate({ view: "home" })} leave={leave} />
  ) : null;

  return (
    <div ref={root} className="lm-iv__host" data-asks={asks ? consultRef(b.id, asks) : undefined}>
      <Room
        line={line}
        high={high}
        talk={
          over ? null : (
            <>
              <Talking key={round.n} b={b} again={round.again} onAsks={setAsks} onOver={() => setOver(true)} onLine={setLine} onWords={onWords} understood={understood} />
              <Ears of={root} />
              {planned ? <Planned reason={planned} /> : why ? <Problem reason={why} settings={engineStopped} /> : null}
            </>
          )
        }
        beside={<Beside b={b} onAll={() => setTold(true)} understood={setUnderstood} />}
        ways={
          <>
            {asks ? <ConsultButton surface="interview" about={consultRef(b.id, asks)} onTake={(text: string) => putWords(root.current, text)} /> : null}
            {b.plan && asks ? (
              <button type="button" onClick={() => void enough()}>
                {t("interview.enough")}
              </button>
            ) : null}
            {leave}
          </>
        }
        whole={whole}
      />
    </div>
  );
}

/** The room before the talk is found again: she is there already, and nothing else is. */
export function Opening() {
  useTalkHere();
  return (
    <div className="lm-iv__host">
      <Room
        line={LINE}
        talk={
          <p className="lm-iv__opening" role="status">
            {t("journey.reading")}
          </p>
        }
        beside={null}
        ways={null}
      />
    </div>
  );
}

/** The first words of it, in the same room: what they say here begins the build-up. */
export function Begin({ grows }: { grows?: { id: string; name: string } }) {
  useTalkHere();
  const { palette } = useLumen();
  const navigate = useMain((s) => s.navigate);
  const [line, setLine] = useState(LINE);
  const [high, onWords] = useWords();
  const [problem, setProblem] = useState<{ reason: string; planned: boolean } | null>(null);
  const unfinished = useUnfinished(!grows);
  const [others, setOthers] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const asked: Step = useMemo(
    () => ({
      id: "sentence",
      ask: grows ? t("interview.start.grow", { name: grows.name }) : t("interview.start"),
      changes: t("interview.start.hint"),
      answer: { as: "words", ...(grows ? {} : { invite: t("interview.start.invite") }) },
      // a question in it is still what they want: "File my VAT. Which receipts count?"
      own: true,
      can: { back: false, decide: false, unknown: false, later: false },
    }),
    [grows],
  );
  const next = async (turns: readonly Turn[]): Promise<Step> => {
    const said = turns.at(-1)?.given.value;
    if (said?.as !== "words") return asked;
    const sentence = said.text.trim();
    if (sentence.length > BUILDUP_SENTENCE_MAX) return { ...asked, says: t("interview.start.long", { n: BUILDUP_SENTENCE_MAX }) };
    setProblem(null);
    try {
      const b = await startBuildUp(sentence, grows?.id);
      if (live.current) navigate({ view: "buildup", id: b.id });
      void readBuildUp();
    } catch (e) {
      setProblem(api.isNotBuilt(e) ? { reason: e.reason, planned: true } : { reason: reasonOf(e, t("journey.unreachable")), planned: false });
      throw e;
    }
    // the window goes on to the build-up, and this talk with it
    return new Promise(() => {});
  };
  return (
    <div ref={root} className="lm-iv__host">
      <Room
        line={line}
        high={high}
        talk={
          <>
            <Suspense fallback={null}>
              <Talk light={LIGHT_OF[palette]} label={t("interview.title")} thinks={t("interview.reads")} next={next} onLine={setLine} onWords={onWords} />
            </Suspense>
            <Ears of={root} />
            {problem ? problem.planned ? <Planned reason={problem.reason} /> : <Problem reason={problem.reason} /> : null}
          </>
        }
        beside={null}
        ways={
          grows ? null : (
            <>
              {unfinished.items.length ? (
                <button type="button" data-yours="" onClick={() => setOthers(true)}>
                  {t("interview.others.unfinished", { n: unfinished.items.length })}
                </button>
              ) : null}
              <button type="button" onClick={() => setOthers(true)}>
                {t("interview.others")}
              </button>
            </>
          )
        }
        whole={others ? <Others unfinished={unfinished} onClose={() => setOthers(false)} /> : null}
      />
    </div>
  );
}
