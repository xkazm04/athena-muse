// The view from above as a sheet: the window is dealt to the areas, each as large as its share of the design, and in each
// the places stand like a table of contents, a name on a line as long as what lies under it. A press picks a place to
// talk about, its number opens it over the whole window. What something new would touch is lit where it stands,
// with the reason under it.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type WheelEvent } from "react";
import { bare } from "../../../mind/find";
import type { AboveDesign, AboveProps, ImpactHow } from "../../design";
import "./above.css";
import { chain, HOWS, indexOf, reach, restsOf, sheet, STATES, within, type Index, type Rest, type Row, type Sheet, type Spot } from "./lay";
import { W } from "./words";

const keyOf = (r: Row): string => `${r.kind}:${r.id}`;
const FOUND_MOST = 40;

/** The line after a name: as long as what lies under it, and drawn as that is: decided, proposed, waiting, not written. */
function Lead({ spot, most }: { spot: Spot; most: number }) {
  return (
    <span className="abf-lead" style={{ maxInlineSize: most }} aria-hidden="true">
      {STATES.map((st) => {
        const count = spot.tally[st] - (spot.state === st && !spot.added ? 1 : 0);
        return count > 0 ? <i key={st} data-s={st} style={{ flexGrow: count }} /> : null;
      })}
    </span>
  );
}

interface Marks {
  at: string;
  picked: ReadonlySet<string>;
  found: ReadonlySet<string> | null;
  struck: ReadonlySet<string>;
  spoken: readonly string[];
  impact: boolean;
  tab: string;
}

const Lands = memo(function Lands({ ix, design, sh, marks, most, focus }: { ix: Index; design: AboveDesign; sh: Sheet; marks: Marks; most: number; focus: string }) {
  const path = (id: string) =>
    chain(ix, id)
      .slice(1, -1)
      .reverse()
      .map((c) => ix.spots.get(c)!.name);
  const big = Math.max(1, ...sh.lands.map((l) => ix.spots.get(l.id)!.size));
  return (
    <>
      {sh.lands.map((land, li) => {
        const top = ix.spots.get(land.id)!;
        const hue = design.hues[top.area];
        const by: Record<ImpactHow, number> = { clash: 0, changes: 0, again: 0, helps: 0 };
        if (marks.impact) for (const h of ix.hits.values()) if (within(ix, h.id, land.id)) by[h.how]++;
        const touched = HOWS.some((h) => by[h]);
        return (
          <div key={land.id} className="abf-land" data-area-hue={hue === undefined ? undefined : ""} data-untouched={marks.impact && !touched ? "" : undefined} style={hue === undefined ? undefined : ({ "--lm-hue": hue } as CSSProperties)}>
            {sh.rows
              .filter((r) => r.land === li)
              .map((r) => {
                const s = ix.spots.get(r.id)!;
                const k = keyOf(r);
                const tabIndex = marks.tab === k ? 0 : -1;
                if (r.kind === "more")
                  return (
                    <button key={k} className="abf-more" data-key={k} data-id={r.id} data-act="open" tabIndex={tabIndex} style={{ insetInlineStart: r.x + r.indent, top: r.y, blockSize: r.h }} aria-label={`${W.more(r.more)}. ${W.openHere}: ${s.name}`}>
                      {W.more(r.more)}
                    </button>
                  );
                const hit = marks.impact ? ix.hits.get(r.id) : undefined;
                const here = r.id === marks.at;
                const said = marks.spoken.indexOf(r.id);
                const under = s.size - (s.added ? 0 : 1);
                const label = W.row({ name: s.name, state: s.state, under, path: path(r.id), here, fresh: s.added, how: hit?.how, why: hit?.why, out: marks.struck.has(r.id) });
                if (r.kind === "head")
                  return (
                    <div key={k} className="abf-head" data-how={hit?.how} data-here={here ? "" : undefined} data-picked={marks.picked.has(r.id) ? "" : undefined} data-spoken={said >= 0 ? "" : undefined} style={{ insetInlineStart: r.x, top: r.y, inlineSize: r.w, blockSize: r.h }}>
                      <button className="abf-name" data-key={k} data-id={r.id} data-act="pick" tabIndex={tabIndex} aria-pressed={marks.picked.has(r.id)} aria-label={label}>
                        {hit && <i className="abf-mark" data-how={hit.how} />}
                        <span className="abf-nm">{s.name}</span>
                      </button>
                      <Lead spot={s} most={Math.max(24, Math.round(0.86 * r.w * Math.sqrt(s.size / big)))} />
                      {under > 0 && r.id !== focus ? (
                        <button className="abf-n" data-id={r.id} data-act="open" tabIndex={-1} aria-label={`${W.openHere}: ${s.name}, ${W.places(s.size)}`}>
                          {s.size.toLocaleString("en")}
                        </button>
                      ) : (
                        <span className="abf-n">{s.size.toLocaleString("en")}</span>
                      )}
                      {touched && (
                        <span className="abf-tally" role="img" aria-label={W.hitsIn(by)} title={W.hitsIn(by)}>
                          {HOWS.flatMap((h) => Array.from({ length: by[h] }, (_, i) => <i key={h + i} className="abf-mark" data-how={h} />))}
                        </span>
                      )}
                    </div>
                  );
                const wide = r.w - r.indent;
                return (
                  <div
                    key={k}
                    className="abf-row"
                    data-rel={Math.min(r.rel, 2)}
                    data-lines={r.lines > 1 ? r.lines : undefined}
                    data-state={s.added ? "new" : s.state}
                    data-how={hit?.how}
                    data-here={here ? "" : undefined}
                    data-picked={marks.picked.has(r.id) ? "" : undefined}
                    data-out={marks.struck.has(r.id) ? "" : undefined}
                    data-spoken={said >= 0 ? "" : undefined}
                    data-found={marks.found?.has(r.id) ? "" : undefined}
                    data-dim={(marks.found && !marks.found.has(r.id)) || (marks.impact && !hit && !s.added) ? "" : undefined}
                    style={{ insetInlineStart: r.x + r.indent, top: r.y, inlineSize: wide, blockSize: r.h }}
                  >
                    <div className="abf-line">
                      <button className="abf-name" data-key={k} data-id={r.id} data-act="pick" tabIndex={tabIndex} aria-pressed={marks.picked.has(r.id)} aria-label={label}>
                        {hit ? <i className="abf-mark" data-how={hit.how} /> : s.added ? <i className="abf-mark" data-how="new" /> : here ? <i className="abf-mark" data-how="here" /> : null}
                        <span className="abf-nm">{s.name}</span>
                      </button>
                      {under > 0 && (
                        <>
                          <Lead spot={s} most={Math.max(10, Math.round(0.62 * wide * Math.sqrt(under / most)))} />
                          <button className="abf-n" data-id={r.id} data-act="open" tabIndex={-1} aria-label={`${W.openHere}: ${s.name}, ${W.under(under)}`}>
                            {under.toLocaleString("en")}
                          </button>
                        </>
                      )}
                      {here && <span className="abf-tag">{W.here}</span>}
                      {s.added && <span className="abf-tag">{W.fresh}</span>}
                      {said >= 0 && <span className="abf-tag abf-tag--her">{said + 1}</span>}
                    </div>
                    {r.why > 0 && hit && (
                      <p className="abf-why" style={{ WebkitLineClamp: r.why }}>
                        <b>{W.how[hit.how]}</b> {hit.why}
                      </p>
                    )}
                    {r.text > 0 && (
                      <p className="abf-text" style={{ WebkitLineClamp: r.text }}>
                        {s.text}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        );
      })}
    </>
  );
});

/** What rests on what, drawn from name to name. A line ends in a dot at what is rested on. */
function Ties({ sh, rests, w, h }: { sh: Sheet; rests: readonly Rest[]; w: number; h: number }) {
  const seen = new Set<string>();
  const lines: { d: string; x: number; y: number; far: number; key: string }[] = [];
  for (const t of rests) {
    const a = sh.where(t.from);
    const b = sh.where(t.to);
    if (!a || !b || a === b) continue;
    const key = `${keyOf(a)}>${keyOf(b)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ax = a.x + a.indent - 5;
    const ay = a.y + Math.min(a.h, 24) / 2;
    const bx = b.x + b.indent - 5;
    const by = b.y + Math.min(b.h, 24) / 2;
    const bow = Math.max(18, Math.min(70, Math.abs(by - ay) * 0.3 + Math.abs(bx - ax) * 0.12));
    lines.push({ d: `M${ax} ${ay}C${ax - bow} ${ay} ${bx - bow} ${by} ${bx} ${by}`, x: bx, y: by, far: t.far, key });
  }
  return (
    <svg className="abf-ties" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {lines.map((l) => (
        <g key={l.key} data-far={l.far}>
          <path d={l.d} />
          <circle cx={l.x} cy={l.y} r={l.far === 1 ? 3 : 2} />
        </g>
      ))}
    </svg>
  );
}

export function Above({ design, at, impact, spoken, onGo, onSay, onTake, onLeave, onClose }: AboveProps) {
  const ix = useMemo(() => indexOf(design, impact), [design, impact]);
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0, k: 1, rtl: false });
  const [focus, setFocus] = useState(ix.root);
  const [origin, setOrigin] = useState("50% 50%");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [typed, setTyped] = useState("");
  const [words, setWords] = useState("");
  const [out, setOut] = useState<{ of: string | undefined; ids: ReadonlySet<string> }>({ of: undefined, ids: new Set() });
  const [point, setPoint] = useState<string | null>(null);
  const [allTies, setAllTies] = useState(false);
  const [tab, setTab] = useState("");
  const timer = useRef(0);
  const wheeled = useRef(0);

  const top = ix.spots.has(focus) ? focus : ix.root;
  const struck = out.of === impact?.id ? out.ids : EMPTY;

  // something new on the table is first seen whole
  const impactId = impact?.id;
  useEffect(() => {
    if (impactId !== undefined) setFocus(ix.root);
  }, [impactId, ix.root]);

  useLayoutEffect(() => {
    const el = map.current;
    if (!el) return;
    const read = () => {
      const k = parseFloat(getComputedStyle(root.current!).fontSize) / 13 || 1;
      setBox((b) => {
        const next = { w: el.clientWidth, h: el.clientHeight, k: Math.round(k * 100) / 100, rtl: getComputedStyle(el).direction === "rtl" };
        return next.w === b.w && next.h === b.h && next.k === b.k && next.rtl === b.rtl ? b : next;
      });
    };
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const found = useMemo(() => {
    const parts = bare(typed).split(/\s+/).filter(Boolean);
    if (!parts.length) return null;
    const all = [...ix.spots.values()].filter((s) => s.id !== ix.root && within(ix, s.id, top));
    const has = (text: string) => parts.every((p) => bare(text).includes(p));
    const named = all.filter((s) => has(s.name));
    const rest = all.filter((s) => !named.includes(s) && has(`${s.name} ${s.text}`));
    return [...named, ...rest].map((s) => s.id);
  }, [typed, ix, top]);
  const foundSet = useMemo(() => (found ? new Set(found) : null), [found]);

  const sh = useMemo(() => {
    const must = new Set<string>([at, ...picked]);
    const lit = new Map<string, number>();
    if (impact) {
      for (const h of ix.hits.values()) lit.set(h.id, h.how === "clash" ? 0 : h.how === "changes" ? 1 : 2);
      for (const p of impact.added) lit.set(p.id, 2);
    }
    found?.slice(0, FOUND_MOST).forEach((id, i) => lit.has(id) || lit.set(id, i < 12 ? 1 : 2));
    return box.w > 0 ? sheet(ix, top, box.w, box.h, { must, lit, reasons: true, k: box.k }) : null;
  }, [ix, top, box, at, picked, found, impact]);

  const most = useMemo(() => Math.max(1, ...(sh?.rows.filter((r) => r.kind === "place").map((r) => ix.spots.get(r.id)!.size - 1) ?? [])), [sh, ix]);
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const stop = sh?.rows.some((r) => keyOf(r) === tab) ? tab : sh?.named.has(at) ? `${sh.where(at)!.kind}:${at}` : sh?.rows[0] ? keyOf(sh.rows[0]) : "";
  const marks = useMemo<Marks>(() => ({ at, picked: pickedSet, found: foundSet, struck, spoken, impact: !!impact, tab: stop }), [at, pickedSet, foundSet, struck, spoken, impact, stop]);

  const open = useCallback(
    (id: string) => {
      const s = ix.spots.get(id);
      if (!s?.kids.length) return;
      const r = sh?.where(id);
      if (r && box.w) setOrigin(`${Math.round(((r.x + r.w / 2) / box.w) * 100)}% ${Math.round(((r.y + r.h / 2) / box.h) * 100)}%`);
      setFocus(id);
      setPoint(null);
    },
    [ix, sh, box],
  );
  const up = useCallback(() => {
    const s = ix.spots.get(top);
    if (!s || s.up === null) return false;
    setOrigin("50% 50%");
    setFocus(s.up);
    setPoint(null);
    return true;
  }, [ix, top]);
  const pick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const strike = (ids: readonly string[]) => {
    const part = ids.filter((id) => ix.hits.has(id) || ix.spots.get(id)?.added);
    if (!impact || !part.length) return;
    const all = part.every((id) => struck.has(id));
    const next = new Set(struck);
    for (const id of part) {
      if (all) next.delete(id);
      else next.add(id);
    }
    setOut({ of: impact.id, ids: next });
  };
  const moveTo = (key: string) => {
    setTab(key);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus());
  };

  const target = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>("[data-id]");
  const onClick = (e: MouseEvent) => {
    const el = target(e);
    if (!el) return;
    const id = el.dataset["id"]!;
    if (el.dataset["act"] === "open") open(id);
    else pick(id);
    if (el.dataset["key"]) setTab(el.dataset["key"]);
  };
  const onDouble = (e: MouseEvent) => {
    const el = target(e);
    if (el?.dataset["act"] === "pick") onGo(el.dataset["id"]!);
  };
  const onOver = (e: PointerEvent) => {
    const id = target(e)?.dataset["id"] ?? null;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPoint(id), id ? 120 : 220);
  };
  const onFocus = (e: { target: EventTarget }) => {
    const el = target(e);
    if (el?.matches(":focus-visible")) {
      window.clearTimeout(timer.current);
      setPoint(el.dataset["id"] ?? null);
    }
  };
  const onWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) < 20 || e.timeStamp - wheeled.current < 450) return;
    wheeled.current = e.timeStamp;
    if (e.deltaY > 0) return void up();
    const el = map.current!.getBoundingClientRect();
    const x = box.rtl ? el.right - e.clientX : e.clientX - el.left;
    const y = e.clientY - el.top;
    const land = sh?.lands.find((l) => x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h);
    if (land && land.id !== top) open(land.id);
  };
  const onKey = (e: KeyboardEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-key]");
    if (!el || !sh || e.ctrlKey || e.metaKey || e.altKey) return;
    const stops = sh.rows;
    const i = stops.findIndex((r) => keyOf(r) === el.dataset["key"]);
    const cur = stops[i];
    if (!cur) return;
    const side = (dir: number) => {
      const xs = [...new Set(stops.map((r) => r.x))].sort((a, b) => a - b);
      const x = xs[xs.indexOf(cur.x) + dir];
      if (x === undefined) return undefined;
      return stops.filter((r) => r.x === x).sort((a, b) => Math.abs(a.y - cur.y) - Math.abs(b.y - cur.y))[0];
    };
    const flip = box.rtl ? -1 : 1;
    const next = e.key === "ArrowDown" ? stops[i + 1] : e.key === "ArrowUp" ? stops[i - 1] : e.key === "ArrowRight" ? side(flip) : e.key === "ArrowLeft" ? side(-flip) : e.key === "Home" ? stops[0] : e.key === "End" ? stops[stops.length - 1] : undefined;
    const key = e.key.toLowerCase();
    if (next) moveTo(keyOf(next));
    else if (e.key === "Enter" && cur.kind === "more") open(cur.id);
    else if (e.key === "Enter") onGo(cur.id);
    else if (key === "o" || key === "+") open(cur.id);
    else if (key === "x" && cur.kind !== "more") strike([cur.id]);
    else if (key === "c" && impact) stepTo("clash", cur.id);
    else if (key === "/") root.current?.querySelector<HTMLElement>(".abf-find input")?.focus();
    else if (e.key === "Backspace") up();
    else return;
    e.preventDefault();
  };
  /** The next place the new thing touches in this way, after the one given. */
  const stepTo = (how: ImpactHow, after: string | null) => {
    const ids = [...ix.hits.values()]
      .filter((h) => h.how === how)
      .map((h) => h.id)
      .sort((a, b) => ix.spots.get(a)!.nth - ix.spots.get(b)!.nth);
    const id = ids[(ids.indexOf(after ?? "") + 1) % ids.length];
    const r = id === undefined ? undefined : sh?.where(id);
    if (r) {
      moveTo(keyOf(r));
      setPoint(r.id);
    }
  };
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    if (typed) setTyped("");
    else if (picked.length) setPicked([]);
    else if (!up()) onClose();
    e.preventDefault();
  };

  const rests = useMemo(() => {
    if (allTies) return design.ties.filter((t) => ix.spots.has(t.from) && ix.spots.has(t.to)).map((t) => ({ ...t, far: 2 as const }));
    return [];
  }, [allTies, design, ix]);
  const shown = point ?? (picked.length === 1 ? picked[0]! : null);
  const near = useMemo(() => (shown && ix.spots.has(shown) ? restsOf(ix, design, shown) : []), [shown, ix, design]);

  const crumbs = chain(ix, top).reverse();
  const whole = ix.spots.get(ix.root);
  const name = (id: string) => ix.spots.get(id)?.name ?? "";
  const got = impact ? reach(ix, impact) : null;
  const one = picked.length === 1 ? ix.spots.get(picked[0]!) : undefined;
  const pickedHits = picked.filter((id) => ix.hits.has(id) || ix.spots.get(id)?.added);
  const send = () => {
    if (!words.trim()) return;
    onSay(words.trim(), picked);
    setWords("");
  };

  return (
    <div ref={root} className="abf" data-impact={impact ? "" : undefined} onKeyDown={onEscape} role="group" aria-label={W.view}>
      <header className="abf-top">
        <nav className="abf-crumbs" aria-label={W.whole}>
          {crumbs.map((id, i) =>
            i === crumbs.length - 1 ? (
              <b key={id}>{name(id)}</b>
            ) : (
              <button key={id} onClick={() => (setOrigin("50% 50%"), setFocus(id))}>
                {name(id)}
              </button>
            ),
          )}
        </nav>
        {got ? (
          <div className="abf-reach">
            {HOWS.filter((h) => got.by[h]).map((h) => (
              <button key={h} data-how={h} onClick={() => stepTo(h, point)}>
                <i className="abf-mark" data-how={h} />
                {W.count(h, got.by[h])}
              </button>
            ))}
            {got.added > 0 && (
              <span className="abf-count">
                <i className="abf-mark" data-how="new" />
                {W.added(got.added)}
              </span>
            )}
          </div>
        ) : (
          whole && (
            <p className="abf-sum">
              <span>{W.summary(ix.spots.get(top)!.size, ix.spots.get(top)!.tally.open, ix.spots.get(top)!.tally.empty)}</span>
              {STATES.map((st) => (
                <span key={st} className="abf-key">
                  <i data-s={st} />
                  {W.state[st]}
                </span>
              ))}
            </p>
          )
        )}
        <div className="abf-tools">
          {design.ties.length > 0 && (
            <button className="abf-quiet" aria-pressed={allTies} onClick={() => setAllTies((v) => !v)}>
              {W.ties}
            </button>
          )}
          <label className="abf-find">
            <input
              value={typed}
              placeholder={W.find}
              aria-label={W.find}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                const first = found?.[0] === undefined ? undefined : sh?.where(found[0]);
                if (e.key === "Enter" && first) moveTo(keyOf(first));
              }}
            />
            {found && <span role="status">{W.found(found.length)}</span>}
          </label>
          <button className="abf-quiet" onClick={onClose}>
            {W.back}
          </button>
        </div>
        {impact && (
          <div className="abf-new" role="status">
            <p className="abf-says">{impact.says}</p>
            <p className="abf-said">
              <b>{got && W.reach(got.hits, got.places, got.areas, got.of, got.added)}</b>
              <span>
                {W.youSaid}: {impact.said}
              </span>
            </p>
            <p className="abf-sr">{got && W.hitsIn(got.by)}.</p>
          </div>
        )}
      </header>

      <div ref={map} className="abf-map" onClick={onClick} onDoubleClick={onDouble} onPointerOver={onOver} onPointerLeave={onOver} onFocus={onFocus} onKeyDown={onKey} onWheel={onWheel}>
        {sh && (
          <div key={top} className="abf-sheet" style={{ transformOrigin: origin }}>
            <Ties sh={sh} rests={rests} w={box.w} h={box.h} />
            <Lands ix={ix} design={design} sh={sh} marks={marks} most={most} focus={top} />
            <Ties sh={sh} rests={near} w={box.w} h={box.h} />
            {spoken.map((id, i) => {
              const r = sh.named.has(id) ? undefined : sh.where(id);
              return r ? (
                <span key={id} className="abf-ghost" style={{ insetInlineStart: r.x + r.indent + 14, top: r.y + 22 * box.k + 20 * i }}>
                  <i>{i + 1}</i>
                  {name(id)}
                </span>
              ) : null;
            })}
            <Lens ix={ix} design={design} sh={sh} id={point} near={near} box={box} impact={!!impact} />
          </div>
        )}
      </div>

      <footer className="abf-foot">
        {impact?.ask && (
          <p className="abf-ask">
            <span>{W.asks}</span> {impact.ask}
          </p>
        )}
        <form
          className="abf-say"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {picked.length > 0 && (
            <span className="abf-about">
              {W.about(picked.map(name))}
              <button type="button" aria-label={W.unpick} title={W.unpick} onClick={() => setPicked([])}>
                {"\u00d7"}
              </button>
            </span>
          )}
          <input value={words} aria-label={picked.length ? W.sayAbout(picked.map(name)) : impact ? W.sayAnswer : W.sayNew} placeholder={picked.length ? W.sayAbout(picked.map(name)) : impact ? W.sayAnswer : W.sayNew} onChange={(e) => setWords(e.target.value)} />
          <button type="submit" className="abf-quiet" disabled={!words.trim()}>
            {W.send}
          </button>
        </form>
        <div className="abf-acts">
          {one && (
            <button className="abf-quiet" onClick={() => onGo(one.id)}>
              {W.goThere}
            </button>
          )}
          {one && one.kids.length > 0 && one.id !== top && (
            <button className="abf-quiet" onClick={() => open(one.id)}>
              {W.openHere}
            </button>
          )}
          {impact && pickedHits.length > 0 && (
            <button className="abf-quiet" onClick={() => strike(pickedHits)}>
              {pickedHits.every((id) => struck.has(id)) ? W.backIn : W.out}
            </button>
          )}
          {impact && (
            <>
              <button className="abf-main" onClick={() => onTake([...struck])}>
                {struck.size ? W.takeWithout(struck.size) : W.take}
              </button>
              <button className="abf-quiet" onClick={onLeave}>
                {W.leave}
              </button>
            </>
          )}
          {!impact && !one && <span className="abf-keys">{W.keys}</span>}
        </div>
      </footer>
    </div>
  );
}

const EMPTY: ReadonlySet<string> = new Set();

/** What is pointed at, read where it stands: its whole name, where it lies, its text, the reason, what it rests on. */
function Lens({ ix, design, sh, id, near, box, impact }: { ix: Index; design: AboveDesign; sh: Sheet; id: string | null; near: readonly Rest[]; box: { w: number; h: number; k: number }; impact: boolean }) {
  const s = id ? ix.spots.get(id) : undefined;
  const r = id ? sh.where(id) : undefined;
  if (!s || !r || r.id !== s.id) return null;
  const hit = impact ? ix.hits.get(s.id) : undefined;
  const path = chain(ix, s.id)
    .slice(1, -1)
    .reverse()
    .map((c) => ix.spots.get(c)!.name);
  const names = (ids: string[]) => [...new Set(ids)].map((x) => ix.spots.get(x)!.name);
  const on = names(near.filter((t) => t.far === 1 && within(ix, t.from, s.id)).map((t) => t.to));
  const by = names(near.filter((t) => t.far === 1 && within(ix, t.to, s.id)).map((t) => t.from));
  const whys = design.ties.filter((t) => t.from === s.id && t.why).map((t) => t.why!);
  const wide = Math.min(box.w, Math.max(320 * box.k, r.w));
  const x = Math.max(0, Math.min(box.w - wide, r.x + (r.kind === "head" ? 0 : r.indent) - 12));
  const below = r.y + Math.min(r.h, 26 * box.k) + 4;
  const low = below > box.h * 0.62;
  return (
    <div className="abf-lens" style={{ insetInlineStart: x, inlineSize: wide, ...(low ? { bottom: box.h - r.y + 4 } : { top: below }) }} aria-hidden="true">
      <p className="abf-lens-name">
        {s.name}
        <span>{s.added ? W.fresh : W.state[s.state]}</span>
      </p>
      {path.length > 0 && <p className="abf-lens-in">{W.inside(path)}</p>}
      {s.text && r.text === 0 && <p>{s.text}</p>}
      {hit && r.why === 0 && (
        <p className="abf-lens-why" data-how={hit.how}>
          <b>{W.how[hit.how]}</b> {hit.why}
        </p>
      )}
      {on.length > 0 && <p className="abf-lens-ties">{W.restsOn(on)}</p>}
      {by.length > 0 && <p className="abf-lens-ties">{W.carries(by)}</p>}
      {whys.slice(0, 2).map((w) => (
        <p key={w} className="abf-lens-ties">
          {w}
        </p>
      ))}
    </div>
  );
}
