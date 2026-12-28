// What she says at home (ADR 0117): a sheet that hangs from the line under her, in place of what hangs there. What the
// person typed here went into their one conversation (ADR 0119), so its exchange stands here whole: what it was about,
// what she did, and what she offers to begin. A line she says first, with check-ins on, hangs here too. All of it stays
// until it is put away; what she answers in a project waits in that project.

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { typingIn } from "../../ui/keys";
import { t } from "../locale/t";
import { Exchange } from "../partner/Exchange";
import { useTalk } from "../partner/live";
import { saidOf, type Said } from "../partner/model";
import { loadTalk, usePartner } from "../partner/store";
import { Announced, Blocked, useVisits } from "../partner/Thread";
import { writeAsk } from "../shell/state";
import { VoiceSlot } from "../shell/Voice";
import { hasStood, threadShows, useAway, useVoice } from "../shell/words";
import { useReading } from "../voice/readout";
import { useHomeKind } from "./kind";
import { talkRead } from "./store";

/** The last of each that was put away, or left behind when home was left: a line for the window, a question and its
 *  reply, and a line she said first. */
interface PutAway {
  seq: number;
  talk: number;
  first: string | null;
}
const usePutAway = create<PutAway>()(() => ({ seq: 0, talk: 0, first: null }));

/** What was read: here, or on another page, where it stood whole (`read` says of which). One she is still writing goes on
 *  with the person, and what they have not seen whole anywhere hangs here when they are back. */
const leaveRead = (read: (voice: number) => boolean) => {
  const { talk } = useTalk.getState();
  const { speaking, seq } = useVoice.getState();
  if (!speaking && read(seq)) usePutAway.setState({ seq });
  if (talk && !talk.running && read(talk.voice)) usePutAway.setState({ talk: talk.n });
};
const putAway = () => usePutAway.setState({ seq: useVoice.getState().seq, talk: useTalk.getState().talk?.n ?? 0, first: usePartner.getState().first });
/** What is typed next goes into the box: the keyboard goes there from the cross, and from whatever goes with the reply. */
const putAwayFor = () => {
  putAway();
  writeAsk();
};

export interface Here {
  /** The conversation as far as it is known. */
  all: Said[];
  /** What of it hangs from the line now: their last question here with her reply, and what she said first after it. */
  shown: Said[];
  /** A line of hers that is no part of it. */
  line: boolean;
}

/** Her words that belong here, and were not put away. */
export function useReplyHere(): Here {
  const turns = usePartner((s) => s.turns);
  const first = usePartner((s) => s.first);
  const talk = useTalk((s) => s.talk);
  const gone = usePutAway();
  const away = useAway();
  const some = useVoice((s) => s.full !== "" || s.you !== null);
  const seq = useVoice((s) => s.seq);
  useEffect(() => void loadTalk(), []);
  useVisits();
  // the exchange stands here, so the voice shows no second copy of it anywhere
  useLayoutEffect(() => {
    threadShows(true);
    return () => threadShows(false, ["making", "reading"].includes(useReading.getState().phase));
  }, []);
  // what was said on another page before is not said again here
  useEffect(() => {
    leaveRead(hasStood);
    return () => leaveRead(() => true);
  }, []);

  const all = useMemo(() => saidOf(turns, talk), [turns, talk]);
  const asked = talk && talk.n !== gone.talk ? all.findIndex((x) => x.live === talk || (talk.turnId !== null && x.key === talk.turnId)) : -1;
  const spoke = first !== null && first !== gone.first ? all.findIndex((x) => x.key === first) : -1;
  const shown = [asked, spoke > asked ? spoke : -1].flatMap((i) => all[i] ?? []);
  return { all, shown, line: some && !away && seq !== gone.seq };
}

export function Reply({ shown }: Pick<Here, "shown">) {
  // put away or left, it was read: it is no news on Home any more
  const sheet = useRef<HTMLElement>(null);
  const talked = shown.length > 0;
  useEffect(() => (talked ? talkRead : undefined), [talked]);
  // Escape puts it away, once the keyboard's owner (shell/keys.ts) has stepped back nothing
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || typingIn(e.target)) return;
      if (sheet.current?.contains(document.activeElement)) putAwayFor();
      else putAway();
    };
    addEventListener("keydown", down);
    return () => removeEventListener("keydown", down);
  }, []);
  return (
    <section ref={sheet} className="lm-hreply" aria-label={t("voice.bubble")}>
      {shown.length ? (
        <>
          <Blocked />
          <ol className="lm-tk__list">
            {shown.map((x) => (
              <Exchange key={x.key} x={x} last={x.asked !== null} newDay={false} />
            ))}
          </ol>
          <button type="button" className="lm-link lm-hreply__all" onClick={() => useHomeKind.getState().choose("panels")}>
            {t("home.talk.all")}
          </button>
        </>
      ) : (
        <VoiceSlot />
      )}
      <button type="button" className="lm-hreply__x" aria-label={t("voice.hide")} title={t("voice.hide.title")} onClick={putAwayFor}>
        <i aria-hidden="true" />
      </button>
    </section>
  );
}

/** Says a reply to a screen reader once it is whole, also one that is put away already. */
export function Told({ all }: Pick<Here, "all">) {
  const ready = usePartner((s) => s.load === "ready");
  return <Announced said={all} ready={ready} />;
}
