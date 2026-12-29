// All the person's projects at once (ADR 0189): the folder they lie in, her look over it, and the one list to
// check, in the three groups she proposes. What is ticked is what she looks after once it is signed.

import { useEffect, useMemo, useState } from "react";
import { MANY_GOING_DAYS, type Many, type ManyLeft, type ManyProject } from "../../lib/contract";
import { t } from "../locale/t";
import { Refusal } from "../places/parts";
import { usePrompts, useStageHead } from "../shell/api";
import { change, forget, lookOver, stopLooking, useManyRead } from "./data";
import { First } from "./First";
import { Page } from "./Page";
import { Row } from "./Row";
import { Sign } from "./Sign";
import { Where } from "./Where";
import { GROUPS, lastOf, mayTake } from "./words";

export function ManyPlace() {
  const { many, problem, refusal } = useManyRead();
  const [other, setOther] = useState(false); // another folder is being named
  // where the person is: what she looks after, once there is any; the list; or the paper under it
  const [at, setAt] = useState<"where" | "list" | "paper">("where");
  const listed = many?.state === "ready" && !other;
  const where = at === "where" && !other && many?.state !== "looking" ? many?.round : undefined;
  const ticked = many?.projects.filter((p) => p.ticked && !p.space_id).length ?? 0;
  const head = useMemo(
    () => ({
      kicker: [t("brand.name"), t("places.projects")],
      title: where ? t("many.where.title") : listed && at === "paper" ? t("many.go", { n: ticked }) : listed ? t("many.title", { n: many.projects.length, folder: lastOf(many.folder ?? "") }) : t(many?.state === "looking" ? "many.looking.title" : "many.first.ask"),
    }),
    [listed, many, where, at, ticked],
  );
  useStageHead(head);
  usePrompts(null);

  if (!many) return <Page>{problem ? <Refusal text={problem} /> : <p className="lm-pl-meta">{t("many.reading")}</p>}</Page>;
  if (many.state === "looking") return <Looking many={many} />;
  if (where) return <Where round={where} onList={() => setAt("list")} />;
  if (!listed)
    return (
      <Page>
        <First near={many.near} away={many.away} reason={many.state === "problem" ? many.reason : ""} then={() => setOther(false)} />
      </Page>
    );
  if (at === "paper") return <Sign onBack={() => setAt("list")} onSigned={() => setAt("where")} />;
  return <List many={many} refusal={refusal} onOther={() => setOther(true)} onGo={() => setAt("paper")} onWhere={many.round ? () => setAt("where") : undefined} />;
}

function Looking({ many }: { many: Many }) {
  const [seen, of] = [many.seen ?? 0, many.of ?? 0];
  return (
    <Page>
      <div className="lm-mn-ask" role="status">
        <p className="lm-pl-line">{of ? t("many.looking.n", { seen, of }) : t("many.looking.first")}</p>
        <progress className="lm-mn-bar" value={of ? seen : undefined} max={of || 1} aria-label={t("many.looking.title")} />
        {many.slow ? <p className="lm-pl-meta">{t("many.looking.slow")}</p> : null}
        <button type="button" className="lm-btn" onClick={() => void stopLooking()}>
          {t("many.looking.stop")}
        </button>
      </div>
    </Page>
  );
}

/** The list. `onGo` goes on to the signature with what is ticked. */
export function List({ many, refusal, onOther, onGo, onWhere }: { many: Many; refusal: string; onOther: () => void; onGo?: () => void; onWhere?: () => void }) {
  const [asked, setAsked] = useState<string | null>(null);
  const joining = many.projects.find((p) => p.id === asked) ?? null;
  const ticked = many.projects.filter((p) => p.ticked && !p.space_id).length;
  const join = (p: ManyProject) => {
    if (!joining) return setAsked(p.id);
    setAsked(null);
    void change({ act: "join", ids: [joining.id, p.id] });
  };
  useEffect(() => {
    if (!joining) return;
    const leave = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation(); // before the shell's own Escape, which would leave the page
      setAsked(null);
    };
    window.addEventListener("keydown", leave, true);
    return () => window.removeEventListener("keydown", leave, true);
  }, [joining]);
  return (
    <Page>
      <div className="lm-mn-lead" data-asks={joining ? "" : undefined}>
        <p className="lm-pl-line" role="status">
          {joining ? t("many.join.ask", { name: joining.name }) : many.projects.length ? t("many.lead", { n: ticked }) : t("many.empty")}
        </p>
        {joining ? (
          <button type="button" className="lm-btn" onClick={() => setAsked(null)}>
            {t("many.join.leave")}
          </button>
        ) : onGo && ticked ? (
          <button type="button" className="lm-btn" data-primary="" onClick={onGo}>
            {t("many.go", { n: ticked })}
          </button>
        ) : null}
        {onWhere && !joining ? (
          <button type="button" className="lm-link" onClick={onWhere}>
            {t("many.where.back")}
          </button>
        ) : null}
        <Refusal text={refusal} />
      </div>
      {GROUPS.map((g) => {
        const own = many.projects.filter((p) => p.group === g);
        return (
          <section key={g} className="lm-mn-group" data-group={g} aria-labelledby={`lm-mn-${g}`}>
            <header>
              <h2 id={`lm-mn-${g}`}>
                {t(`many.group.${g}`)} <span>{own.length}</span>
                {g === "done" ? <i>{t("many.guess")}</i> : null}
              </h2>
              <p className="lm-pl-meta">{t(`many.group.${g}.why`, { n: MANY_GOING_DAYS })}</p>
            </header>
            {own.length ? (
              <ul className="lm-mn-rows">
                {own.map((p) => (
                  <Row key={p.id} project={p} joining={joining} onJoin={join} />
                ))}
              </ul>
            ) : (
              <p className="lm-pl-meta">{t("many.group.none")}</p>
            )}
            {g === "done" ? <LeftOut many={many} onOther={onOther} /> : null}
          </section>
        );
      })}
    </Page>
  );
}

/** What is not in the list, a line for each reason; pressed, it says which, and each can be taken in. */
function LeftOut({ many, onOther }: { many: Many; onOther: () => void }) {
  return (
    <div className="lm-mn-left">
      {many.left.length || many.files ? <h3>{t("many.left")}</h3> : null}
      {many.left.map((left) => (
        <details key={left.kind}>
          <summary>{t(`many.left.${left.kind}`, { n: left.n })}</summary>
          <Names left={left} />
        </details>
      ))}
      {many.files ? <p>{t("many.left.files", { n: many.files })}</p> : null}
      <div className="lm-mn-ends">
        <button type="button" className="lm-link" onClick={() => void lookOver(many.folder ?? "")}>
          {t("many.again")}
        </button>
        <button type="button" className="lm-link" onClick={onOther}>
          {t("many.other")}
        </button>
        <button type="button" className="lm-link" onClick={() => void forget()}>
          {t("many.forget")}
        </button>
      </div>
    </div>
  );
}

function Names({ left }: { left: ManyLeft }) {
  const more = left.n - left.names.length;
  return (
    <ul>
      {left.names.map((x) => (
        <li key={x.folder}>
          <span title={x.folder}>
            <bdi>{x.name}</bdi>
            {x.by ? <small>{t("many.by", { name: x.by })}</small> : null}
          </span>
          {x.by ? (
            <button type="button" className="lm-link" aria-label={t("many.mine.of", { name: x.by })} onClick={() => void change({ act: "mine", folder: x.folder })}>
              {t("many.mine")}
            </button>
          ) : null}
          {mayTake(left) ? (
            <button type="button" className="lm-link" aria-label={t("many.take.of", { name: x.name })} onClick={() => void change({ act: "take", folder: x.folder })}>
              {t("many.take")}
            </button>
          ) : null}
        </li>
      ))}
      {more > 0 ? <li>{t("many.left.more", { n: more })}</li> : null}
    </ul>
  );
}
