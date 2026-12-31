// The dock: her words in the corner (when the Replies chip says so), the question box with its
// suggestions in the middle, and the card for the trusted frame at the end. `/` focuses the box; Alt and
// click on the stage points at a thing, and the question carries it.

import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import type { Card, SpaceSummary } from "../../lib/contract";
import { useMain } from "../../main/store";
import { clockOf } from "../locale/format";
import { titleOf } from "../locale/said";
import { t } from "../locale/t";
import { onLetters } from "../theme/letters";
import { dropUnsent, setDraft, useDrafts } from "./drafts";
import { CommandList, useCommands } from "./keys/CommandList";
import { commandIn } from "./keys/commands";
import { KeysPanel } from "./keys/Panel";
import { catchKey } from "./keys/store";
import { Icon } from "./parts";
import { boxIn, closeSheet, dropRef, giveRefs, openSheet, setPointing, takeRefs, usePoint, useSheet, useStageHooks, useWritten, writeAsk } from "./state";
import { runTurn, stopTurn, useComing } from "./turn";
import type { Prompt } from "./types";
import { Corner } from "./Voice";
import { Corner as HerCorner, How } from "../her/Corner";
import type { ReplyPlacement } from "../prefs";
import { useHear } from "../voice/hold";
import { GoesStrip, useGoes } from "../voice/goes";
import { ConversationSwitch, HearStrip, Mic } from "../voice/Mic";

export interface AskHandle {
  focus: () => void;
}

/** The shell's own suggestions for a project; a stage gives its own with `usePrompts`. */
export function defaultPrompts(project: SpaceSummary | null): Prompt[] {
  if (!project) return [{ label: t("ask.suggest.setup") }];
  return [{ label: t("ask.suggest.waiting") }, { label: t("ask.suggest.where") }, { label: t("ask.suggest.next") }];
}

/** The question as her turn reads it: pointed references first, in brackets, as the prototype sends them. */
export function withRefs(text: string, refs: string[]): string {
  return refs.length ? `[${refs.join(", ")}] ${text}`.trim() : text;
}

export const Ask = forwardRef<AskHandle, { project: SpaceSummary | null }>(function Ask({ project }, handle) {
  const input = useRef<HTMLInputElement>(null);
  const place = project?.id ?? "";
  const text = useDrafts((s) => s.texts[place] ?? "");
  useEffect(() => boxIn(place), [place]);
  const refs = usePoint((s) => s.refs);
  const pointing = usePoint((s) => s.pointing);
  const stagePrompts = useStageHooks((s) => s.prompts);
  const [ran, setRan] = useState<string[]>([]);
  const onHome = useMain((s) => s.route.view === "home"); // where what is typed goes into the talk with her
  const hint = useStageHooks((s) => s.hint);
  const beside = useStageHooks((s) => s.beside);
  useImperativeHandle(handle, () => ({ focus: () => input.current?.focus() }), []);

  // What the person said goes into the box, after what they typed, for them to read and send (ADR 0096).
  const heard = useHear((s) => s.heard);
  const hearing = useHear((s) => s.phase !== "idle");
  // unless the stage did it already, or has it go by itself. What follows words they typed belongs to those, and waits
  const goes = useGoes(place, () => send());
  const goesOn = useRef(false);
  useAdded(
    heard,
    input,
    place,
    (words) => {
      const took = useStageHooks.getState().heard?.(words, !text.trim() && !refs.length) ?? false;
      goesOn.current = took === "goes" && goes.only(text);
      return took === true;
    },
    (stands) => goesOn.current && goes.begin(stands),
  );
  // and so does what the stage wrote for them
  useAdded(useWritten(), input, place);

  const prompts = (stagePrompts ?? defaultPrompts(project)).filter((p) => !ran.includes(p.label) && (!p.when || p.when())).slice(0, 3);

  const ask = async (words: string) => {
    const pointed = takeRefs();
    const q = withRefs(words, pointed.map((r) => r.label));
    if (!q) return;
    const own = useStageHooks.getState().ask;
    const took = own ? await own(words, pointed) : false;
    if (took === "back") {
      // not taken: it stands in the box again, unless something else was written there meanwhile
      setDraft(place, (cur) => cur || words);
      giveRefs(place, pointed);
      return;
    }
    if (took) return;
    await runTurn(q, project?.id, { typed: true });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };
  const send = () => {
    goes.keep();
    const words = text.trim();
    if (!words && !refs.length) return;
    setDraft(place, "");
    const command = commandIn(words);
    if (command) return command();
    void ask(words);
  };

  const commands = useCommands(
    text,
    (c) => {
      setDraft(place, "");
      c.run("");
    },
    (words) => setDraft(place, words),
  );

  return (
    <form className="lm-ask" data-lm-ask="" onSubmit={submit} aria-label={t("ask.label")}>
      <NotSent place={place} />
      <div className="lm-vrow">
        <ConversationSwitch />
        {hearing ? (
          <HearStrip />
        ) : goes.on ? (
          <GoesStrip onKeep={goes.keep} />
        ) : (
          <Suggestions
            prompts={prompts}
            onRun={(p) => {
              setRan((r) => [...r, p.label]);
              if (p.run) void p.run();
              else void ask(p.label);
            }}
          />
        )}
      </div>
      <CommandList {...commands} />
      <div className="lm-field">
        {refs.length ? (
          <span className="lm-refs">
            {refs.map((r) => (
              <button key={r.label} type="button" className="lm-ref" title={t("ask.ref.drop")} onClick={() => dropRef(r.label)}>
                {Icon.point}
                {r.label}
              </button>
            ))}
          </span>
        ) : null}
        <input
          ref={input}
          type="text"
          value={text}
          onChange={(e) => {
            goes.keep();
            setDraft(place, e.target.value);
          }}
          onPaste={(e) => {
            const { value, selectionStart: from, selectionEnd: to } = e.currentTarget;
            const came = e.clipboardData.getData("text");
            // a key is caught before it stands in the box (ADR 0223)
            if (!catchKey(value.slice(0, from ?? 0) + came + value.slice(to ?? value.length))) return;
            e.preventDefault();
            setDraft(place, "");
          }}
          onKeyDown={commands.onKey}
          {...commands.box}
          placeholder={hint ?? (onHome ? t("partner.ask") : t("ask.placeholder"))}
          aria-label={t("ask.input")}
          autoComplete="off"
        />
        {beside}
        <Mic />
        <button
          type="button"
          className="lm-point"
          aria-pressed={pointing}
          aria-label={t("ask.point")}
          title={t("ask.point.title")}
          onClick={() => setPointing(!pointing)}
        >
          {Icon.point}
        </button>
        <Stop space={place} after={() => input.current?.focus()} />
        <button type="submit" className="lm-send" aria-label={t("ask.send")}>
          {Icon.send}
        </button>
      </div>
    </form>
  );
});

/** What never reached her and found the box written in: over it, each to be sent again or dropped. */
function NotSent({ place }: { place: string }) {
  const unsent = useDrafts((s) => s.unsent);
  const here = unsent.filter((x) => x.place === place);
  const again = (text: string) => void runTurn(text, place || undefined, { typed: true });
  // what is pressed goes with its row: the keyboard goes on in the box
  const then = (done: () => void) => () => {
    done();
    writeAsk();
  };
  return (
    <div className="lm-unsent" aria-live="polite">
      {here.length ? (
        <>
          <p>{t("ask.unsent.why")}</p>
          <ul aria-label={t("ask.unsent")}>
            {here.map((x) => (
              <li key={x.id}>
                <span dir="auto" title={x.text}>
                  {x.text}
                </span>
                <button type="button" className="lm-link" aria-label={`${t("ask.unsent.again")}: ${x.text}`} onClick={then(() => again(x.text))}>
                  {t("ask.unsent.again")}
                </button>
                <button type="button" className="lm-link" aria-label={`${t("ask.unsent.drop")}: ${x.text}`} onClick={then(() => dropUnsent(x.id))}>
                  {t("ask.unsent.drop")}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** Words that came for the box: they stand after what is in it, and the box has the focus. `then` hears what stands there. */
function useAdded(came: { text: string; seq: number }, input: RefObject<HTMLInputElement>, place: string, done?: (words: string) => boolean, then?: (stands: string) => void): void {
  const seen = useRef(came.seq);
  const taken = useRef(done);
  taken.current = done;
  const after = useRef(then);
  after.current = then;
  useEffect(() => {
    if (came.seq === seen.current) return;
    seen.current = came.seq;
    if (came.text && taken.current?.(came.text)) return;
    if (came.text) setDraft(place, (cur) => (cur.trim() ? `${cur.trimEnd()} ${came.text}` : came.text));
    if (came.text) after.current?.(useDrafts.getState().texts[place] ?? "");
    const el = input.current;
    if (el) {
      el.focus();
      requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
    }
  }, [came, input, place]);
}

/** Ends her reply where it stands, while one is coming in this project; what she said stays. Gone with the
 *  reply, it gives its focus back to the question box. */
function Stop({ space, after }: { space: string; after: () => void }) {
  const coming = useComing((s) => s.turns[space]);
  const focused = useRef(false);
  const here = coming !== undefined;
  const refocus = useRef(after);
  refocus.current = after;
  useEffect(() => {
    if (here || !focused.current) return;
    focused.current = false;
    refocus.current();
  }, [here]);
  if (!coming) return null;
  const words = t(coming.stopping ? "ask.stopping" : "ask.stop");
  return (
    <button
      type="button"
      className="lm-stop"
      aria-label={words}
      title={words}
      aria-disabled={coming.stopping || undefined}
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      onClick={() => stopTurn(space)}
    >
      {Icon.stop}
    </button>
  );
}

/** Whole chips only: the last suggestion steps aside rather than be cut mid-word. */
function Suggestions({ prompts, onRun }: { prompts: Prompt[]; onRun: (p: Prompt) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(prompts.length);
  const key = prompts.map((p) => p.label).join("|");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const all = [...el.children] as HTMLElement[];
      all.forEach((b) => (b.hidden = false));
      const room = el.clientWidth;
      if (!room) return;
      const w = all.map((b) => b.offsetWidth);
      let n = all.length;
      while (n > 1 && w.slice(0, n).reduce((a, x) => a + x, 0) + 6 * (n - 1) > room) n--;
      all.forEach((b, i) => (b.hidden = i >= n));
      setShown(n);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const letters = onLetters(fit);
    return () => {
      ro.disconnect();
      letters();
    };
  }, [key]);
  return (
    <div className="lm-suggest" ref={ref} data-shown={shown}>
      {prompts.map((p) => (
        <button key={p.label} type="button" title={p.label} onClick={() => onRun(p)}>
          <span aria-hidden="true">↗</span>
          {p.label}
        </button>
      ))}
    </div>
  );
}

/** What waits for a signature in the project on the stage: its cards and what a track holds. */
export function usePending(project: SpaceSummary | null) {
  const waiting = useMain((s) => s.waiting);
  const local = useSheet((s) => s.local);
  const receipts = useSheet((s) => s.receipts);
  const cards: Card[] = project ? waiting.filter((c) => c.space_id === project.id) : waiting;
  const held = local.filter((i) => !receipts[i.id]);
  return { cards, held, count: cards.length + held.length };
}

/** A card stamped this long before the dock stood is still news: its stamp is the daemon's. */
const FILED_SLACK_MS = 5000;

function SigCard({ project }: { project: SpaceSummary | null }) {
  const { cards, held, count } = usePending(project);
  const open = useSheet((s) => s.open);
  const pulse = useSheet((s) => s.pulse);
  const receipts = useSheet((s) => s.receipts);
  const runs = useSheet((s) => s.runs);
  // What the person signed and the sheet no longer shows: still running, or refused and not yet read.
  const mine = Object.values(runs).filter((r) => r.how === "sign" && (!project || !r.item.space || r.item.space === project.id));
  const refused = mine.find((r) => r.status === "refused" && !r.seen && (cards.some((c) => c.id === r.item.id) || held.some((h) => h.id === r.item.id)));
  const beside = useSheet((s) => s.beside);
  const running = open || beside ? [] : mine.filter((r) => r.status === "running" && r.slow);
  const signing = refused ?? running[0];
  // A card the gate just filed: the card pulses (twice, in dock.css), each time one arrives.
  const [pulsing, setPulsing] = useState(false);
  useEffect(() => {
    if (!pulse) return;
    setPulsing(true);
    const tm = setTimeout(() => setPulsing(false), 2500);
    return () => clearTimeout(tm);
  }, [pulse]);
  // A long title takes two lines (then it is cut, and the tooltip and the sheet keep it whole); the card
  // then sits tighter so it stays inside the dock.
  const titleRef = useRef<HTMLSpanElement>(null);
  const [twoLines, setTwoLines] = useState(false);
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setTwoLines(el.clientHeight > (parseFloat(getComputedStyle(el).lineHeight) || 20) * 1.5);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A card filed while the window is open is said once, politely; it opens nothing and takes no focus.
  const waiting = useMain((s) => s.waiting);
  const since = useRef(Date.now());
  const heard = useRef(new Set<string>());
  const [news, setNews] = useState("");
  useEffect(() => {
    const unheard = waiting.filter((c) => !heard.current.has(c.id));
    unheard.forEach((c) => heard.current.add(c.id));
    const filed = unheard.find((c) => Date.parse(c.created) >= since.current - FILED_SLACK_MS);
    if (filed) setNews(t("sig.announce", { title: titleOf(filed) }));
  }, [waiting]);
  const last = Object.entries(receipts).sort((a, b) => b[1].at.localeCompare(a[1].at))[0];
  const first = held[0] ?? null;
  const card = first ? null : (cards[0] ?? null);
  const title = signing?.item.title ?? first?.title ?? (card ? titleOf(card) : undefined) ?? (last ? t("sig.signed.title") : t("sig.none.title"));
  const meta = refused
    ? refused.why
    : running.length
      ? t("sig.running.meta", { n: running.length })
      : (first?.meta ?? (card ? t("sig.card.meta", { when: clock(card.created) }) : last ? t("sig.signed.meta", { when: clock(last[1].at) }) : t("sig.none.meta")));
  return (
    <div className="lm-sigdock">
      <span className="lm-announce" aria-live="polite" data-lm-announce="">
        {news}
      </span>
      <div className="lm-siglabel" aria-live="polite">
        {refused ? t("sig.refused") : running.length ? t("sig.running") : count ? t("sig.waiting") : t("sig.nothing")}
      </div>
      <button
        type="button"
        className="lm-sigcard"
        data-empty={count || signing ? undefined : ""}
        data-refused={refused ? "" : undefined}
        data-pulse={pulsing ? "" : undefined}
        data-two={twoLines ? "" : undefined}
        aria-expanded={open}
        aria-label={signing ? `${refused ? t("sig.refused") : t("sig.running")}: ${title}. ${meta}` : count ? t("sig.open", { n: count }) : t("sig.open.none")}
        title={`${title}\n${meta}`}
        onClick={() => (open ? closeSheet() : openSheet(signing?.item.id))}
      >
        <span className="lm-lock" aria-hidden="true">
          {Icon.lock}
        </span>
        <span className="lm-sigcard__text">
          <span className="lm-sigcard__t" dir="auto" ref={titleRef}>
            {title}
          </span>
          <span className="lm-sigcard__m" dir="auto">
            {meta}
          </span>
        </span>
        {count ? <span className="lm-sigcard__n">{count}</span> : null}
      </button>
    </div>
  );
}

/** A time of day in the reader's locale. */
export function clock(iso: string): string {
  return clockOf(iso);
}

/** `her`: she stands at the start of the dock (her/Corner.tsx), and what she says in the corner stands beside her; or
 *  she is at home, and only how she is stands there. */
export const Dock = memo(forwardRef<AskHandle, { project: SpaceSummary | null; reply: ReplyPlacement; her?: "corner" | "home" }>(function Dock({ project, reply, her }, handle) {
  const words = reply === "corner" ? <Corner /> : null;
  return (
    <footer className="lm-dock" data-lm-dock="">
      <div className="lm-dock__voice">{her === "corner" ? <HerCorner>{words}</HerCorner> : her ? <How /> : words}</div>
      <Ask ref={handle} project={project} />
      <KeysPanel />
      <SigCard project={project} />
    </footer>
  );
}));
