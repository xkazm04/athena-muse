// One table of everything she keeps (ADR 0228): a line for each, as many as the window has room for, and the next page
// after them. What is looked for, the project or who finds it, where it came from and the order are set in the head.
// Pressed, a line opens where it stands.

import { Fragment, type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { type MemoryRow, CORE } from "../../../../../lib/contract";
import { useMain } from "../../../../../main/store";
import { byName } from "../../../../locale/format";
import { t } from "../../../../locale/t";
import type { MessageKey } from "../../../../locale/en";
import { useShownRoute } from "../../../../motion/passage";
import { useTyped } from "../../facts";
import { goTo, Teach, useStill, Waiting } from "../../kit";
import { ago } from "../../words";
import { Find, OfProject, OfYou, Opened, Pager, refOf, SaidWith, usePlaceOf } from "./acts";
import { ALL, type Column, NEWEST, type Order, ordered, paged, REACHES, reachOf, sifted, type Sieve, type Which } from "./model";
import { useBox, useEverything, useHolding } from "./read";

const BY = ["person", "athena", "twin", "agent", "device"] as const;
const BYS: Record<(typeof BY)[number], MessageKey> = { person: "athena.by.person", athena: "athena.by.athena", twin: "athena.by.twin", agent: "athena.by.agent", device: "athena.by.device" };
const WHICH = ["always", "changed"] as const satisfies readonly Which[];
/** The height of a line until one was measured, in px. */
const LINE = 38;

export const ProjectsTable = () => <Table which="projects" />;
export const YouTable = () => <Table which="you" />;

function Table({ which }: { which: "projects" | "you" }) {
  const route = useShownRoute();
  const space = which === "projects" && route.view === "athena" ? (route.id ?? "") : "";
  const all = useEverything(which);
  const [typed, words, setTyped] = useTyped();
  const holding = useHolding(all.data?.rows ?? [], words);
  const [sieve, setSieve] = useState<Sieve>(ALL);
  const [order, setOrder] = useState<Order>(NEWEST);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const spaces = useMain((s) => s.spaces);
  const project = spaces.find((s) => s.id === space);
  const projectOf = usePlaceOf();
  const reachWord = useCallback((f: MemoryRow) => t(`keeps.reach.${reachOf(f)}`), []);
  const placeOf = which === "you" ? reachWord : projectOf;
  const byOf = (f: MemoryRow) => (f.by ? (f.by === "device" && f.device ? t("athena.by.device.named", { device: f.device }) : t(BYS[f.by])) : "");
  const rows = useMemo(() => ordered(sifted(holding, { ...sieve, space }), order, placeOf, byOf), [holding, sieve, space, order, spaces]); // eslint-disable-line react-hooks/exhaustive-deps -- the names change with `spaces`

  // as many lines as there is room for
  const body = useRef<HTMLDivElement>(null);
  const { h } = useBox(body, { w: 1200, h: LINE * 14 });
  const line = useRef<HTMLTableRowElement>(null);
  const size = Math.max(5, Math.floor(h / (line.current?.offsetHeight || LINE)) - 1);
  const shown = paged(rows, size, page);
  const change = <T,>(set: (value: T) => void) => (value: T) => (setPage(0), setOpen(null), set(value));

  const there = useMemo(() => {
    const n = new Map<string, number>();
    for (const f of all.data?.rows ?? []) n.set(f.space_id, (n.get(f.space_id) ?? 0) + 1);
    return [...spaces].filter((s) => n.has(s.id) || s.id === space).sort(byName).map((s) => ({ id: s.id, name: s.name, n: n.get(s.id) ?? 0 }));
  }, [all.data, spaces, space]);
  const sort = (by: Column, name: string) => (
    <button type="button" aria-label={t("keeps.sort", { what: name })} onClick={() => change(setOrder)({ by, up: order.by === by ? !order.up : by !== "created" })}>
      <span aria-hidden="true">{order.by !== by ? "↕" : order.up ? "↑" : "↓"}</span>
    </button>
  );
  const sorted = (by: Column) => (order.by !== by ? undefined : order.up ? "ascending" : "descending");
  const second = which === "you" ? t("keeps.reach") : t("keeps.project");

  return (
    <div className="lm-keeps lm-keeps-table">
      <div className="lm-keeps-panel">
        <div ref={body} className="lm-keeps-rows" data-open={open || undefined}>
          <table aria-label={t(which === "you" ? "athena.you" : "athena.projects")}>
            <thead>
              <tr>
                <th scope="col" aria-sort={sorted("line")}>
                  <Find typed={typed} onType={change(setTyped)} label={t(which === "you" ? "athena.find" : "keeps.find")} space={which === "you" ? CORE : space || undefined} />
                  {sort("line", t("keeps.words"))}
                </th>
                <th scope="col" aria-sort={sorted("place")}>
                  {which === "you" ? (
                    <Pick label={second} value={sieve.reach} onPick={(reach) => change(setSieve)({ ...sieve, reach: reach as Sieve["reach"] })}>
                      {REACHES.map((r) => (
                        <option key={r} value={r}>
                          {t(`keeps.reach.${r}`)}
                        </option>
                      ))}
                    </Pick>
                  ) : (
                    <Pick label={second} value={space} onPick={(id) => (change(setMore)(false), goTo({ in: "projects", ...(id ? { id } : {}) }))}>
                      {there.map((p) => (
                        <option key={p.id} value={p.id}>
                          {t("keeps.option", { name: p.name, n: p.n })}
                        </option>
                      ))}
                    </Pick>
                  )}
                  {sort("place", second)}
                </th>
                <th scope="col" aria-sort={sorted("by")}>
                  <Pick label={t("keeps.by")} value={sieve.by} onPick={(by) => change(setSieve)({ ...sieve, by: by as Sieve["by"] })}>
                    {BY.map((b) => (
                      <option key={b} value={b}>
                        {t(BYS[b])}
                      </option>
                    ))}
                  </Pick>
                  {sort("by", t("keeps.by"))}
                </th>
                <th scope="col">
                  <Pick label={t("keeps.which")} value={sieve.which} onPick={(w) => change(setSieve)({ ...sieve, which: w as Which })}>
                    {WHICH.map((w) => (
                      <option key={w} value={w}>
                        {t(`keeps.which.${w}`)}
                      </option>
                    ))}
                  </Pick>
                </th>
                <th scope="col" aria-sort={sorted("created")}>
                  {t("keeps.since")}
                  {sort("created", t("keeps.since"))}
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((f, i) => (
                <Fragment key={f.id}>
                  <Line row={i ? undefined : line} fact={f} open={open === f.id} place={which === "projects" ? projectOf(f) : ""} second={which === "you" ? (f.about === undefined ? reachWord(f) : (spaces.find((s) => s.id === f.about)?.name ?? reachWord(f))) : projectOf(f)} by={byOf(f)} onOpen={(on) => setOpen(on ? f.id : null)} onPlace={which === "projects" && !space ? () => goTo({ in: "projects", id: f.space_id }) : undefined} />
                </Fragment>
              ))}
            </tbody>
          </table>
          {all.data && !rows.length ? (
            <p className="lm-ath-quiet" role="status">
              {t(words ? "athena.find.none" : which === "you" ? "athena.you.none" : space ? "athena.project.none" : "athena.projects.none")}
            </p>
          ) : null}
          <Waiting part={all} again={all.again} />
        </div>
        {more ? (
          <div className="lm-keeps-more">
            {project ? <OfProject project={project} /> : which === "you" ? <OfYou /> : null}
            {which === "you" || project ? <SaidWith space={project?.id ?? CORE} words={words} /> : null}
          </div>
        ) : null}
        <footer>
          <span>{rows.length ? t("keeps.shown", { from: shown.from, to: shown.to, n: rows.length }) : null}</span>
          <Pager of={shown} onPage={(p) => (setOpen(null), setPage(p))} />
          {which === "you" ? <Teach /> : null}
          {which === "you" || project ? (
            <button type="button" className="lm-ath-do" data-hers="" aria-expanded={more} onClick={() => setMore(!more)}>
              {project ? t("keeps.of", { name: project.name }) : t("keeps.of.you")}
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}

interface LineProps {
  row?: React.Ref<HTMLTableRowElement>;
  fact: MemoryRow;
  open: boolean;
  /** The project, as it is said where the fact is pointed at. */
  place: string;
  second: string;
  by: string;
  onOpen: (open: boolean) => void;
  onPlace?: () => void;
}
function Line({ row, fact, open, place, second, by, onOpen, onPlace }: LineProps) {
  const since = useStill(() => ago(fact.created));
  if (open)
    return (
      <tr data-open="">
        <td colSpan={5}>
          <Opened fact={fact} place={place} onDone={() => onOpen(false)} />
        </td>
      </tr>
    );
  return (
    <tr ref={row} data-always={fact.always || undefined} data-ref={refOf(fact, place)}>
      <th scope="row">
        <button type="button" data-fact={fact.id} aria-expanded={false} title={fact.line} onClick={() => onOpen(true)}>
          <span dir="auto">{fact.line}</span>
        </button>
      </th>
      <td>
        {onPlace ? (
          <button type="button" onClick={onPlace}>
            <bdi>{second}</bdi>
          </button>
        ) : (
          <bdi>{second}</bdi>
        )}
      </td>
      <td>{by}</td>
      <td>{fact.always ? t("keeps.which.always") : fact.was ? t("keeps.which.changed") : null}</td>
      <td>
        <time dateTime={fact.created}>{since}</time>
      </td>
    </tr>
  );
}

/** The head of a column that is also its sieve: its name while all is shown, else what is. */
function Pick({ label, value, onPick, children }: { label: string; value: string; onPick: (value: string) => void; children: ReactNode }) {
  return (
    <select value={value} aria-label={label} data-on={value ? "" : undefined} onChange={(e) => onPick(e.target.value)}>
      <option value="">{label}</option>
      {children}
    </select>
  );
}
