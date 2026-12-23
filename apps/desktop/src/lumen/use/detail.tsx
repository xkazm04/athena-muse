// The layer under a checklist line (COMPOSITION.md 4, 6): composed for that line the first time it is
// opened, then kept (GET and POST /spaces/{id}/items/{record_id}/detail). Three kinds: the ways of doing it
// to choose between, each with its approach, its cost and a picture that says where it came from (a
// supplier's page, by its host, or generated), one chosen with POST .../choose, which moves the line's cost;
// the plan to the day as a timeline part; a letter to the guests, a draft only, copied by the person and
// never sent. Opened at L2 from the line's door (lines.tsx). The detail package owns this file, lines.tsx
// and lines.css.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { create } from "zustand";
import * as api from "../../lib/api";
import type { Block, BlockValue, CheckItem, ChecklistValue, DetailOption, DetailStreamEvent, ItemDetail, PictureRef } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { reasonOf } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { PartContext } from "./context";
import { figure } from "./format";

// ---------- the cost a choice moves ----------

/** A line's cost as it stands now: from the records, or the option just chosen in its layer. */
export interface CostNow {
  cost?: number;
  currency?: string;
  assumed?: boolean;
}

interface Chosen {
  costs: Record<string, CostNow>;
  put: (spaceId: string, key: string, cost: CostNow) => void;
}

/** The costs chosen in a layer while the page is open, by project and line: the part's value was drawn
 *  before, so the line and the total read them here. */
export const useChosen = create<Chosen>((set) => ({
  costs: {},
  put: (spaceId, key, cost) => set((s) => ({ costs: { ...s.costs, [`${spaceId}|${key}`]: cost } })),
}));

/** The cost the chosen option gives its line; null when none is chosen, or it has no cost. A supplier's
 *  figure is its page's; any other is Athena's estimate. */
export function costOfChoice(detail: ItemDetail): CostNow | null {
  const o = detail.options.find((x) => x.chosen);
  if (!o || typeof o.cost !== "number") return null;
  return { cost: o.cost, currency: o.currency, assumed: !o.site };
}

type Totals = Pick<ChecklistValue, "cost_total" | "cost_currency" | "cost_assumed" | "cost_apart">;

/** The checklist's total once some of its lines cost something else now: moved by what each changed, in
 *  the total's one currency; a line in another is counted apart, never converted (report/compute.py). */
export function retotal(value: ChecklistValue, items: CheckItem[], now: (i: CheckItem) => CheckItem): Totals {
  const was: Totals = { cost_total: value.cost_total, cost_currency: value.cost_currency, cost_assumed: value.cost_assumed, cost_apart: value.cost_apart };
  const changed = items.map((i) => [i, now(i)] as const).filter(([a, b]) => a.cost !== b.cost || a.currency !== b.currency);
  if (!changed.length) return was;
  const costed = changed.map(([, b]) => b).find((b) => typeof b.cost === "number");
  if (typeof value.cost_total !== "number" && !costed) return was;
  const currency = typeof value.cost_total === "number" ? value.cost_currency : costed?.currency;
  const inMain = (x: CheckItem) => typeof x.cost === "number" && (x.currency ?? null) === (currency ?? null);
  const apart = (x: CheckItem) => typeof x.cost === "number" && !inMain(x);
  let total = value.cost_total ?? 0;
  let away = value.cost_apart ?? 0;
  let assumed = !!value.cost_assumed;
  for (const [a, b] of changed) {
    total += (inMain(b) ? b.cost! : 0) - (inMain(a) ? a.cost! : 0);
    away += Number(apart(b)) - Number(apart(a));
    assumed ||= inMain(b) && !!b.assumed;
  }
  return { cost_total: Math.round(total * 100) / 100, cost_currency: currency, cost_assumed: assumed || undefined, cost_apart: away || undefined };
}

// ---------- pictures ----------

const urls = new Map<string, Promise<string | null>>();

/** The picture's id, from the address the daemon serves it at. */
export const pictureIdOf = (src: string): string => src.slice(src.lastIndexOf("/") + 1);

/** A kept picture, read with the bearer as an object URL; null until read, or when refused. */
function usePicture(spaceId: string, picture: PictureRef | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const id = picture ? pictureIdOf(picture.src) : "";
  useEffect(() => {
    if (!id) return;
    const key = `${spaceId}/${id}`;
    let got = urls.get(key);
    if (!got) {
      got = api.spacePicture(spaceId, id).then(
        (blob) => URL.createObjectURL(blob),
        () => null,
      );
      urls.set(key, got);
      void got.then((u) => u ?? urls.delete(key)); // a refusal is asked again next time
    }
    let live = true;
    void got.then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [spaceId, id]);
  return url;
}

/** A page's host, as a picture or a supplier says where it came from. */
export function hostOf(address: string): string {
  try {
    return new URL(address).host.replace(/^www\./, "");
  } catch {
    return address;
  }
}

/** Where a picture came from, said on it: the supplier's site by its host, or generated. */
const whence = (p: PictureRef): string => (p.origin === "site" && p.site ? t("detail.picture.site", { host: hostOf(p.site) }) : t("detail.picture.generated"));

function Picture({ spaceId, picture }: { spaceId: string; picture: PictureRef | undefined }) {
  const url = usePicture(spaceId, picture);
  if (!picture) return null; // an option with no picture draws no box for one: its words take the card
  // while it loads, a small box of the picture's own ratio when its size is known (see lines.css)
  const ratio = picture.width && picture.height ? `${picture.width} / ${picture.height}` : undefined;
  return (
    <span className="lm-d-pic" data-loading={url ? undefined : ""} style={ratio ? ({ "--lm-d-ratio": ratio } as CSSProperties) : undefined}>
      {url ? <img src={url} alt={picture.alt} draggable={false} /> : null}
      <small className="lm-d-whence" data-origin={picture.origin}>
        {whence(picture)}
      </small>
    </span>
  );
}

// ---------- the layer ----------

export interface ItemDetailLayerProps {
  /** The need or project the line belongs to. */
  spaceId: string;
  /** The line it opens under: its record id addresses the routes, its key names the layer. */
  item: CheckItem;
  /** The part the line is in, for its title and its look. */
  block: Block;
  /** The panel the line's part is drawn in. */
  panelId?: string;
  /** How a timeline part is drawn: the plan to the day is one (lines.tsx hands its own renderer). */
  timeline?: (block: Block, value: BlockValue) => ReactNode;
  /** The layer is put aside. */
  onClose: () => void;
}

type Phase = "reading" | "composing" | "ready" | "failed";

function Option({ spaceId, option, onChoose, busy }: { spaceId: string; option: DetailOption; onChoose: () => void; busy: boolean }) {
  const estimated = typeof option.cost === "number" && !option.site;
  return (
    <li className="lm-d-option" data-chosen={option.chosen ? "" : undefined} data-site={option.site ? "" : undefined} data-pictured={option.picture ? "" : undefined}>
      <Picture spaceId={spaceId} picture={option.picture} />
      <div className="lm-d-words">
        <b dir="auto">{option.label}</b>
        {option.approach ? <span className="lm-d-approach">{t(`detail.approach.${option.approach}`)}</span> : null}
        {option.site ? <small className="lm-d-from">{t("detail.from.site", { host: hostOf(option.site) })}</small> : null}
        {option.note ? <p dir="auto">{option.note}</p> : null}
      </div>
      <div className="lm-d-end">
        {typeof option.cost === "number" ? (
          <span className="lm-l-cost" data-assumed={estimated ? "" : undefined} title={estimated ? t("detail.cost.assumed") : t("detail.cost.site")}>
            {figure(option.cost, option.currency)}
          </span>
        ) : (
          <span className="lm-d-none">{t("detail.cost.none")}</span>
        )}
        <button type="button" className="lm-btn" aria-pressed={!!option.chosen} disabled={busy} onClick={onChoose}>
          {option.chosen ? t("detail.chosen") : t("detail.choose")}
        </button>
      </div>
    </li>
  );
}

function Letter({ letter }: { letter: NonNullable<ItemDetail["letter"]> }) {
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const copy = () => {
    const text = `${letter.subject}\n\n${letter.body}`;
    const write = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
    write.then(
      () => setCopied("yes"),
      () => setCopied("no"),
    );
  };
  return (
    <article className="lm-d-letter" aria-label={t("detail.letter.label")}>
      <dl>
        <dt>{t("detail.letter.to")}</dt>
        <dd dir="auto">{letter.to}</dd>
        <dt>{t("detail.letter.subject")}</dt>
        <dd dir="auto">{letter.subject}</dd>
      </dl>
      <div className="lm-d-letter-body" dir="auto">
        {letter.body}
      </div>
      <p className="lm-d-note">{t("detail.letter.draft")}</p>
      <button type="button" className="lm-btn" onClick={copy}>
        {copied === "yes" ? t("detail.letter.copied") : t("detail.letter.copy")}
      </button>
      {copied === "no" ? (
        <p className="lm-from" role="alert">
          {t("detail.letter.uncopied")}
        </p>
      ) : null}
    </article>
  );
}

function Plan({ spaceId, panelId, plan, timeline }: { spaceId: string; panelId: string; plan: NonNullable<ItemDetail["plan"]>; timeline: ItemDetailLayerProps["timeline"] }) {
  const block = plan.blocks[0];
  const value: BlockValue | undefined = block ? plan.values[block.id] : undefined;
  if (!block || !value || !timeline) return <p className="lm-d-note">{t("detail.empty")}</p>;
  const scope = { spaceId, on: "reply" as const, view: null, panelId, reload: () => undefined };
  return (
    <div className="lm-d-plan">
      <PartContext.Provider value={scope}>{timeline(block, value)}</PartContext.Provider>
      <p className="lm-d-note">{t("detail.plan.tick")}</p>
    </div>
  );
}

/** The layer under one line, at L2: read as kept, else composed now, her words arriving as she writes. */
export function ItemDetailLayer({ spaceId, item, panelId = "", timeline }: ItemDetailLayerProps): ReactNode {
  const [phase, setPhase] = useState<Phase>("reading");
  const [layer, setLayer] = useState<ItemDetail | null>(null);
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [round, setRound] = useState(0);
  const put = useChosen((s) => s.put);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    // this read's own: a read put aside (the layer closed, or read again) never acts on what it answers
    let mine = true;
    const stop = new AbortController();
    const onEvent = (e: DetailStreamEvent) => {
      if (!mine) return;
      if (e.type === "text") setWords((w) => w + e.delta);
      else if (e.type === "detail") setLayer(e.detail);
      else if (e.type === "done") setPhase("ready");
      else if (e.type === "error") {
        setProblem(said(e.reason, e.reason_code));
        setPhase("failed");
      }
    };
    const compose = () => {
      setPhase("composing");
      api.composeItemDetail(spaceId, item.record_id, onEvent, stop.signal).catch((e: unknown) => {
        if (!mine || stop.signal.aborted) return;
        setProblem(reasonOf(e, t("detail.problem")));
        setPhase("failed");
      });
    };
    setPhase("reading");
    setProblem("");
    setWords("");
    api.itemDetail(spaceId, item.record_id).then(
      (kept) => {
        if (!mine) return;
        setLayer(kept);
        setPhase("ready");
      },
      (e: unknown) => {
        if (!mine) return;
        if (e instanceof DaemonError && e.status === 404) compose();
        else {
          setProblem(reasonOf(e, t("detail.problem")));
          setPhase("failed");
        }
      },
    );
    return () => {
      mine = false;
      stop.abort();
    };
  }, [spaceId, item.record_id, round]);

  const choose = (option: DetailOption) => {
    setChoosing(true);
    setProblem("");
    api
      .chooseItemOption(spaceId, item.record_id, option.id)
      .then((answer) => {
        if (!live.current) return;
        setLayer(answer);
        const cost = costOfChoice(answer);
        if (cost) put(spaceId, item.key, cost);
      })
      .catch((e: unknown) => {
        if (live.current) setProblem(reasonOf(e, t("detail.choose.problem")));
      })
      .finally(() => {
        if (live.current) setChoosing(false);
      });
  };

  const kind = layer?.kind ?? item.detail;
  const brief = layer?.brief || words;
  return (
    <section className="lm-d" data-kind={kind} aria-busy={phase === "reading" || phase === "composing"}>
      {phase === "reading" ? (
        <p className="lm-d-note" role="status">
          {t("detail.reading")}
        </p>
      ) : null}
      {phase === "composing" ? (
        <p className="lm-d-note" role="status">
          {layer && kind === "choose" ? t("detail.finding") : t("detail.composing")}
        </p>
      ) : null}
      {brief ? (
        <p className="lm-d-brief" dir="auto">
          {brief}
        </p>
      ) : null}
      {layer?.kind === "choose" ? (
        layer.options.length ? (
          <ul className="lm-d-options" aria-label={t("detail.options", { n: layer.options.length })}>
            {layer.options.map((o) => (
              <Option key={o.id} spaceId={spaceId} option={o} busy={choosing} onChoose={() => choose(o)} />
            ))}
          </ul>
        ) : phase === "ready" ? (
          <p className="lm-d-note">{t("detail.empty")}</p>
        ) : null
      ) : null}
      {layer?.kind === "plan" && layer.plan ? <Plan spaceId={spaceId} panelId={panelId} plan={layer.plan} timeline={timeline} /> : null}
      {layer?.kind === "letter" && layer.letter ? <Letter letter={layer.letter} /> : null}
      {layer?.assumed ? <p className="lm-d-note lm-d-assumed">{t(layer.kind === "plan" ? "detail.assumed.plan" : "detail.assumed")}</p> : null}
      {problem ? (
        <div className="lm-d-problem" role="alert">
          <p>{problem}</p>
          {phase === "failed" ? (
            <button type="button" className="lm-btn" onClick={() => setRound((n) => n + 1)}>
              {t("detail.retry")}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
