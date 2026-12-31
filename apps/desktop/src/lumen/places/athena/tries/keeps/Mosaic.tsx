// Every project a tile (ADR 0228): the more she keeps for one, the larger it is, and it says the newest of it as far as
// there is room. Together they fill the page, whether they are five or fifty; the ones after them are on the next sheet. Pressed, a
// tile opens over the page, and the others stand beside it. What is typed leaves the tiles that hold it.

import { type CSSProperties, useMemo, useRef, useState } from "react";
import type { MemoryRow, SpaceSummary } from "../../../../../lib/contract";
import { finder } from "../../../../../lib/find";
import { byUse, useMain } from "../../../../../main/store";
import { t } from "../../../../locale/t";
import { useShownRoute } from "../../../../motion/passage";
import { squarify } from "../../../../use/treemap";
import { useTyped } from "../../facts";
import { goTo, useSize, Waiting } from "../../kit";
import { Find, OfProject, Pager, refOf, SaidWith, Things } from "./acts";
import { bySpace, paged } from "./model";
import { useBox, useEverything, useHolding } from "./read";

/** A tile has at least about so much room, in px²; beyond that the projects go on to the next sheet. */
const TILE = 34_000;
/** and none is narrower than this, while there are more than so few on a sheet. px */
const WIDE = 138;
const LEAST = 4;
/** The more there is, the larger, but a small one can still be read beside a large one. */
const shareOf = (facts: number): number => (2 + facts) ** 0.6;
/** The tiles beside an open one. */
const BESIDE = { w: 250, h: 38 };
/** A thing is about so high; more are written than there is room for, and the last ones fade at the edge. */
const LINE = 34;
const LINES = 14;
/** So few that each has at least so much height are written large. px */
const LARGE = 84;
const DAY = 86_400_000;
/** A project that was not used for so long is as quiet as one can be. */
const QUIET_DAYS = 120;

export function Mosaic() {
  const route = useShownRoute();
  const at = route.view === "athena" ? route.id : undefined;
  const all = useEverything("projects");
  const spaces = useMain((s) => s.spaces);
  const [typed, words, setTyped] = useTyped();
  const holding = useHolding(all.data?.rows ?? [], words);
  const [sheet, setSheet] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(box, { w: 1360, h: 600 });

  const facts = useMemo(() => bySpace(holding), [holding]);
  const tiles = useMemo(() => {
    const finds = finder(words);
    return [...spaces].sort(byUse).filter((s) => facts.has(s.id) || !finds || finds(s)).sort((a, b) => Number(facts.has(b.id)) - Number(facts.has(a.id)));
  }, [spaces, facts, words]);
  const { letters } = useSize();
  // as many as can be read, on whichever sheet they are
  const size = useMemo(() => {
    const share = tiles.map((s) => shareOf(facts.get(s.id)?.length ?? 0));
    const narrow = (n: number) => share.some((_, i) => i % n === 0 && squarify(share.slice(i, i + n), { x: 0, y: 0, w, h }).some((b) => b.w < WIDE * letters));
    let n = Math.max(LEAST, Math.floor((w * h) / (TILE * letters)));
    while (n > LEAST && narrow(n)) n--;
    return n;
  }, [tiles, facts, w, h, letters]);
  const shown = paged(tiles, size, sheet);
  const open = spaces.find((s) => s.id === at);

  const boxes = useMemo(() => {
    if (!open) return squarify(shown.rows.map((s) => shareOf(facts.get(s.id)?.length ?? 0)), { x: 0, y: 0, w, h });
    let y = 0;
    return shown.rows.map((s) => (s.id === open.id ? { x: 0, y: 0, w: w - BESIDE.w, h } : { x: w - BESIDE.w, y: y++ * BESIDE.h, w: BESIDE.w, h: BESIDE.h }));
  }, [shown.rows, facts, w, h, open]);
  // one that is opened from elsewhere may not be on this sheet
  const over = open && !shown.rows.includes(open) ? open : undefined;

  return (
    <div className="lm-keeps lm-keeps-mosaic" data-open={open ? "" : undefined}>
      <div className="lm-keeps-bar">
        <Find typed={typed} onType={(x) => (setSheet(0), setTyped(x))} label={open ? t("athena.find") : t("athena.projects.find")} space={open?.id} />
        <span>{t("keeps.many", { n: open ? (facts.get(open.id)?.length ?? 0) : holding.length })}</span>
        {open || shown.pages < 2 ? null : <span>{t("keeps.shown.projects", { from: shown.from, to: shown.to, n: tiles.length })}</span>}
        {open ? null : <Pager of={shown} onPage={setSheet} />}
      </div>
      <div ref={box} className="lm-keeps-tiles">
        {shown.rows.map((s, i) => (
          <Tile key={s.id} project={s} facts={facts.get(s.id) ?? []} box={boxes[i]!} words={words} mode={open ? (s === open ? "open" : "beside") : "tile"} seen={!open || s === open || boxes[i]!.y + BESIDE.h <= h} />
        ))}
        {over ? <Tile project={over} facts={facts.get(over.id) ?? []} box={{ x: 0, y: 0, w: w - BESIDE.w, h }} words={words} mode="open" seen /> : null}
        {all.data && !tiles.length ? (
          <p className="lm-ath-quiet" role="status">
            {t(words ? "athena.find.none" : "athena.projects.none")}
          </p>
        ) : null}
        <Waiting part={all} again={all.again} />
      </div>
    </div>
  );
}

interface TileProps {
  project: SpaceSummary;
  facts: readonly MemoryRow[];
  box: { x: number; y: number; w: number; h: number };
  words: string;
  mode: "tile" | "open" | "beside";
  seen: boolean;
}
function Tile({ project, facts, box, words, mode, seen }: TileProps) {
  const lately = Math.max(0, 1 - (Date.now() - Date.parse(project.used ?? project.updated)) / DAY / QUIET_DAYS);
  const style = { insetInlineStart: box.x, insetBlockStart: box.y, inlineSize: box.w, blockSize: box.h, "--lm-keeps-lately": `${Math.round(lately * 100)}%` } as CSSProperties;
  const lines = mode === "tile" ? Math.min(LINES, Math.ceil(box.h / LINE)) : 0;
  return (
    <section className="lm-keeps-tile" data-mode={mode} data-bare={facts.length ? undefined : ""} data-large={facts.length * LARGE < box.h || undefined} style={style} hidden={!seen} aria-label={project.name}>
      {mode === "open" ? (
        <Whole project={project} facts={facts} words={words} />
      ) : (
        <button type="button" data-project={project.id} data-ref={project.name} aria-label={t("athena.projects.one", { name: project.name, n: facts.length })} onClick={() => goTo({ in: "projects", id: project.id })}>
          <b>
            <bdi>{project.name}</bdi>
            <i>{facts.length || null}</i>
          </b>
          {lines ? (
            <span>
              {facts.slice(0, lines).map((f) => (
                <span key={f.id} dir="auto" data-ref={refOf(f, project.name)} data-always={f.always || undefined}>
                  {f.line}
                </span>
              ))}
            </span>
          ) : null}
        </button>
      )}
    </section>
  );
}

function Whole({ project, facts, words }: { project: SpaceSummary; facts: readonly MemoryRow[]; words: string }) {
  const sorted = useMemo(() => [...facts].sort((a, b) => Number(!!b.always) - Number(!!a.always)), [facts]);
  return (
    <div className="lm-keeps-whole">
      <header>
        <h3>
          <bdi>{project.name}</bdi>
        </h3>
        <button type="button" className="lm-ath-do" onClick={() => goTo({ in: "projects" })}>
          {t("keeps.close")}
        </button>
      </header>
      <OfProject project={project}>
        {facts.length ? <Things facts={sorted} label={t("athena.projects")} /> : <p className="lm-ath-quiet">{t(words ? "athena.find.none" : "athena.project.none")}</p>}
        <SaidWith space={project.id} words={words} />
      </OfProject>
    </div>
  );
}
