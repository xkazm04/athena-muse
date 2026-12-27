// What an exchange was about, as a chip: just talking, all projects, one project with its colour, something
// new, or, when she was not sure, between the two of them. Pressed, it asks and the person's word stands
// (ADR NEXT-pa). While her reply is written the chip only says what she took it to be.

import { useLayoutEffect, useRef } from "react";
import type { Focus, SpaceSummary } from "../../lib/contract";
import { byUse, isClosed, useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { Hue, Refusal } from "../places/parts";
import { useKeepFocus } from "../shell/parts";
import { closePop, usePop } from "../shell/state";
import { sameFocus } from "./model";
import { askAbout, sayAbout, usePartner } from "./store";

const KINDS: Record<Focus["kind"], MessageKey> = {
  free: "partner.about.free",
  projects: "partner.about.projects",
  project: "partner.about.project",
  new: "partner.about.new",
};

export interface AboutProps {
  /** Her reply's id; null while the reply has none yet. */
  replyId: string | null;
  focus: Focus | undefined;
  running: boolean;
  /** The chip at the head of the thread, for the exchange the talk stands at. */
  head?: boolean;
  /** The same as the exchange before: it stands back until it is pointed at or has the focus. */
  same?: boolean;
}

export function About({ replyId, focus, running, head = false, same = false }: AboutProps) {
  const at = head ? "head" : (replyId ?? "");
  const moving = usePartner((s) => (replyId ? s.moving[replyId] : undefined));
  const here = usePartner((s) => s.asking) === at;
  // the same exchange may have a chip at the head too: what was refused is said beside the one that was pressed
  const refused = usePartner((s) => (here && replyId ? (s.refused[replyId] ?? "") : ""));
  const open = usePop((s) => s.open === "about") && here;
  const now = moving ?? focus;
  const project = useMain((s) => (now?.kind === "project" ? s.spaces.find((x) => x.id === now.space_id) : undefined));
  const what = project?.name ?? t(now ? KINDS[now.kind] : "partner.about.none");
  const still = running || !replyId || !!moving;
  const label = t(still ? "partner.about.running" : "partner.about.change", { what });
  return (
    <div className="lm-popwrap lm-tk-about" data-same={same && !open && !refused ? "" : undefined}>
      <span className="lm-tk-about__row">
        <button
          type="button"
          className="lm-tk-chip"
          data-kind={now?.kind ?? "none"}
          aria-expanded={open}
          aria-disabled={still || undefined}
          aria-label={label}
          title={label}
          onClick={() => !still && askAbout(at)}
        >
          {project ? <Hue hue={project.hue} /> : null}
          <bdi>{what}</bdi>
        </button>
        <Refusal text={refused} />
      </span>
      {open && replyId ? <Choices replyId={replyId} now={now} /> : null}
    </div>
  );
}

/** The four, one of them any project open to her. */
function Choices({ replyId, now }: { replyId: string; now: Focus | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const spaces = useMain((s) => s.spaces);
  useKeepFocus(ref, true);
  useLayoutEffect(() => void ref.current?.scrollIntoView?.({ block: "nearest" }), []);
  const open = spaces.filter((s) => !isClosed(s) && s.partner_sight === undefined).sort(byUse);
  const pick = (focus: Focus) => {
    closePop();
    void sayAbout(replyId, focus);
  };
  const choice = (focus: Focus, project?: SpaceSummary) => (
    <button key={project?.id ?? focus.kind} type="button" className="lm-tk-choice" aria-pressed={sameFocus(now, focus)} onClick={() => pick(focus)}>
      {project ? <Hue hue={project.hue} /> : null}
      <bdi>{project?.name ?? t(KINDS[focus.kind])}</bdi>
    </button>
  );
  return (
    <div ref={ref} className="lm-tk-choices" role="dialog" aria-label={t("partner.about.ask")} tabIndex={-1} data-lm-pop="about">
      <b>{t("partner.about.ask")}</b>
      <div className="lm-tk-choices__list">
        {choice({ kind: "free" })}
        {choice({ kind: "projects" })}
        {choice({ kind: "new" })}
        {open.map((s) => choice({ kind: "project", space_id: s.id }, s))}
      </div>
      <small>{t("partner.about.hint")}</small>
    </div>
  );
}
