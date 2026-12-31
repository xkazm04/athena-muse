// The makers, each on a card with its own mark: what is true about it here, one button that does all it needs, and
// its key beside that. Several can be connected, and one of them is the default. A key is handed on as it was typed
// and forgotten here; the page never sees it again.

import { useRef, useState } from "react";
import { t } from "../../locale/t";
import type { Meeting } from "../talk";
import type { Deck, Hanging, HerselfView, KeyView, MakerView } from "../view";
import { stateOf, touch } from "./Cards";
import { Mark } from "./marks";
import { dirFor, nth, useReady } from "./part";

type MakersDeck = Extract<Deck, { kind: "makers" }>;

function KeyField({ its, down, meeting }: { its: KeyView; down: boolean; meeting: Meeting | null }) {
  const field = useRef<HTMLInputElement>(null);
  const [some, setSome] = useState(false);
  // and ready again when one was refused
  useReady(field, down && !its.busy);
  return (
    <form
      className="lm-mt-makers__key"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        const key = field.current?.value.trim() ?? "";
        if (!key || its.busy) return;
        // it leaves the page at the moment it is handed on, whatever becomes of it
        field.current!.value = "";
        setSome(false);
        meeting?.deck({ do: "save", key });
      }}
    >
      <label htmlFor="lm-mt-key">{its.label}</label>
      <input
        ref={field}
        id="lm-mt-key"
        type="password"
        className="lm-mt-need__key"
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        disabled={its.busy}
        aria-describedby="lm-mt-key-note"
        onInput={(e) => setSome(e.currentTarget.value.trim() !== "")}
      />
      <button type="submit" className="lm-mt-go" disabled={its.busy || !some}>
        {t(its.busy ? "meet.maker.key.trying" : "meet.maker.key.try")}
      </button>
      {its.unsure ? (
        <button type="button" className="lm-mt-go" data-plain="" onClick={() => meeting?.deck({ do: "anyway" })}>
          {t("meet.maker.key.anyway")}
        </button>
      ) : null}
      <button type="button" className="lm-mt-link" onClick={() => meeting?.deck({ do: "shut" })}>
        {t("meet.maker.key.shut")}
      </button>
      {its.problem ? (
        <p id="lm-mt-key-note" className="lm-mt-problem" role="alert" dir={dirFor(its.problem)}>
          {its.problem}
        </p>
      ) : (
        <p id="lm-mt-key-note" className="lm-mt-card__sub">
          {its.note}
        </p>
      )}
    </form>
  );
}

function Maker({ maker, i, hanging, meeting }: { maker: MakerView; i: number; hanging: Hanging; meeting: Meeting | null }) {
  const { id, title, sub } = maker;
  return (
    <section
      className="lm-mt-card lm-mt-maker"
      style={nth(i)}
      aria-label={title}
      {...stateOf(hanging, id)}
      data-on={maker.on ? "" : undefined}
      data-main={maker.main ? "" : undefined}
      data-pick={maker.suggested ? "" : undefined}
      data-asked={maker.asked ? "" : undefined}
      data-closed={maker.closed ? "" : undefined}
      {...touch(meeting, id)}
    >
      <header className="lm-mt-maker__head">
        <span className="lm-mt-card__mark" data-kind="mark">
          <Mark id={maker.mark} />
        </span>
        <h2 className="lm-mt-card__title">{title}</h2>
        {maker.main || maker.suggested ? <span className="lm-mt-maker__badge">{t(maker.main ? "meet.maker.default" : "meet.pick")}</span> : null}
      </header>
      <p className="lm-mt-maker__sub" role="status" dir={dirFor(sub)}>
        {maker.on ? <i aria-hidden="true" /> : null}
        {sub}
      </p>
      <div className="lm-mt-does">
        {maker.does ? (
          <button type="button" className="lm-mt-go" data-plain={maker.on ? "" : undefined} disabled={maker.busy} onClick={() => meeting?.press(id)}>
            {maker.busy ? t("meet.maker.asking") : maker.does}
          </button>
        ) : null}
        {maker.beside ? (
          <button type="button" className="lm-mt-link" aria-pressed={maker.asked} onClick={() => meeting?.deck({ do: "beside", maker: id })}>
            {maker.beside}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** She draws herself, once: what is known of the price stands beside the button that asks for it. */
function Herself({ its, meeting }: { its: HerselfView; meeting: Meeting | null }) {
  const words = its.problem || its.says;
  return (
    <div className="lm-mt-makers__self">
      <button type="button" className="lm-mt-go" data-card="self" disabled={!its.ready} aria-describedby="lm-mt-self-says" onClick={() => meeting?.deck({ do: "self" })}>
        {its.does}
      </button>
      <p id="lm-mt-self-says" className={its.problem ? "lm-mt-problem" : "lm-mt-card__sub"} role="status" dir={dirFor(words)}>
        {words}
      </p>
    </div>
  );
}

export function Makers({ deck, hanging, meeting }: { deck: MakersDeck; hanging: Hanging; meeting: Meeting | null }) {
  return (
    <div className="lm-mt-makers" data-wide={deck.herself !== undefined ? "" : undefined}>
      <div className="lm-mt-makers__row">
        {deck.makers.map((maker, i) => (
          <Maker key={maker.id} maker={maker} i={i} hanging={hanging} meeting={meeting} />
        ))}
      </div>
      <div className="lm-mt-card lm-mt-makers__foot" style={nth(deck.makers.length)} hidden={!deck.key && !deck.more.length && !deck.go}>
        {deck.key ? (
          <KeyField key={deck.key.maker} its={deck.key} down={hanging.at === "down"} meeting={meeting} />
        ) : (
          <>
            {deck.herself ? <Herself its={deck.herself} meeting={meeting} /> : null}
            <div className="lm-mt-makers__more" role="group" aria-label={t("meet.maker.more")} hidden={!deck.more.length}>
              {deck.more.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="lm-mt-more"
                  {...stateOf(hanging, c.id)}
                  data-pick={c.suggested ? "" : undefined}
                  data-closed={c.closed ? "" : undefined}
                  onClick={() => meeting?.press(c.id)}
                  {...touch(meeting, c.id)}
                >
                  {c.mark ? <Mark id={c.mark} /> : null}
                  <span>{c.title}</span>
                  <small dir={dirFor(c.sub)}>{c.sub}</small>
                </button>
              ))}
            </div>
            {deck.go ? (
              <button type="button" className="lm-mt-go" data-first="" onClick={() => meeting?.deck({ do: "on" })}>
                {deck.go}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
