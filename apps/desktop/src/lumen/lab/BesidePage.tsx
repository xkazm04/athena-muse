// The tool the thing is built with, beside the design (ADR 0204): which game it is, and then what the two do not both say.
// Neither is written over. What the tool has right Athena brings into the map, with all it changes there; what the map
// has right goes there as a proposal, which the person reads here first and confirms there.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { Lab, LabBeside, LabFact, LabGames } from "../../lib/contract";
import { stampOf } from "../locale/format";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { sidesOf, unread } from "./beside";
import type { Room } from "./room";
import { calledOf } from "./model";
import { LIST_STEPS, Page } from "./Page";
import { besides, bringFrom, gamesBeside, useLab } from "./store";
import { troubleWords } from "./words";
import "./views/names.css";
import "./beside.css";

interface BesidePageProps {
  lab: Lab;
  room: Room | null;
  turn: string;
  onInto: (id: string) => void;
  onOut: () => void;
  outWords?: string;
}

export function BesidePage(props: BesidePageProps): ReactNode {
  const { lab } = props;
  return lab.beside ? <Both {...props} beside={lab.beside} /> : <Choose {...props} />;
}

function Choose({ lab, room, turn, onOut, outWords }: BesidePageProps) {
  const [found, setFound] = useState<LabGames | null>(null);
  const [none, setNone] = useState("");
  const [address, setAddress] = useState("");
  const look = async (at?: string) => {
    setNone("");
    const answer = await gamesBeside(at);
    if (typeof answer === "string") return setNone(answer);
    setFound(answer);
    setAddress(answer.address);
  };
  useEffect(() => void look(), []);
  return (
    <Page label={t("lab.beside")} kind="list" steps={LIST_STEPS} room={room} says={`${lab.rev}:${turn}:${found?.games.length}:${none}`} out={outWords ?? t("lab.out")} onOut={onOut}>
      <header className="lm-lab-page__head">
        <h2 className="lm-lab-page__name">{t("lab.beside")}</h2>
      </header>
      <div className="lm-lab-texts lm-names">
        <p className="lm-beside__lead">{t("lab.beside.lead")}</p>
        {found?.games.length ? (
          <ul className="lm-lab-texts__list" role="list">
            {found.games.map((g) => (
              <li key={g.id} className="lm-names__row">
                <button type="button" className="lm-lab-text" onClick={() => void besides({ do: "connect", address: found.address, game: g.id })}>
                  <span className="lm-lab-text__name" dir="auto">
                    {g.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {none ? <p role="alert">{none}</p> : null}
        <form
          className="lm-beside__at"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void look(address);
          }}
        >
          <label>
            {t("lab.beside.at")}
            <input dir="ltr" value={address} placeholder={HERE} onChange={(e) => setAddress(e.target.value)} />
          </label>
          <button type="submit" className="lm-link">
            {t("lab.beside.look")}
          </button>
        </form>
      </div>
    </Page>
  );
}

function Both({ lab, beside, room, turn, onInto, onOut, outWords }: BesidePageProps & { beside: LabBeside }) {
  const { tool } = beside;
  const { apart, missing, fresh, same, open } = sidesOf(beside);
  const [writes, setWrites] = useState<string | null>(null);
  const reads = lab.doing.some((d) => d.what === "beside");
  const saying = useLab((s) => !!s.saying);
  const toRead = unread(beside);
  const trouble = beside.trouble ? said(beside.trouble, beside.trouble_code) : !reads && lab.trouble?.what === "beside" ? troubleWords(lab.trouble) : "";
  const bring = (f: LabFact) => {
    // what she would change is shown on the map
    onOut();
    void bringFrom(f, t("lab.beside.brings", { tool, name: f.name }));
  };
  const row = (f: LabFact) => (
    <li key={f.key} className="lm-names__row lm-beside__row">
      <p className="lm-beside__name">
        <b dir="auto">{f.name}</b>
        {f.fails?.length || f.state !== "proposed" ? <small className="lm-lab-tag">{f.fails?.length ? t("lab.beside.fails") : t(`lab.beside.is.${f.state}`)}</small> : null}
      </p>
      <p className="lm-beside__says" dir="auto">
        {f.says ?? (f.stands === "missing" ? "" : t(f.stands === "ours" ? "lab.beside.ours" : f.stands === "theirs" ? "lab.beside.theirs" : "lab.beside.both", { tool }))}
      </p>
      <Long head={f.was ? t("lab.beside.now", { tool }) : tool} text={f.words} />
      {f.was ? <Long head={t("lab.says.walk.before")} text={f.was} /> : null}
      {f.points.length ? (
        <p className="lm-beside__places">
          <small>{t("lab.beside.here")}</small>{" "}
          {f.points.map((id) => (
            <button key={id} type="button" className="lm-link" dir="auto" onClick={() => onInto(id)}>
              {calledOf(lab, id)}
            </button>
          ))}
        </p>
      ) : null}
      {writes === f.key ? (
        <Propose fact={f} tool={tool} onLeave={() => setWrites(null)} />
      ) : (
        <span className="lm-names__acts">
          <button type="button" className="lm-link" data-main="" disabled={saying} onClick={() => bring(f)}>
            {f.stands === "missing" ? t("lab.beside.bring") : t("lab.beside.right.there", { tool })}
          </button>
          {f.stands === "missing" ? null : (
            <button type="button" className="lm-link" onClick={() => setWrites(f.key)}>
              {t("lab.beside.right.here")}
            </button>
          )}
          <button type="button" className="lm-link" onClick={() => void besides({ do: "fits", keys: [f.key] })}>
            {t(f.stands === "missing" ? "lab.beside.fits.not" : "lab.beside.fits")}
          </button>
        </span>
      )}
    </li>
  );
  const group = (title: string, of: LabFact[]) =>
    of.length ? (
      <>
        <h3 className="lm-lab-texts__group">
          {title} <small>{of.length}</small>
        </h3>
        <ul className="lm-lab-texts__list" role="list">
          {of.map(row)}
        </ul>
      </>
    ) : null;
  return (
    <Page
      label={t("lab.beside.of", { tool })}
      kind="list"
      steps={LIST_STEPS}
      room={room}
      says={`${lab.rev}:${turn}:${beside.at}:${reads}:${apart.length}:${missing.length}:${fresh.length}:${writes}:${trouble}`}
      out={outWords ?? t("lab.out")}
      onOut={onOut}
      acts={
        <button type="button" className="lm-link" title={t("lab.beside.leave.title", { tool })} onClick={() => void besides({ do: "leave" })}>
          {t("lab.beside.leave", { tool })}
        </button>
      }
    >
      <header className="lm-lab-page__head">
        <h2 className="lm-lab-page__name" dir="auto">
          {t("lab.beside.of", { tool })}
        </h2>
        {reads ? (
          <span role="status">
            <i className="lm-lab-wait__dot" aria-hidden="true" /> {t("lab.doing.beside")}
          </span>
        ) : toRead ? (
          <button type="button" className="lm-btn" onClick={() => void besides({ do: "compare" })}>
            {t("lab.beside.compare", { n: toRead })}
          </button>
        ) : null}
      </header>
      <div className="lm-lab-texts lm-names lm-beside">
        <p className="lm-beside__lead" dir="auto">
          {t("lab.beside.sum", { title: beside.title, same: same.length, open: open.length, at: stampOf(beside.at) })}
        </p>
        {trouble ? <p role="alert">{trouble}</p> : null}
        {group(t("lab.beside.apart"), apart)}
        {group(t("lab.beside.missing"), missing)}
        {fresh.length ? (
          <>
            <h3 className="lm-lab-texts__group">
              {t("lab.beside.new")} <small>{fresh.length}</small>
            </h3>
            <p className="lm-beside__new" dir="auto">
              {fresh.map((f) => f.name).join(" · ")}
            </p>
          </>
        ) : null}
        {apart.length + missing.length + fresh.length ? null : <p className="lm-lab-none">{t("lab.beside.none")}</p>}
      </div>
    </Page>
  );
}

/** Where PoF stands when nobody moved it. */
const HERE = "http://127.0.0.1:3001";
/** Its decisions are long, and one looks for the one that matters: the first lines stand there, a press shows all. */
function Long({ head, text }: { head: string; text: string }) {
  const [all, setAll] = useState(false);
  return (
    <button type="button" className="lm-beside__words" dir="auto" data-all={all || undefined} aria-expanded={all} onClick={() => setAll(!all)}>
      <small>{head}</small> {text}
    </button>
  );
}

/** What the tool's decision would say, as she wrote it, to read and change before it goes there. */
function Propose({ fact, tool, onLeave }: { fact: LabFact; tool: string; onLeave: () => void }) {
  const [words, setWords] = useState(fact.words_here ?? fact.words);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (words.trim() && (await besides({ do: "propose", keys: [fact.key], words }))) onLeave();
  };
  return (
    <form
      className="lm-names__reword"
      onSubmit={(e) => void send(e)}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        onLeave();
      }}
    >
      <textarea ref={ref} dir="auto" rows={5} maxLength={1200} value={words} aria-label={t("lab.beside.words", { tool, name: fact.name })} onChange={(e) => setWords(e.target.value)} />
      <button type="submit" className="lm-link" data-main="" disabled={!words.trim()}>
        {t("lab.beside.propose", { tool })}
      </button>
      <button type="button" className="lm-link" onClick={onLeave}>
        {t("lab.list.stay")}
      </button>
      <small>{t("lab.beside.propose.about", { tool })}</small>
    </form>
  );
}
