// The blueprint graphic of a need's page (COMPOSITION.md 5, docs/features/lumen.md "The overview"): drawn by
// its fourth thread as a part of kind `overview`, whose value is an OverviewSpec (BlockValue.overview). A
// collage of the checklist's items with their price tags and the total, a map of a route's stops and legs
// with the bookings hung on them, a dashboard of similar listings by price per m² with the person's flat
// marked, or a board of the lines in their groups. Abstracted: tiles and tags on the panel's material,
// worn in the page's character; a picture only where a line's chosen option has one. Every figure is the
// daemon's (needs/overview.py); this only says it. L1 lists its rows; a tile opens its checklist line.

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Block, BlockValue, ListingRow, OverviewSpec, OverviewTile, OverviewYours, PictureRef } from "../../lib/contract";
import { andList } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { drill, focusPanel, useLayers } from "../shell/state";
import { STRIP_MIN } from "../theme/layout";
import type { BlockRenderer } from "../shell/types";
import { usePart } from "./context";
import { centsIn, day, figure, num, rough } from "./format";
import { Column, Glance } from "./pieces";
import { LineAtL2, whenOf } from "./lines";
import { Said, useLoad } from "./records";
import { capIn, withoutTotals } from "./totals";
import { Treemap } from "./treemap";
import { useWhole } from "./whole";
import "./overview.css";

type Props = { block: Block; value: BlockValue | undefined };

/** Listings in her district an estimate rests on at least, as needs/overview.py COMPARABLES_MIN. */
const COMPARABLES_MIN = 3;

/** The ids of the tiles that are not lines (needs/overview.py). */
export const ESTIMATE = "estimate";
export const STOP = "stop:";

const KIND_WORDS: Record<OverviewSpec["kind"], MessageKey> = {
  collage: "overview.kind.collage",
  map: "overview.kind.map",
  dashboard: "overview.kind.dashboard",
  board: "overview.kind.board",
};

// ---------- a tile opens its line ----------

/** The panel of the part a line's tile stands in: a tile's id starts with its part's id; a panel's id ends
 *  with it (`need-slot-<id>` on a need's page, `kept-<id>` on the project it is kept as). */
function partPanelOf(tile: OverviewTile): string | undefined {
  const part = tile.id.split("~")[0] ?? "";
  return part ? document.querySelector<HTMLElement>(`[data-lm-panel$="-${part.replace(/[^\w-]/g, "")}"]`)?.dataset.lmPanel : undefined;
}

/** A line's tile opened: the panel of the part it is a line of takes the stage (L1) and the line's record
 *  opens over it (L2), the step a click on the line itself takes; an item with a layer shows its layer
 *  there. */
export function openLine(tile: OverviewTile, spaceId: string): boolean {
  const item = tile.item;
  if (!item) return false;
  const id = partPanelOf(tile);
  if (!id) return false;
  drill(tile.label, <LineRecord spaceId={spaceId} item={item} panelId={id} />, id);
  return true;
}

/** The tile of the lines with no cost opened: the list the first of them is in takes the stage (L1). */
function openList(tile: OverviewTile): void {
  const id = partPanelOf(tile);
  if (id) focusPanel(id);
}

/** The line a tile stands for, by its item key, at L2 as its own door opens it (lines.tsx LineAtL2): the
 *  layer under it when it has one, else its record. */
function LineRecord({ spaceId, item, panelId }: { spaceId: string; item: string; panelId: string }) {
  const [load, retry] = useLoad(`${spaceId}:${item}`, () => api.spaceRecords(spaceId, "item"), t("overview.line.problem"));
  return (
    <Said load={load} retry={retry} empty={(rows) => (rows.some((r) => r.key === item) ? null : t("overview.line.none"))}>
      {(rows) => {
        const record = rows.find((r) => r.key === item);
        return record ? <LineAtL2 spaceId={spaceId} recordId={record.id} panelId={panelId} /> : null;
      }}
    </Said>
  );
}

// ---------- words ----------

const money = (n: number | undefined, currency: string | undefined, cents?: boolean): string => (n === undefined ? "" : figure(n, currency, undefined, cents));
/** Whether the overview's money keeps its cents: its lines' prices and its total, in one style. */
const specCents = (spec: OverviewSpec): boolean => centsIn([...spec.tiles.map((x) => x.price), spec.total]);
const Cents = createContext<boolean | undefined>(undefined);
const perM2 = (n: number, currency: string | undefined): string => t("overview.dash.per_m2", { v: money(n, currency) });
const host = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** A figure a dashboard reads out beside its own: named, in one unit, where it was read under it. */
export interface DashFigure {
  label: string;
  value: string;
  from?: string;
}

/** What a dashboard reads beside its figure from two listings or more, no range drawn: the median (unless
 *  it is the figure), the range and how many, each named and in one unit, never a bare number beside a
 *  "/m²" one (UI night, critic: the flat's and the sale's strips). Listings are asking prices and the
 *  names say so: her first words' range is general knowledge (needs/threads.py TALK_WORTH). */
export function dashboardFigures(spec: OverviewSpec, drawn = false): DashFigure[] {
  const rows = spec.listings ?? [];
  if (rows.length < 2 || drawn) return [];
  const per = rows.map((r) => r.per_m2);
  const currency = rows[0]!.currency;
  const sites = [...new Set(rows.map((r) => host(r.site)))];
  const byMedian = !spec.tiles.some((x) => x.id === ESTIMATE && x.price !== undefined) && spec.yours?.per_m2 === undefined;
  return [
    ...(byMedian ? [] : [{ label: t("overview.dash.fig.median"), value: perM2(median(per), currency) }]),
    // the currency once and the unit once: "CZK 153,571 to 238,913/m²"
    { label: t("overview.dash.fig.range"), value: t("overview.dash.range", { low: money(Math.min(...per), currency), high: perM2(Math.max(...per), undefined) }) },
    { label: t("overview.dash.fig.read"), value: num(rows.length), from: t("overview.dash.from", { sites: andList(sites), when: spec.read_at ? day(spec.read_at) : "" }) },
  ];
}

/** What a dashboard says in a line: no listing, one listing, or what the range drawn was read from, and
 *  the sites with nothing readable. Two listings or more, its figures say the rest (dashboardFigures). */
export function dashboardLine(spec: OverviewSpec, drawn = false): string {
  const rows = spec.listings ?? [];
  const read = spec.read_at;
  const unread = spec.unread ?? [];
  // the listings read in another district, left out, are said with the sites that gave nothing
  const nothing = [unread.length ? t("overview.dash.unread", { sites: andList(unread) }) : "", spec.outside ? t("overview.dash.outside", { n: spec.outside }) : ""].filter(Boolean).join(" ");
  if (!rows.length) return [t("overview.dash.none"), nothing].filter(Boolean).join(" ");
  const per = rows.map((r) => r.per_m2);
  const currency = rows[0]!.currency;
  const sites = [...new Set(rows.map((r) => host(r.site)))];
  // beside the range the figures are on it: the line says only what they were read from
  if (drawn) return [t("overview.dash.sources", { n: rows.length, sites: andList(sites), when: read ? day(read) : "" }), nothing].filter(Boolean).join(" ");
  if (rows.length > 1) return nothing;
  // when the median is the panel's figure, the sentence does not say it again
  const byMedian = !spec.tiles.some((x) => x.id === ESTIMATE && x.price !== undefined) && spec.yours?.per_m2 === undefined;
  // one listing is no range: its price per m², where and when it was read (UI night: "CZK 198,148 to CZK
  // 198,148")
  const one = byMedian ? t("overview.dash.single.source", { sites: andList(sites), when: read ? day(read) : "" }) : t("overview.dash.single", { per: perM2(per[0]!, currency), sites: andList(sites), when: read ? day(read) : "" });
  return [one, nothing].filter(Boolean).join(" ");
}

// ---------- pictures ----------

/** A picture a tile shows, from the daemon (it wants its bearer), labelled where it came from. */
function Picture({ picture }: { picture: PictureRef }) {
  const { spaceId } = usePart();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const id = picture.src.split("/").pop() ?? "";
    if (!id) return;
    const ctl = new AbortController();
    let made: string | null = null;
    api.spacePicture(spaceId, id, ctl.signal).then(
      (blob) => {
        if (ctl.signal.aborted || typeof URL.createObjectURL !== "function") return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => undefined, // the tile stands without it
    );
    return () => {
      ctl.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [spaceId, picture.src]);
  const from = picture.origin === "site" && picture.site ? host(picture.site) : t("overview.picture.generated");
  return (
    <figure className="lm-ov-pic">
      {url ? <img src={url} alt={picture.alt} /> : null}
      <figcaption>{from}</figcaption>
    </figure>
  );
}

// ---------- the tiles ----------

function Tag({ tile }: { tile: OverviewTile }) {
  const cents = useContext(Cents);
  if (tile.price === undefined) return null;
  return <b className="lm-ov-tag">{money(tile.price, tile.currency, cents)}</b>;
}

/** One line's tile: its words, its group, its price tag; opens its line. */
function Tile({ tile, small = false }: { tile: OverviewTile; small?: boolean }) {
  const { spaceId } = usePart();
  const opens = !!tile.item;
  const inner = (
    <>
      {tile.picture && !small ? <Picture picture={tile.picture} /> : null}
      {tile.group && !tile.group.startsWith(STOP) && !small ? <small className="lm-ov-group">{tile.group}</small> : null}
      <span className="lm-ov-label" dir="auto">
        {tile.label}
      </span>
      <Tag tile={tile} />
    </>
  );
  return opens ? (
    <button
      type="button"
      className="lm-ov-tile"
      data-weight={small ? 1 : (tile.weight ?? 1)}
      title={t("overview.tile.open", { name: tile.label })}
      onClick={() => openLine(tile, spaceId)}
    >
      {inner}
    </button>
  ) : (
    <span className="lm-ov-tile" data-weight={small ? 1 : (tile.weight ?? 1)}>
      {inner}
    </span>
  );
}

const lines = (spec: OverviewSpec) => spec.tiles.filter((x) => !!x.item);

/** A collage holds what has a price: a treemap of the lines with a cost (treemap.tsx), and the rest as one
 *  link, "N more to do", that opens their list (the owner's rule; reversible: lumen.md "The overview"). */

/** A route: its stops in order, the legs between them, the lines hung on each. Closed, the stops that fit
 *  its room whole, each wide enough to read its name, then how many more, which opens the route; the lines
 *  hung on them are their list's own and stand there. Opened, every stop and what hangs on it. */
function RouteMap({ spec, open }: { spec: OverviewSpec; open: boolean }) {
  const stops = spec.tiles.filter((x) => x.id.startsWith(STOP));
  const loose = lines(spec).filter((x) => !x.group?.startsWith(STOP));
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(0);
  // closed, the stops that do not fit the room step aside whole from the end, the count taking the last
  // place (UI night: a hero route of fourteen stops, their names cut at three lines)
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const fit = () => {
      const items = [...el.querySelectorAll<HTMLElement>(".lm-ov-stop:not(.lm-ov-stop--more)")];
      const more = el.querySelector<HTMLElement>(".lm-ov-stop--more");
      for (const item of items) item.hidden = false;
      if (more) more.hidden = true;
      const over = () => el.scrollHeight > el.clientHeight + 1;
      let shown = items.length;
      if (over() && more) {
        more.hidden = false;
        while (shown > 1 && over()) items[--shown]!.hidden = true;
      }
      setLeft(items.length - shown);
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      ro?.disconnect();
    };
  }, [open, stops.length]);
  return (
    <div ref={box} className="lm-ov-map" data-open={open ? "" : undefined}>
      <ol className="lm-ov-route" aria-label={spec.title}>
        {stops.map((stop, n) => (
          <li key={stop.id} className="lm-ov-stop" data-end={n === 0 || n === stops.length - 1 ? "" : undefined}>
            <i className="lm-ov-dot" aria-hidden="true" />
            <b dir="auto">{stop.label}</b>
            {stop.group ? <small dir="auto">{whenOf({ record_id: stop.id, text: stop.label, when: stop.group })}</small> : null}
            {open ? (
              <div className="lm-ov-hung">
                {lines(spec)
                  .filter((x) => x.group === stop.id)
                  .map((tile) => (
                    <Tile key={tile.id} tile={tile} small />
                  ))}
              </div>
            ) : null}
          </li>
        ))}
        {open ? null : (
          <li className="lm-ov-stop lm-ov-stop--more">
            <button
              type="button"
              className="lm-link"
              title={t("overview.stops.open")}
              onClick={() => {
                const route = routeOf();
                if (route) focusPanel(route);
              }}
            >
              {t("overview.stops.more", { n: left })}
            </button>
          </li>
        )}
      </ol>
      {open && loose.length ? (
        <div className="lm-ov-loose" aria-label={t("overview.map.loose")} role="group">
          {loose.map((tile) => (
            <Tile key={tile.id} tile={tile} small />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The panel of the route a map's stops are: the page's route timeline, standing aside or not. */
function routeOf(): string | undefined {
  return document.querySelector<HTMLElement>(".lm-l-route")?.closest<HTMLElement>("[data-lm-panel]")?.dataset.lmPanel;
}

/** Listings on one line by price per m², the person's flat marked; an SVG scale runs left to right in every
 *  language, as a scale of figures does. */
/** Where a figure stands on the range from `lo` to `hi`, as a share of it (0 to 100). */
const at = (v: number, lo: number, hi: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100);

/** The listings on one labelled range of price per m²: its ends, its median and the person's flat named
 *  on it, each listing a mark. A number axis, so it runs left to right in every language (ADR 0087). */
function Range({ rows, yours }: { rows: ListingRow[]; yours: OverviewYours | undefined }) {
  const per = rows.map((r) => r.per_m2);
  const currency = rows[0]?.currency ?? yours?.currency;
  const mine = yours?.per_m2;
  const lo = Math.min(...per, ...(mine !== undefined ? [mine] : []));
  const hi = Math.max(...per, ...(mine !== undefined ? [mine] : []));
  const mid = median(per);
  const pos = (v: number): CSSProperties => ({ insetInlineStart: `${at(v, lo, hi)}%` });
  // the listings' own figures, exact, in the one way the page writes money (UI night: "CZK 154K/m²" beside a
  // table's "CZK 153,571")
  const said = (v: number) => perM2(v, currency);
  // the flat at the median (an estimate worked from it) is named once, on its mark
  const own = mine !== undefined && Math.abs(mine - mid) <= 0.005 * mid;
  return (
    <div className="lm-ov-range" dir="ltr" role="img" aria-label={t("overview.dash.strip")}>
      <div className="lm-ov-range__track">
        {rows.map((r, n) => (
          <i key={`${r.site}-${n}`} className="lm-ov-range__dot" style={pos(r.per_m2)} title={`${r.label} · ${perM2(r.per_m2, r.currency)}`} />
        ))}
        <i className="lm-ov-range__mid" style={pos(mid)} title={t("overview.dash.median", { v: perM2(mid, currency) })} />
        {mine !== undefined ? (
          <span className="lm-ov-range__you" style={pos(mine)} data-end={at(mine, lo, hi) > 70 ? "" : undefined} data-start={at(mine, lo, hi) < 30 ? "" : undefined} title={perM2(mine, currency)}>
            <b>{t("overview.dash.you")}</b> {own ? t("overview.dash.median", { v: said(mine) }) : said(mine)}
          </span>
        ) : (
          // no flat of theirs on it: the median is named above its tick, where nothing else stands
          <span className="lm-ov-range__you" style={pos(mid)} data-end={at(mid, lo, hi) > 70 ? "" : undefined} data-start={at(mid, lo, hi) < 30 ? "" : undefined} data-mid="" title={perM2(mid, currency)}>
            {t("overview.dash.median", { v: said(mid) })}
          </span>
        )}
      </div>
      <div className="lm-ov-range__scale">
        <span title={perM2(lo, currency)}>{said(lo)}</span>
        {/* under the track the median is named only clear of the ends, never over their figures */}
        {own || mine === undefined || at(mid, lo, hi) < 25 || at(mid, lo, hi) > 75 ? null : (
          <span className="lm-ov-range__m" style={pos(mid)} title={perM2(mid, currency)}>
            {t("overview.dash.median", { v: said(mid) })}
          </span>
        )}
        <span title={perM2(hi, currency)}>{said(hi)}</span>
      </div>
    </div>
  );
}


/** The listings read, by price per m², the place and the site under each one's name: four columns, so a
 *  narrow width holds them all; the rows that do not fit step aside whole with their count. */
function Listings({ rows }: { rows: ListingRow[] }) {
  const { panelId } = usePart();
  const { ref, more } = useWhole<HTMLDivElement>(panelId, rows);
  return (
    <div ref={ref} className="lm-l-table lm-ov-rows">
      <table>
        <thead data-line-head="">
          <tr>
            <th scope="col">{t("overview.col.listing")}</th>
            <th scope="col" data-figure="">{t("overview.col.area")}</th>
            <th scope="col" data-figure="">{t("overview.col.price")}</th>
            <th scope="col" data-figure="">{t("overview.col.per_m2")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={`${r.site}-${n}`} data-line="">
              <td dir="auto">
                {r.label}
                <small dir="auto" title={`${t("overview.col.place")} · ${t("overview.col.site")}`}>
                  {r.place} · <span title={r.site}>{host(r.site)}</span>
                </small>
              </td>
              <td data-figure="">{t("overview.dash.area", { v: num(r.area_m2) })}</td>
              <td data-figure="">{money(r.price, r.currency)}</td>
              <td data-figure="">{money(r.per_m2, r.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more}
    </div>
  );
}

/** Whether a dashboard has too few listings in her district to estimate (needs/overview.py
 *  COMPARABLES_MIN): it then draws no figure, and the page's other parts name none (needs/agree.ts). */
export function tooFew(spec: OverviewSpec): boolean {
  const rows = spec.listings ?? [];
  return spec.kind === "dashboard" && spec.tiles.find((x) => x.id === ESTIMATE)?.price === undefined && spec.yours?.per_m2 === undefined && spec.yours?.area_m2 !== undefined && rows.length < COMPARABLES_MIN;
}

/** A dashboard: the estimate as large as the page's figures and said to its precision, what it rests on
 *  under it, and the listings beside it: on a labelled range when there are enough of them, else in one
 *  sentence. Opened (L1), the listings themselves stand under it. */
function Dashboard({ spec, open = false }: { spec: OverviewSpec; open?: boolean }) {
  const rows = spec.listings ?? [];
  const yours = spec.yours;
  const estimate = spec.tiles.find((x) => x.id === ESTIMATE);
  // the figure: the estimate, else their own price per m², else the median of what was read
  const mid = rows.length ? median(rows.map((r) => r.per_m2)) : undefined;
  const exact =
    estimate?.price !== undefined
      ? money(estimate.price, estimate.currency)
      : yours?.per_m2 !== undefined
        ? perM2(yours.per_m2, yours.currency)
        : mid !== undefined
          ? perM2(mid, rows[0]!.currency)
          : null;
  // fewer comparables than an estimate rests on (needs/overview.py COMPARABLES_MIN): no figure, and it
  // says why (UI night, z- pass: the flat's estimate on one listing, in another district)
  const few = tooFew(spec);
  const byMedian = estimate?.price === undefined && yours?.per_m2 === undefined && mid !== undefined && !few;
  // the estimate to its precision; a median read is a figure of the listings', said as they are
  const head = few ? null : estimate?.price !== undefined ? rough(estimate.price, estimate.currency) : exact;
  const named = few ? t("overview.dash.few") : estimate?.price !== undefined ? t("overview.dash.head") : byMedian ? t("overview.dash.head.median") : spec.title;
  const figs = dashboardFigures(spec, rows.length >= STRIP_MIN);
  const said = dashboardLine(spec, rows.length >= STRIP_MIN);
  return (
    <div className="lm-ov-dash" data-listings={rows.length ? "" : undefined}>
      <div className="lm-ov-dash__est">
        <small className="lm-ov-dash__label">{named}</small>
        {head ? (
          <b className="lm-figure lm-u-figure" data-lm-figure="" dir="auto" data-ref={t("use.figure.ref", { name: named, value: exact ?? head })} title={exact ?? undefined}>
            {head}
          </b>
        ) : null}
        {yours ? (
          <p className="lm-ov-yours-line" dir="auto">
            <b>{t("overview.dash.yours")}</b> {yours.label}
            {yours.price !== undefined ? ` · ${t("overview.dash.asking", { v: money(yours.price, yours.currency) })}` : ""}
          </p>
        ) : null}
      </div>
      <div className="lm-ov-dash__read">
        {rows.length >= STRIP_MIN ? <Range rows={rows} yours={yours} /> : null}
        {figs.length ? (
          <dl className="lm-ov-dash__figs">
            {figs.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd dir="auto">
                  <b data-figure="">{f.value}</b>
                  {f.from ? <small dir="auto">{f.from}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {said ? (
          <p className="lm-ov-line" dir="auto">
            {said}
          </p>
        ) : null}
      </div>
      {open && rows.length ? (
        <div className="lm-ov-dash__rows">
          <Listings rows={[...rows].sort((a, b) => a.per_m2 - b.per_m2)} />
        </div>
      ) : null}
    </div>
  );
}

/** A board: the lines in their groups, a row each on the panel's ground. Closed, the lines that fit its room,
 *  the longest group giving way first, then how many more, which opens it; opened, every line (UI night: the
 *  dinners' shopping list, a card per line, cut at the panel's foot). */
function Board({ spec, open }: { spec: OverviewSpec; open: boolean }) {
  const { panelId } = usePart();
  const groups = useMemo(() => {
    const out = new Map<string, OverviewTile[]>();
    for (const tile of lines(spec)) {
      const g = tile.group ?? "";
      out.set(g, [...(out.get(g) ?? []), tile]);
    }
    return [...out.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : 0));
  }, [spec]);
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) {
      setLeft(0);
      return;
    }
    const fit = () => {
      const cols = [...el.querySelectorAll<HTMLElement>(".lm-ov-col")];
      const rows = cols.map((col) => [...col.querySelectorAll<HTMLElement>(".lm-ov-tile")]);
      for (const row of rows.flat()) row.hidden = false;
      for (const col of cols) col.hidden = false;
      // measured without the line that says how many more, which stands only while lines step aside: with
      // it standing, a board given its whole height kept two lines aside for its room (UI night,
      // zm-dinner-small)
      const count = el.parentElement?.querySelector<HTMLElement>(".lm-ov-board__more");
      if (count) count.hidden = true;
      const over = () => el.scrollHeight > el.clientHeight + 1;
      let hid = 0;
      if (over()) {
        if (count) count.hidden = false;
        el.dataset.more = "";
        while (over()) {
          // the group that stands tallest gives its last line shown, keeping one line in each
          let at = -1;
          for (let n = 0; n < cols.length; n++) {
            const shown = rows[n]!.filter((r) => !r.hidden).length;
            if (shown > 1 && (at < 0 || cols[n]!.offsetHeight > cols[at]!.offsetHeight)) at = n;
          }
          if (at < 0) break;
          rows[at]!.filter((r) => !r.hidden).pop()!.hidden = true;
          hid++;
        }
        // one line each still runs past the box: the last groups step aside whole, never a head cut at
        // its foot (UI night, critic: the Spanish plan's "Neighbours" sliced under the board's edge)
        for (let n = cols.length - 1; n > 0 && over(); n--) {
          cols[n]!.hidden = true;
          hid += rows[n]!.filter((r) => !r.hidden).length;
        }
      } else delete el.dataset.more;
      setLeft(hid);
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    // and the overview it stands in, sized by its card: a board that stepped lines aside is as short as
    // what it shows, so its card's growing is heard there (UI night, zm-dinner-small: "2 more lines" over
    // 60 px of room)
    const ov = el.closest<HTMLElement>(".lm-ov");
    if (ov) ro?.observe(ov);
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      ro?.disconnect();
    };
  }, [open, groups]);
  return (
    <div className="lm-ov-boardbox">
      <div ref={box} className="lm-ov-board" data-open={open ? "" : undefined}>
        {groups.map(([group, tiles]) => (
          <section key={group || "-"} className="lm-ov-col" aria-label={group || t("overview.board.other")}>
            {groups.length > 1 || group ? <h5 dir="auto">{group || t("overview.board.other")}</h5> : null}
            {tiles.map((tile) => (
              <Tile key={tile.id} tile={tile} small />
            ))}
          </section>
        ))}
      </div>
      {!open && left > 0 ? (
        <button type="button" className="lm-link lm-ov-board__more" title={t("overview.board.open")} onClick={() => focusPanel(panelId)}>
          {t("overview.board.more", { n: left })}
        </button>
      ) : null}
    </div>
  );
}

// ---------- L0 and L1 ----------

/** What the graphic says at a glance: the total with what it is the total of, or a dashboard's estimate,
 *  and one line (UI night, critic: "¥1,515,400" beside "Book flights and family rooms now", never named). */
function headOf(spec: OverviewSpec, need?: string): { figure: string | null; caption: string | null; line: string } {
  const n = lines(spec).length;
  const priced = lines(spec).filter((x) => x.price !== undefined).length;
  const total = spec.total !== undefined ? money(spec.total, spec.currency, specCents(spec)) : null;
  // the total against the cap she set (UI night, critic: the dinners' €79.50, never set against her €90)
  const cap = spec.total !== undefined && need ? capIn(need, spec.currency) : null;
  const against = cap === null ? "" : t(spec.total! <= cap ? "overview.total.under" : "overview.total.over", { cap: money(cap, spec.currency, specCents(spec)), by: money(Math.abs(cap - spec.total!), spec.currency, specCents(spec)) });
  if (total !== null) return { figure: total, caption: [t("overview.total.of", { n: priced }), against].filter(Boolean).join(" · "), line: spec.note ?? "" };
  const counted = priced ? t("overview.total.none", { n: priced }) : t("overview.count", { n, priced });
  return { figure: null, caption: null, line: spec.note ?? counted };
}

export function OverviewBody({ block, value }: Props) {
  const { spaceId, panelId, need } = usePart();
  const open = useLayers((s) => s.focused === panelId);
  // a line that is the lines' own total is not one of them (UI night, z- pass: the wedding's €36,000)
  const counted = value?.overview ? withoutTotals(value.overview) : null;
  const spec = counted?.spec;
  if (!spec) return <Glance figure={null} title={block.title} line={t("overview.drawing")} />;
  const look: CSSProperties = {};
  let graphic: ReactNode;
  if (spec.kind === "dashboard") return <Dashboard spec={spec} open={open} />;
  if (spec.kind === "collage") graphic = <Treemap spec={spec} onOpen={(tile) => openLine(tile, spaceId)} onRest={openList} picture={(p) => <Picture picture={p} />} />;
  else if (spec.kind === "map") graphic = <RouteMap spec={spec} open={open} />;
  else graphic = <Board spec={spec} open={open} />;
  const head = headOf(spec, need);
  const notes = [
    ...(counted?.left.length ? [t("overview.total.left", { lines: andList(counted.left.map((x) => `${x.label} (${money(x.price, x.currency)})`)) })] : []),
    ...(counted?.said !== undefined ? [t("overview.total.said", { said: money(counted.said, spec.currency, specCents(spec)) })] : []),
    ...(spec.assumed ? [t("overview.assumed")] : []),
  ];
  return (
    <div className="lm-ov" data-kind={spec.kind} data-open={open ? "" : undefined} style={look}>
      <div className="lm-ov-head">
        {head.figure !== null ? (
          <b className="lm-figure lm-u-figure" title={head.figure}>
            {head.figure}
          </b>
        ) : null}
        {head.caption ? <small className="lm-ov-cap">{head.caption}</small> : null}
        <span className="lm-ov-line" dir="auto">
          {head.line}
        </span>
      </div>
      <Cents.Provider value={specCents(spec)}>{graphic}</Cents.Provider>
      {/* what the figures rest on, in one paragraph: a line each, the dinners' board lost three of its lines
          to a second note (UI night, zm2-dinner-small) */}
      {notes.length ? (
        <p className="lm-ov-assumed">
          {notes.map((note) => (
            <span key={note}>{note} </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/** L1: what the graphic rests on. */
export function OverviewMore({ value }: Props) {
  const spec = value?.overview;
  if (!spec) return null;
  // opened, the graphic stands at the stage's width: a dashboard's listings under it, every tile of a
  // collage, every stop of a route; beside it only what it rests on, never its lines again (UI night: the
  // lines copied into the pane and cut at its edge, Reserve with them)
  return <Column from={t(spec.kind === "dashboard" ? "overview.from.pages" : "overview.from.parts")} />;
}

/** The renderer parts.tsx registers for kind `overview`. */
export const OVERVIEW = {
  overview: {
    body: (block, value) => <OverviewBody block={block} value={value} />,
    more: (block, value) => <OverviewMore block={block} value={value} />,
    sub: (_b, value) => {
      const spec = value?.overview;
      if (!spec) return undefined;
      if (spec.kind === "dashboard") return t("overview.sub.listings", { n: spec.listings?.length ?? 0 });
      // a map counts its stops, the route it draws (UI night, the last critic: "Map of 9 lines" over 15 stops)
      if (spec.kind === "map") return t("overview.sub.stops", { kind: t(KIND_WORDS[spec.kind]), n: spec.tiles.filter((x) => x.id.startsWith(STOP)).length });
      return t("overview.sub", { kind: t(KIND_WORDS[spec.kind]), n: lines(withoutTotals(spec).spec).length });
    },
  },
} satisfies Record<"overview", BlockRenderer>;

/** Whether the overview holds nothing to draw; null for any other part. */
export function overviewNone(block: Block, value: BlockValue): boolean | null {
  return block.kind === "overview" ? !value.overview?.tiles.length && !value.overview?.listings?.length : null;
}
