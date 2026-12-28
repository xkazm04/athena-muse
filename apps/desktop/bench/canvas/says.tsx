// Think lab's stage on the canvas with her panel beside it, on the four invented designs: no daemon, no model. For
// looking at what she says on the ground and measuring it. In the address: `design`, `light` (night, dusk, day),
// `lang` (ar), `offer` (she asks first: the question's option of that number as an offer), `begun` (a design nothing is
// drawn of yet), `panel` (her panel open),
// `points` (at least so many decisions), `clash`, `again`, `her` (the form she wears). `window.bench` answers with an option, or moves on to another question.

import "../../src/theme/base.css";
import { worn } from "../../src/lumen/avatar/worn";
import type { AthenaForm } from "../../src/lumen/meeting/types";
import "../../src/lumen/theme/palette";
import "../../src/lumen/shell/frame.css";
import "../../src/lumen/shell/stage.css";
import { useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import type { Lab, LabAsk, LabChange, LabOfferPart, LabOption } from "../../src/lib/contract";
import { useGround } from "../../src/lumen/lab/ground";
import { LabStage } from "../../src/lumen/lab/LabStage";
import { useLead } from "../../src/lumen/lab/mind/lead";
import { LabPanel, LabPill } from "../../src/lumen/lab/Panel";
import { askOf, useLab } from "../../src/lumen/lab/store";
import { reachOf } from "../../src/lumen/lab/views/reach";
import { useView } from "../../src/lumen/lab/views/Switch";
import { wouldBe, wouldOf } from "../../src/lumen/lab/views/would";
import { applyLocale, setLocale } from "../../src/lumen/locale/t";

const designs = import.meta.glob<{ default: Lab }>("./designs/*.json");
const PALETTE = { night: "lumen", dusk: "dune", day: "pearl" } as const;
const asked = new URLSearchParams(location.search);

/** The design after an option was taken, as the daemon would answer it: new things under ids of its own. */
function after(lab: Lab, ask: LabAsk, option: LabOption): Lab {
  const would = wouldOf(lab, reachOf(lab), option.changes);
  const next = JSON.parse(JSON.stringify(wouldBe(lab, would)).replace(/"(x_[^"]+)"/g, '"$1_2"')) as Lab;
  const had = new Set([...lab.points, ...lab.areas].map((p) => p.id));
  const changed = [...next.areas.filter((a) => !had.has(a.id)), ...next.points.filter((p) => !had.has(p.id))].map((p) => ({ id: p.id, what: "new" as const }));
  const round = { n: lab.rounds + 1, source: "answer", at: new Date().toISOString(), ask: ask.ask, answer: option.label, changed: [...changed, ...[...would.changes.keys()].map((id) => ({ id, what: "changed" as const }))] };
  return { ...next, rev: lab.rev + 1, rounds: round.n, last: round, asks: lab.asks.filter((a) => a.id !== ask.id) } as unknown as Lab;
}

/** The changes of an answer as parts, as the daemon cuts them: a tie goes with what it is about. */
function partsOf(changes: readonly LabChange[]): LabOfferPart[] {
  const parts: LabOfferPart[] = [];
  const of = (id: string) => parts.find((p) => p.changes.some((c) => "id" in c && c.id === id));
  for (const c of changes) {
    const own = c.do === "link" ? of(c.point) : undefined;
    const needs = [c.do === "point_add" ? of(c.area)?.id : undefined, c.do === "link" ? of(c.on)?.id : undefined].filter((x): x is string => !!x);
    if (own) {
      own.changes.push(c);
      own.needs = [...new Set([...(own.needs ?? []), ...needs])].filter((n) => n !== own.id);
    } else parts.push({ id: `t${parts.length}`, changes: [c], changed: [], needs });
  }
  return parts;
}

function Stage() {
  const lab = useLab((s) => s.lab);
  const shown = useLab((s) => s.ask);
  const told = useLab((s) => s.told);
  const [over, setOver] = useState<string | null>(null);
  const [part, setPart] = useState<string[] | null>(null);
  if (!lab) return null;
  const ask = askOf(lab, shown);
  return (
    <LabStage
      lab={lab}
      ask={ask}
      last={told?.round ?? null}
      before={told?.before}
      offer={part ?? ask?.options.find((o) => o.id === over)?.touches ?? null}
      over={over}
      onOver={setOver}
      onChange={async () => null}
      onPick={(_, o) => take(ask!.options.indexOf(o))}
      onKeep={() => undefined}
      start={asked.has("panel") ? true : null}
      pill={(open) => <LabPill onOpen={open} />}
      panel={(fold) => <LabPanel onClose={fold} over={over} onOver={setOver} onOffer={setPart} />}
    />
  );
}

/** The design once the person said the decision most rests on in other words, and the rounds that tell it. */
function reworded(lab: Lab): { lab: Lab; rounds: unknown[] } {
  const { by } = reachOf(lab);
  const of = [...lab.points].sort((a, b) => (by.get(b.id)?.length ?? 0) - (by.get(a.id)?.length ?? 0))[0]!;
  const said = { name: `${of.name}, but later`, text: `${of.text} Not before the autumn, once the first month was looked at.` };
  const round = { n: lab.rounds + 1, source: "hand", at: new Date().toISOString(), changed: [{ id: of.id, what: "changed", was: { name: of.name, text: of.text } }] };
  return { lab: { ...lab, rev: lab.rev + 1, rounds: round.n, last: round, points: lab.points.map((p) => (p.id === of.id ? { ...p, ...said } : p)) } as unknown as Lab, rounds: [round] };
}

/** Takes the option of that number of the question on show. */
function take(i: number) {
  const { lab: now, ask: id } = useLab.getState();
  const ask = askOf(now!, id)!;
  const next = after(now!, ask, ask.options[i]!);
  useLab.setState({ lab: next, ask: next.asks[0]?.id ?? null, told: { round: next.last!, before: now! } });
}

async function begin() {
  const { default: lab } = await designs[`./designs/${asked.get("design") ?? "clinic"}.json`]!();
  setLocale(asked.get("lang") === "ar" ? "ar" : "en");
  applyLocale(asked.get("lang") === "ar" ? "ar" : "en");
  useView.setState({ view: "canvas" });
  const on = asked.has("offer") ? lab.asks[Number(asked.get("offer"))]! : null;
  const offer = on && { id: "o", why: "own", at: "", basis_rev: lab.rev, parts: partsOf(on.options[0]!.changes) };
  const empty = { areas: [], points: [], links: [], clashes: [], ideas: [], asks: [], rounds: 0 };
  const { lab: as, rounds } = asked.has("again") ? reworded(lab) : { lab, rounds: [] };
  // no daemon: only its rounds are answered
  sessionStorage.setItem("athena.connection", JSON.stringify({ port: 1, token: "bench" }));
  const own = window.fetch.bind(window);
  window.fetch = async (to, how) => (String(to instanceof Request ? to.url : to).includes("/rounds") ? new Response(JSON.stringify({ rounds }), { headers: { "content-type": "application/json" } }) : own(to, how));
  const clashes = asked.has("clash") ? [{ id: "c_bench", a: lab.points[4]!.id, b: lab.points[30]!.id, why: "Both cannot be done by the same person in the same week." }] : lab.clashes;
  // as many decisions as asked for: those there are again, under names of their own
  const points = [...as.points];
  for (let i = 0; points.length < Number(asked.get("points") ?? 0); i++) points.push({ ...as.points[i % as.points.length]!, id: `p_more_${i}`, name: `${as.points[i % as.points.length]!.name} ${i + 1}` });
  const start = { ...as, points, clashes, ...(asked.has("begun") ? empty : {}), ...(offer ? { offer } : {}) } as unknown as Lab;
  useLab.setState({ id: lab.space_id, lab: start, ask: start.asks[0]?.id ?? null });
  Object.assign(window, {
    bench: {
      lab: start,
      state: useLab,
      ask: (i: number) => useLab.setState({ ask: lab.asks[i]!.id }),
      take,
      lead: () => useLead.getState().lead,
      grown: () => useLab.setState({ lab: { ...lab, rev: start.rev + 1 }, ask: lab.asks[0]!.id }),
    },
  });
  // nobody moved anything yet
  useGround.setState({ ready: true });
  const wears = worn({ palette: PALETTE[(asked.get("light") as keyof typeof PALETTE | null) ?? "night"], form: (asked.get("her") as AthenaForm | null) ?? "first", accent: "own" });
  createRoot(document.querySelector("#root")!).render(
    <div data-lumen="" {...wears} style={{ ...wears.style, position: "fixed", inset: 0, display: "grid", gridTemplateRows: "minmax(0, 1fr)", padding: "6px 12px 12px", "--lm-gutter": "12px", "--lm-gap": "12px", color: "var(--lm-ink)", font: "400 14px var(--lm-sans)" } as CSSProperties}>
      <Stage />
    </div>,
  );
}
void begin();
