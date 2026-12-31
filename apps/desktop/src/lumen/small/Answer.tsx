// Her answer in the small window: its beginning, at most about six lines, and the way to all of it. What it was about
// stands beside it and is changed there, for nobody was asked before.

import { useLayoutEffect, useRef, useState } from "react";
import type { Focus, SpaceSummary } from "../../lib/contract";
import { byUse, isClosed } from "../../lib/spaces";
import { openInMain } from "../../lib/windows";
import { Prose } from "../../ui/Prose";
import { titleOf } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { plainOf } from "../partner/exchanges";
import type { Talk } from "../partner/live";
import { runTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import { sayAbout, useSmall } from "./store";

export function Answer({ talk }: { talk: Talk }) {
  const { parts, running, why, byYou, lost, simulated } = talk;
  const doing = useVoice((s) => s.doing);
  const words = parts.flatMap((p) => (p.kind === "text" && p.text.trim() ? [p] : []));
  const cards = [...new Set(parts.flatMap((p) => (p.kind === "card" ? [p.id] : [])))];
  const begin = parts.find((p) => p.kind === "begin");
  const shown = parts.some((p) => p.kind === "blocks");
  const box = useRef<HTMLDivElement>(null);
  const long = useIsLong(box, words);
  return (
    <div className="lm-small__under">
      {words.length ? (
        // her words read in their own direction, whatever language the window is in
        <div ref={box} className="lm-small__words" data-long={long || undefined} dir="auto">
          {words.map((p, i) => (
            <Prose key={i} text={p.text} live={running && i === words.length - 1} marks={p.marks} className="lm-tk-prose" />
          ))}
        </div>
      ) : running ? (
        <p className="lm-small__note">{doing || t("partner.writing")}</p>
      ) : null}
      {cards.map((id) => (
        <Filed key={id} id={id} />
      ))}
      {shown ? <p className="lm-small__note">{t("small.shown")}</p> : null}
      {begin?.kind === "begin" ? <p className="lm-small__note">{t(begin.what === "page" ? "partner.begin.page.line" : "partner.begin.project.line", { text: begin.text })}</p> : null}
      {why ? (
        <p className="lm-small__why" role={byYou ? undefined : "alert"}>
          {why}
        </p>
      ) : null}
      <div className="lm-small__ways">
        <About talk={talk} />
        {simulated ? <span className="lm-small__sim">{t("voice.simulated")}</span> : null}
        {lost ? (
          <button type="button" onClick={lost}>
            {t("ask.lost.retry")}
          </button>
        ) : why && !running ? (
          <button type="button" onClick={() => void runTurn(talk.asked)}>
            {t("partner.again")}
          </button>
        ) : null}
        <button type="button" onClick={() => void openInMain({ talk: true })}>
          {t("small.open")}
        </button>
      </div>
      <span className="lm-small__heard" aria-live="polite">
        {running ? "" : words.map((p) => plainOf(p.text)).join("\n")}
      </span>
    </div>
  );
}

/** Whether there is more of it than is shown. */
function useIsLong(box: React.RefObject<HTMLElement>, words: unknown): boolean {
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    const look = () => setLong(!!el && el.scrollHeight > el.clientHeight + 1);
    look();
    if (!el || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => seen.disconnect();
  }, [box, words]);
  return long;
}

/** A card she filed on the way: read and signed in the main window. */
function Filed({ id }: { id: string }) {
  const card = useSmall((s) => s.cards[id]);
  if (!card) return null;
  if (card.state !== "waiting")
    return (
      <p className="lm-small__note">
        <bdi>{titleOf(card)}</bdi> · {t(`partner.card.${card.state}`)}
      </p>
    );
  return (
    <div className="lm-small__filed">
      <p>
        <b dir="auto">{titleOf(card)}</b>
        <small>{t("partner.card.waiting")}</small>
      </p>
      <button type="button" className="lm-small__look" onClick={() => void openInMain({ thing: { kind: "card", space_id: card.space_id, ref: id } })}>
        {t("small.look")}
      </button>
    </div>
  );
}

const KINDS: Record<Focus["kind"], MessageKey> = {
  free: "partner.about.free",
  projects: "partner.about.projects",
  project: "partner.about.project",
  new: "partner.about.new",
};
/** So many projects are offered, those used last; the rest are chosen in the window. */
const OFFERED = 5;

/** What she took it to be about, and another press what it was. */
function About({ talk: { focus, turnId, running } }: { talk: Talk }) {
  const [open, setOpen] = useState(false);
  const spaces = useSmall((s) => s.spaces);
  const moving = useSmall((s) => s.moving);
  const refused = useSmall((s) => s.unmoved);
  const now = moving ?? focus;
  if (running || !turnId) return null;
  const nameOf = (f: Focus | undefined, of?: SpaceSummary) => of?.name ?? t(f ? KINDS[f.kind] : "partner.about.none");
  const what = nameOf(now, now?.kind === "project" ? spaces.find((s) => s.id === now.space_id) : undefined);
  const projects = spaces.filter((s) => !isClosed(s) && s.partner_sight === undefined).sort(byUse);
  const choices: [Focus, SpaceSummary?][] = [[{ kind: "free" }], [{ kind: "projects" }], [{ kind: "new" }], ...projects.slice(0, OFFERED).map((s): [Focus, SpaceSummary] => [{ kind: "project", space_id: s.id }, s])];
  return (
    <>
      <button type="button" className="lm-small__about" aria-expanded={open} disabled={!!moving} aria-label={t("partner.about.change", { what })} title={t("partner.about.change", { what })} onClick={() => setOpen((o) => !o)}>
        <bdi>{what}</bdi>
      </button>
      {open ? (
        <div
          ref={(el) => el?.scrollIntoView?.({ block: "nearest" })}
          className="lm-small__choices"
          role="group"
          aria-label={t("partner.about.ask")}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            setOpen(false);
          }}
        >
          {choices.map(([f, of]) => (
            <button
              key={of?.id ?? f.kind}
              type="button"
              aria-pressed={now?.kind === f.kind && now.space_id === f.space_id}
              onClick={() => {
                setOpen(false);
                void sayAbout(turnId, f);
              }}
            >
              <bdi>{nameOf(f, of)}</bdi>
            </button>
          ))}
        </div>
      ) : null}
      {refused ? <span role="alert">{refused}</span> : null}
    </>
  );
}
