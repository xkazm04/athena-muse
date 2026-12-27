// The two quiet strips: at the top what is always there (the mark, her ears, the sound, the light, the way out),
// at the foot what can be done instead of answering, and the field for your own words.

import { useEffect, useRef, type FormEvent, type RefObject } from "react";
import { MEETING_TEXT_MAX } from "../../../lib/contract";
import { t, type MessageKey } from "../../locale/t";
import type { Live } from "../types";
import type { EarsAt, Foot as FootView } from "../view";
import type { FootAct } from "../talk/hear";
import { Theta } from "./marks";
import { noFocus, type Part, useLast, useView } from "./part";

const earsWords = (at: EarsAt, percent: number | null): string =>
  at === "open" ? t("meet.ears.open") : at === "coming" ? (percent === null ? t("meet.ears.coming") : t("meet.ears.coming.n", { n: percent })) : t("meet.ears.off");

/** The dot of the open microphone moves with what it hears. */
function Dot({ live, open }: { live: Live | null; open: boolean }) {
  const dot = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = dot.current;
    if (!el || !live || !open) return;
    let frame = 0;
    let was = "";
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const level = live.now().level.toFixed(2);
      if (level !== was) el.style.setProperty("--lm-mt-level", (was = level));
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty("--lm-mt-level");
    };
  }, [live, open]);
  return <i ref={dot} aria-hidden="true" />;
}

export function Top({ view, meeting, live, onLeave }: Part & { live: Live | null; onLeave: () => void }) {
  const ears = useView(view, (v) => v.ears);
  const soundOn = useView(view, (v) => v.soundOn);
  const light = useView(view, (v) => v.light);
  const met = useView(view, (v) => v.met);
  const blueprint = useView(view, (v) => v.blueprint);
  const works = useView(view, (v) => v.works);
  const listening = ears.at === "open" || ears.at === "coming";
  const mark = blueprint ? t("meet.mark.close") : t("meet.mark");
  return (
    <header className="lm-mt-top" data-apart="" data-strip="" onMouseDown={noFocus}>
      <button type="button" className="lm-mt-mark" title={mark} aria-label={mark} aria-pressed={blueprint} disabled={!met} data-on={met ? "" : undefined} onClick={() => meeting?.blueprint()}>
        <Theta />
      </button>
      <nav>
        {ears.at === "never" ? null : (
          <button type="button" className="lm-mt-ear" data-ears={ears.at} aria-pressed={listening} title={listening ? t("meet.ears.title.on") : t("meet.ears.title.off")} onClick={() => meeting?.hands.dot()}>
            <Dot live={live} open={ears.at === "open"} />
            {earsWords(ears.at, ears.percent)}
          </button>
        )}
        <button type="button" aria-pressed={soundOn} onClick={() => meeting?.sound(!soundOn)}>
          {soundOn ? t("meet.sound.on") : t("meet.sound.off")}
        </button>
        <button type="button" onClick={() => meeting?.light()}>
          {t("meet.light", { light: t(`meet.light.${light}` as MessageKey) })}
        </button>
        <button type="button" title={works ? t("meet.rest.title") : t("meet.leave.title")} onClick={onLeave}>
          {works ? t("meet.rest") : t("meet.leave")}
        </button>
      </nav>
    </header>
  );
}

const INVITE: Record<FootView["invite"], MessageKey> = {
  answer: "meet.invite.answer",
  sayOrType: "meet.invite.sayOrType",
  earsComing: "meet.invite.earsComing",
  name: "meet.invite.name",
  wish: "meet.invite.wish",
  about: "meet.invite.about",
  own: "meet.invite.own",
};

export function Foot({ view, meeting, live, field }: Part & { live: Live | null; field: RefObject<HTMLInputElement> }) {
  const { last: foot, on } = useLast(useView(view, (v) => v.foot));
  const ears = useView(view, (v) => v.ears.at);
  const naming = useView(view, (v) => v.naming);
  const send = (e: FormEvent) => {
    e.preventDefault();
    meeting?.hands.send(field.current?.value ?? "");
  };
  const act = (what: FootAct, there: boolean | undefined, words: MessageKey) =>
    there ? (
      <button type="button" disabled={!on} onClick={() => meeting?.act(what)}>
        {t(words)}
      </button>
    ) : null;
  const listening = ears === "open" || ears === "coming";
  return (
    <footer className="lm-mt-foot" data-apart="" data-on={on ? "" : undefined}>
      <div className="lm-mt-foot__start" onMouseDown={noFocus}>
        {foot?.skip ? act("skip", true, "meet.skip") : act("back", foot?.back, "meet.back")}
        {foot?.place ? <span className="lm-mt-foot__place">{t("meet.place", { n: foot.place.n, of: foot.place.of })}</span> : null}
      </div>
      <form className="lm-mt-talk" autoComplete="off" data-ears={ears} data-naming={naming ? "" : undefined} onSubmit={send}>
        {ears === "never" ? null : (
          <button type="button" className="lm-mt-dot" aria-pressed={listening} aria-label={listening ? t("meet.ears.title.on") : t("meet.ears.title.off")} onMouseDown={noFocus} onClick={() => meeting?.hands.dot()}>
            <Dot live={live} open={ears === "open"} />
          </button>
        )}
        <input
          ref={field}
          data-field="say"
          dir="auto"
          disabled={!on}
          maxLength={MEETING_TEXT_MAX}
          placeholder={foot ? t(INVITE[foot.invite]) : ""}
          aria-label={t("meet.field")}
          onInput={(e) => meeting?.hands.typed(e.currentTarget.value)}
          onPaste={(e) => {
            if (meeting?.hands.pasted(e.clipboardData.getData("text/plain"))) e.preventDefault();
          }}
        />
      </form>
      <div className="lm-mt-foot__end" onMouseDown={noFocus}>
        {act("why", foot?.why, "meet.why")}
        {act("decide", foot?.decide, "meet.decide")}
        {act("later", foot?.later, "meet.later")}
      </div>
    </footer>
  );
}
