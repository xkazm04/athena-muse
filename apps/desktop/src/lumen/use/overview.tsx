// The blueprint graphic of a need's page (COMPOSITION.md 5, docs/features/lumen.md "The overview"): drawn by
// its fourth thread as a part of kind `overview`, whose value is an OverviewSpec (BlockValue.overview). A
// collage of the checklist's items with their price tags and the total, a map of a route's stops and legs
// with the bookings hung on them, a dashboard of similar listings by price per m² with the person's flat
// marked, or a board of the lines in their groups. Abstracted: tiles and tags on the panel's material,
// worn in the page's character; a picture only where a line's chosen option has one. Every figure is the
// daemon's (needs/overview.py); this only says it. L1 lists its rows; a tile opens its checklist line.

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Block, BlockValue, ListingRow, OverviewSpec, OverviewTile, OverviewYours, PictureRef } from "../../lib/contract";
import { andList } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { drill, focusPanel } from "../shell/state";
import type { BlockRenderer } from "../shell/types";
import { usePart } from "./context";
import { day, figure, num, rough } from "./format";
import { Column, Glance } from "./pieces";
import { LineAtL2 } from "./lines";
import { Said, useLoad } from "./records";
import { Treemap } from "./treemap";
import "./overview.css";

type Props = { block: Block; value: BlockValue | undefined };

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

const money = (n: number | undefined, currency: string | undefined): string => (n === undefined ? "" : figure(n, currency));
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

/** What a dashboard says in one line: the median, the range, how many and from where, and when. Listings
 *  are asking prices, and it says so: her first words' range is general knowledge (needs/threads.py
 *  TALK_WORTH), so the page never shows the two as one estimate. */
export function dashboardLine(spec: OverviewSpec, drawn = false): string {
  const rows = spec.listings ?? [];
  const read = spec.read_at;
  const unread = spec.unread ?? [];
  const nothing = unread.length ? t("overview.dash.unread", { sites: andList(unread) }) : "";
  if (!rows.length) return [t("overview.dash.none"), nothing].filter(Boolean).join(" ");
  const per = rows.map((r) => r.per_m2);
  const currency = rows[0]!.currency;
  const sites = [...new Set(rows.map((r) => host(r.site)))];
  // beside the range the figures are on it: the line says only what they were read from
  if (drawn) return [t("overview.dash.sources", { n: rows.length, sites: andList(sites), when: read ? day(read) : "" }), nothing].filter(Boolean).join(" ");
  const said = t("overview.dash.summary", {
    n: rows.length,
    median: perM2(median(per), currency),
    low: money(Math.min(...per), currency),
    high: money(Math.max(...per), currency),
    sites: andList(sites),
    when: read ? day(read) : "",
  });
  return [said, nothing].filter(Boolean).join(" ");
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
  if (tile.price === undefined) return null;
  return <b className="lm-ov-tag">{money(tile.price, tile.currency)}</b>;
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

function RouteMap({ spec }: { spec: OverviewSpec }) {
  const stops = spec.tiles.filter((x) => x.id.startsWith(STOP));
  const loose = lines(spec).filter((x) => !x.group?.startsWith(STOP));
  return (
    <div className="lm-ov-map">
      <ol className="lm-ov-route" aria-label={spec.title}>
        {stops.map((stop, n) => (
          <li key={stop.id} className="lm-ov-stop" data-end={n === 0 || n === stops.length - 1 ? "" : undefined}>
            <i className="lm-ov-dot" aria-hidden="true" />
            <b dir="auto">{stop.label}</b>
            {stop.group ? <small dir="auto">{/^\d{4}-\d{2}-\d{2}$/.test(stop.group) ? day(stop.group) : stop.group}</small> : null}
            <div className="lm-ov-hung">
              {lines(spec)
                .filter((x) => x.group === stop.id)
                .map((tile) => (
                  <Tile key={tile.id} tile={tile} small />
                ))}
            </div>
          </li>
        ))}
      </ol>
      {loose.length ? (
        <div className="lm-ov-loose" aria-label={t("overview.map.loose")} role="group">
          {loose.map((tile) => (
            <Tile key={tile.id} tile={tile} small />
          ))}
        </div>
      ) : null}
    </div>
  );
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
  const said = (v: number) => t("overview.dash.per_m2", { v: rough(v, currency) });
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
          <span className="lm-ov-range__you" style={pos(mine)} data-end={at(mine, lo, hi) > 70 ? "" : undefined} title={perM2(mine, currency)}>
            <b>{t("overview.dash.you")}</b> {own ? t("overview.dash.median", { v: said(mine) }) : said(mine)}
          </span>
        ) : (
          // no flat of theirs on it: the median is named above its tick, where nothing else stands
          <span className="lm-ov-range__you" style={pos(mid)} data-end={at(mid, lo, hi) > 70 ? "" : undefined} data-mid="" title={perM2(mid, currency)}>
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

/** A dashboard: the estimate as large as the page's figures and said to its precision, what it rests on
 *  under it, and the listings on a labelled range beside it; the listings themselves at L1. */
function Dashboard({ spec }: { spec: OverviewSpec }) {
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
  const byMedian = estimate?.price === undefined && yours?.per_m2 === undefined && mid !== undefined;
  const head = estimate?.price !== undefined ? rough(estimate.price, estimate.currency) : byMedian ? t("overview.dash.per_m2", { v: rough(mid!, rows[0]!.currency) }) : exact;
  const named = estimate?.price !== undefined ? t("overview.dash.head") : byMedian ? t("overview.dash.head.median") : spec.title;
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
        {rows.length ? <Range rows={rows} yours={yours} /> : null}
        <p className="lm-ov-line" dir="auto">
          {dashboardLine(spec, rows.length > 0)}
        </p>
      </div>
    </div>
  );
}

function Board({ spec }: { spec: OverviewSpec }) {
  const groups = useMemo(() => {
    const out = new Map<string, OverviewTile[]>();
    for (const tile of lines(spec)) {
      const g = tile.group ?? "";
      out.set(g, [...(out.get(g) ?? []), tile]);
    }
    return [...out.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : 0));
  }, [spec]);
  return (
    <div className="lm-ov-board">
      {groups.map(([group, tiles]) => (
        <section key={group || "-"} className="lm-ov-col" aria-label={group || t("overview.board.other")}>
          <h5 dir="auto">{group || t("overview.board.other")}</h5>
          {tiles.map((tile) => (
            <Tile key={tile.id} tile={tile} small />
          ))}
        </section>
      ))}
    </div>
  );
}

// ---------- L0 and L1 ----------

/** What the graphic says at a glance: the total, or a dashboard's estimate, and one line. */
function headOf(spec: OverviewSpec): { figure: string | null; line: string } {
  const n = lines(spec).length;
  const priced = lines(spec).filter((x) => x.price !== undefined).length;
  const total = spec.total !== undefined ? money(spec.total, spec.currency) : null;
  const counted = priced && total === null ? t("overview.total.none", { n: priced }) : t("overview.count", { n, priced });
  return { figure: total, line: spec.note ?? counted };
}

export function OverviewBody({ block, value }: Props) {
  const { spaceId } = usePart();
  const spec = value?.overview;
  if (!spec) return <Glance figure={null} title={block.title} line={t("overview.drawing")} />;
  const look: CSSProperties = {};
  let graphic: ReactNode;
  if (spec.kind === "dashboard") return <Dashboard spec={spec} />;
  if (spec.kind === "collage") graphic = <Treemap spec={spec} onOpen={(tile) => openLine(tile, spaceId)} onRest={openList} picture={(p) => <Picture picture={p} />} />;
  else if (spec.kind === "map") graphic = <RouteMap spec={spec} />;
  else graphic = <Board spec={spec} />;
  const head = headOf(spec);
  return (
    <div className="lm-ov" data-kind={spec.kind} style={look}>
      <div className="lm-ov-head">
        {head.figure !== null ? (
          <b className="lm-figure lm-u-figure" title={head.figure}>
            {head.figure}
          </b>
        ) : null}
        <span className="lm-ov-line" dir="auto">
          {head.line}
        </span>
      </div>
      {graphic}
      {spec.assumed ? <p className="lm-ov-assumed">{t("overview.assumed")}</p> : null}
    </div>
  );
}

/** L1: every row the graphic stands for, in a table. */
export function OverviewMore({ value }: Props) {
  const { spaceId } = usePart();
  const spec = value?.overview;
  if (!spec) return null;
  if (spec.kind === "dashboard") {
    const rows = [...(spec.listings ?? [])].sort((a, b) => a.per_m2 - b.per_m2);
    return (
      <Column lead={dashboardLine(spec)} from={t("overview.from.pages")}>
        {rows.length ? (
          <div className="lm-l-table lm-ov-rows">
            <table>
              <thead>
                {/* four columns, so the aside's width holds them all: the place and the site under the
                    listing's name (played: six columns cut "Site" at the column's edge) */}
                <tr>
                  <th scope="col">{t("overview.col.listing")}</th>
                  <th scope="col" data-figure="">{t("overview.col.area")}</th>
                  <th scope="col" data-figure="">{t("overview.col.price")}</th>
                  <th scope="col" data-figure="">{t("overview.col.per_m2")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, n) => (
                  <tr key={`${r.site}-${n}`}>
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
          </div>
        ) : null}
      </Column>
    );
  }
  const shown = lines(spec);
  const stops = new Map(spec.tiles.filter((x) => x.id.startsWith(STOP)).map((x) => [x.id, x.label]));
  return (
    <Column lead={headOf(spec).line} from={t("overview.from.parts")}>
      <div className="lm-l-table lm-ov-rows">
        <table>
          <thead>
            <tr>
              <th scope="col">{t("overview.col.line")}</th>
              <th scope="col">{spec.kind === "map" ? t("overview.col.stop") : t("overview.col.group")}</th>
              <th scope="col">{t("overview.col.cost")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((tile) => (
              <tr key={tile.id}>
                <td>
                  <button type="button" className="lm-link" onClick={() => openLine(tile, spaceId)} dir="auto">
                    {tile.label}
                  </button>
                </td>
                <td dir="auto">{tile.group ? (stops.get(tile.group) ?? tile.group) : ""}</td>
                <td data-figure="">{money(tile.price, tile.currency)}</td>
              </tr>
            ))}
          </tbody>
          {spec.total !== undefined ? (
            <tfoot>
              <tr>
                <th scope="row">{t("overview.col.total")}</th>
                <td />
                <td data-figure="">{money(spec.total, spec.currency)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </Column>
  );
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
      return t("overview.sub", { kind: t(KIND_WORDS[spec.kind]), n: lines(spec).length });
    },
  },
} satisfies Record<"overview", BlockRenderer>;

/** Whether the overview holds nothing to draw; null for any other part. */
export function overviewNone(block: Block, value: BlockValue): boolean | null {
  return block.kind === "overview" ? !value.overview?.tiles.length && !value.overview?.listings?.length : null;
}
