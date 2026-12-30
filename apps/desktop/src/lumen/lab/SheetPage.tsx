// The page she writes when the person asks for it (ADR 0190), over the canvas as every other page: what it all comes to,
// then its parts, each set as what it is. The steps have their days in a column, the sums stand as a small account with
// their figures marked, what nobody has looked at has a box to tick on paper, and what would show that it is wrong stands
// apart. It is hers as she wrote it: nothing of it is changed here.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Lab, LabSheet, LabSheetPart } from "../../lib/contract";
import { heldTogether, stampOf } from "../locale/format";
import { t } from "../locale/t";
import type { Room } from "./room";
import { Page, readingIn } from "./Page";
import { figuresIn, markdownOf, stepOf } from "./sheet";
import { useLab, writePage } from "./store";
import { Wait } from "./Wait";
import { doingWords, troubleWords } from "./words";

/** Px of the page's width from which its headings stand beside what they are about. */
const BESIDE = 760;

interface SheetPageProps {
  lab: Lab;
  room: Room | null;
  turn: string;
  /** The app's smallest letters, in px. */
  floor: number;
  onOut: () => void;
  outWords?: string;
}

export function SheetPage({ lab, room, turn, floor, onOut, outWords }: SheetPageProps): ReactNode {
  const { sheet } = lab;
  const paging = useLab((s) => s.paging);
  const refused = useLab((s) => s.refused);
  const doing = lab.doing.find((d) => d.what === "sheet");
  const writes = !!paging || !!doing;
  const trouble = !writes && lab.trouble?.what === "sheet" ? troubleWords(lab.trouble) : "";
  const beside = (room?.width ?? 0) >= BESIDE;
  const { steps } = useMemo(() => readingIn(room?.width ?? 0, floor), [room?.width, floor]);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  useEffect(() => setCopied(null), [sheet?.at]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdownOf(lab.name, sheet!));
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  // what was said last goes on the map first, and she writes from the map
  const first = doing ? undefined : lab.doing.find((d) => d.what === "map" || d.what === "drafts");
  return (
    <Page
      label={t("lab.page")}
      kind="sheet"
      steps={steps}
      room={room}
      says={`${sheet?.at}:${turn}:${beside}:${writes}:${sheet?.behind}:${trouble}`}
      out={outWords ?? t("lab.out")}
      onOut={onOut}
      acts={
        sheet ? (
          <>
            <span className="lm-lab-acts__said" role="status">
              {copied ? t(copied === "yes" ? "lab.page.copied" : "lab.page.copied.not") : ""}
            </span>
            <button type="button" className="lm-btn" title={t("lab.page.copy.title")} onClick={() => void copy()}>
              {t("lab.page.copy")}
            </button>
          </>
        ) : null
      }
    >
      <article className="lm-lab-sheet" data-beside={beside ? "" : undefined}>
        <header className="lm-lab-sheet__part">
          <p className="lm-lab-sheet__at">{sheet ? stampOf(sheet.at) : null}</p>
          <div className="lm-lab-sheet__says">
            <h2 className="lm-lab-page__name" dir="auto">
              {lab.name}
            </h2>
            {writes ? (
              <div className="lm-lab-sheet__news">
                <Wait words={first ? doingWords(lab, first) : t(sheet ? "lab.page.again.doing" : "lab.doing.sheet")} since={paging?.since ?? doing!.since} />
                <p>{t(sheet ? "lab.page.wait.again" : "lab.page.wait")}</p>
              </div>
            ) : trouble || (refused && !sheet) ? (
              <div className="lm-lab-sheet__news" role="alert">
                <p dir="auto">{trouble || refused}</p>
                <Write word={t("decision.retry")} />
              </div>
            ) : !sheet ? (
              <div className="lm-lab-sheet__news">
                <p>{t("lab.page.none")}</p>
                <Write word={t("lab.page.write")} />
              </div>
            ) : sheet.behind ? (
              <div className="lm-lab-sheet__news" role="status">
                <p>{t("lab.page.behind")}</p>
                <Write word={t("lab.page.again")} />
              </div>
            ) : null}
            {sheet ? (
              <p className="lm-lab-sheet__first" dir="auto">
                {heldTogether(sheet.first)}
              </p>
            ) : null}
          </div>
        </header>
        {sheet ? <Parts sheet={sheet} /> : null}
      </article>
    </Page>
  );
}

const Write = ({ word }: { word: string }) => (
  <button type="button" className="lm-btn" onClick={() => void writePage()}>
    {word}
  </button>
);

const Parts = ({ sheet }: { sheet: LabSheet }) =>
  sheet.parts.map((part, i) => (
    <section key={`${i}${part.name}`} className="lm-lab-sheet__part" data-kind={part.kind} aria-labelledby={`lab-sheet-${i}`}>
      <h3 id={`lab-sheet-${i}`} dir="auto">
        {part.name}
      </h3>
      <Lines part={part} />
    </section>
  ));

function Lines({ part: { kind, lines } }: { part: LabSheetPart }): ReactNode {
  if (kind === "steps") {
    const steps = lines.map(stepOf);
    const days = steps.some((s) => s.day);
    return (
      <ol className="lm-lab-sheet__says" role="list" data-days={days ? "" : undefined}>
        {steps.map((s, i) => (
          <li key={i} dir="auto">
            {days ? <b>{heldTogether(s.day)}</b> : null}
            <span>{heldTogether(s.does)}</span>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul className="lm-lab-sheet__says" role="list">
      {lines.map((line, i) => (
        <li key={i} dir="auto">
          {kind === "sums" ? figuresIn(line).map((p, n) => (p.figure ? <b key={n}>{p.words}</b> : p.words)) : heldTogether(line)}
        </li>
      ))}
    </ul>
  );
}
