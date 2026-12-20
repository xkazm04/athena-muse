// Relay's five panels on the Lumen stage: the critical path, the forecast, the levers, the signals
// and the agents at work. They draw what the simulated model says; the stage decides when they appear.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Count, Spark, Typed } from "./parts";
import {
  addWorkdays,
  dayOf,
  int,
  LEVERS,
  pct,
  pp,
  SIGNALS,
  STREAMS,
  TODAY,
  type Forecast,
  type LeverId,
  type Levers,
  type Signal,
  type Stream,
  type StreamId,
} from "./relay";

export type PanelId = "web" | "forecast" | "levers" | "signals" | "agents";
export type PanelState = "pending" | "composing" | "ready";

export interface PanelDef {
  id: PanelId;
  title: string;
  sub: string;
  tag?: string;
  wait: string;
  /** Blueprint: the saved component, what it binds to, where its data comes from. */
  component: string;
  binding: string;
  source: string;
  origin: "saved" | "new";
}

export const PANELS: PanelDef[] = [
  { id: "web", title: "Critical path", sub: "How often each stream sets the date", tag: "Tracker", wait: "Reading the tracker…",
    component: "dependency.web@2", binding: "tracker.streams → simulate().criticality", source: "Tracker · 214 issues", origin: "saved" },
  { id: "forecast", title: "Forecast", sub: "2,000 simulated schedules from 8 weeks of team pace", tag: "Simulation", wait: "Simulating schedules…",
    component: "forecast.distribution@3", binding: "simulate(levers) → hist, p, p50, p85", source: "Tracker history · computed on device", origin: "saved" },
  { id: "levers", title: "Levers", sub: "Changes your leads could make, tested against the same runs", wait: "Testing changes…",
    component: "levers.list@1", binding: "levers × impacts(selection)", source: "Proposed by Athena · checked with owners’ calendars", origin: "new" },
  { id: "signals", title: "Signals", sub: "Last 14 days", tag: "CI · Beta", wait: "Checking CI and beta…",
    component: "signals.sparkrows@4", binding: "ci.flaky, beta.crashfree, tracker.p1, runbooks", source: "CI · Beta · Runbooks", origin: "saved" },
  { id: "agents", title: "Agents at work", sub: "Sandboxed on this computer", wait: "Checking workers…",
    component: "agents.lanes@2", binding: "workers.active(project)", source: "Local service", origin: "saved" },
];

/** A glass panel: a dashed reservation while pending, a scan sweep while composing, then its content. */
export function Panel({ def, state, children }: { def: PanelDef; state: PanelState; children: ReactNode }) {
  // The class never changes, so the stage can light a panel without React taking it back.
  return (
    <section className="lx-panel" data-panel={def.id} data-state={state} data-wait={def.wait} style={{ gridArea: def.id }} aria-busy={state !== "ready"}>
      <i className="lx-shimmer" />
      {state === "composing" && <i className="lx-scan" />}
      <header className="lx-ph">
        <span className="lx-pt">{def.title}</span>
        <span className="lx-ps">{def.sub}</span>
        <span className="lx-sp" />
        {def.tag && <span className="lx-tag">{def.tag}</span>}
      </header>
      <div className="lx-pb">{children}</div>
      <div className="lx-bp">
        <b>{def.title}</b>
        <span className={def.origin === "new" ? "lx-o lx-new" : "lx-o"}>{def.origin === "new" ? "New branch · composed now" : "Saved view · reused"}</span>
        <dl>
          <dt>component</dt>
          <dd>{def.component}</dd>
          <dt>binds</dt>
          <dd>{def.binding}</dd>
          <dt>source</dt>
          <dd>{def.source}</dd>
          <dt>layout</dt>
          <dd>{def.origin === "new" ? "est. 1.4k tokens, validated locally" : "0 tokens · exact match"}</dd>
        </dl>
      </div>
    </section>
  );
}

// ---------- critical path ----------
const NODES: Record<StreamId, [number, number]> = {
  platform: [147, 40], identity: [62, 122], storage: [232, 122], sync: [62, 214],
  desktop: [40, 312], mobile: [147, 312], observability: [254, 312], rollout: [147, 410],
};
const SHIP: [number, number] = [147, 500];
const EDGES: [StreamId, StreamId | "ship"][] = [...STREAMS.flatMap((s) => s.deps.map((d) => [d, s.id] as [StreamId, StreamId])), ["rollout", "ship"]];
const RING = 2 * Math.PI * 19;

export function WebPanel({ f, onNode }: { f: Forecast; onNode: (s: Stream, el: Element) => void }) {
  const at = (id: StreamId | "ship") => (id === "ship" ? SHIP : NODES[id]);
  return (
    <>
      <svg viewBox="0 0 294 540" className="lx-web" role="group" aria-label="Critical path">
        <g className="lx-edges">
          {EDGES.map(([a, b]) => {
            const [x1, y1] = at(a), [x2, y2] = at(b), my = (y1 + y2) / 2;
            const k = b === "ship" ? 1 : Math.min(f.criticality[a] ?? 0, f.criticality[b] ?? 0);
            return (
              <path
                key={`${a}-${b}`}
                d={`M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`}
                className={k > 0.5 ? "lx-hot" : undefined}
                style={{ strokeWidth: 1 + 3.2 * k, opacity: 0.16 + 0.84 * k }}
              />
            );
          })}
        </g>
        <g className="lx-nodes">
          {STREAMS.map((s) => {
            const [x, y] = NODES[s.id];
            const k = f.criticality[s.id] ?? 0;
            const frac = s.done / (s.done + s.remaining);
            const open = (e: { currentTarget: Element }) => onNode(s, e.currentTarget);
            return (
              <g
                key={s.id}
                className={["lx-node", s.remaining ? "" : "lx-done", k > 0.5 ? "lx-hot" : ""].filter(Boolean).join(" ")}
                transform={`translate(${x},${y})`}
                data-node={s.id}
                data-ref={s.name}
                tabIndex={0}
                role="button"
                aria-label={`${s.name}: sets the date in ${pct(k)} of runs`}
                style={{ "--k": k } as CSSProperties}
                onClick={open}
                onKeyDown={(e) => e.key === "Enter" && open(e)}
              >
                <circle className="lx-glow" r="30" />
                <circle className="lx-disc" r="19" />
                <circle className="lx-track" r="19" />
                <circle className="lx-arc" r="19" strokeDasharray={`${RING * frac} ${RING}`} transform="rotate(-90)" />
                <text className="lx-inner" y="4">
                  {s.remaining ? String(s.remaining) : "✓"}
                </text>
                <text className="lx-name" y="36">
                  {s.name}
                </text>
                <text className="lx-when" y="49">
                  {s.remaining ? `≈ ${dayOf(f.streamMedian[s.id])}` : s.owner}
                </text>
                <g className="lx-crit" transform="translate(15,-22)" style={{ opacity: k > 0.02 && s.remaining ? 1 : 0 }}>
                  <rect x="0" y="-9" width="34" height="16" rx="8" />
                  <text x="17" y="3">
                    {Math.round(k * 100)}%
                  </text>
                </g>
              </g>
            );
          })}
          <g className="lx-ship" transform={`translate(${SHIP[0]},${SHIP[1]})`}>
            <rect x="-13" y="-13" width="26" height="26" rx="5" transform="rotate(45)" />
            <text x="26" y="-2" className="lx-name" textAnchor="start">
              Ship
            </text>
            <text x="26" y="12" className="lx-when" textAnchor="start">
              ≈ {dayOf(f.p50)}
            </text>
          </g>
        </g>
      </svg>
      <div className="lx-legend">
        <span>
          <i className="lx-l1" />
          Sets the date
        </span>
        <span>
          <i className="lx-l2" />
          Points left
        </span>
        <span>
          <i className="lx-l3" />
          Done
        </span>
      </div>
    </>
  );
}

/** What a stream's node opens: its gate, the open items and where it sits in the forecast. */
export function StreamDetail({ s, f }: { s: Stream; f: Forecast }) {
  return (
    <div>
      <h4>
        {s.name} · {s.owner}
      </h4>
      <div className="lx-muted lx-popnote">
        {s.gate}. {s.note}
      </div>
      <div className="lx-kvrow">
        <div className="lx-kv">
          <span className="lx-k">Points left</span>
          <span className="lx-v">{s.remaining}</span>
        </div>
        <div className="lx-kv">
          <span className="lx-k">Sets the date in</span>
          <span className="lx-v">{pct(f.criticality[s.id] ?? 0)}</span>
        </div>
        <div className="lx-kv">
          <span className="lx-k">Likely done</span>
          <span className="lx-v">{s.remaining ? dayOf(f.streamMedian[s.id]) : "Done"}</span>
        </div>
      </div>
      {s.open && (
        <div className="lx-ois">
          {s.open.map((o) => (
            <div key={o.code} className="lx-oi">
              <span className="lx-mono lx-muted">{o.code}</span>
              <span>{o.title}</span>
              <span className="lx-mono">{o.points} pt</span>
              {o.worker ? <span className="lx-pill lx-accent">worker</span> : <span />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- forecast ----------
const BAND: [number, number] = [10, 28];
const HIST_H = 146;
const DIAL = 2 * Math.PI * 70;
const bins = (f: Forecast) => Array.from({ length: BAND[1] - BAND[0] + 1 }, (_, i) => f.hist[i + BAND[0]] ?? 0);

/**
 * The chance to ship by the target, and the spread of simulated ship days. While `simulating`, runs
 * fall into the histogram as drops and the bars grow; `onSimulated` says the runs have all landed.
 */
export function ForecastPanel({ f, base, simulating, simulated, onSimulated }: {
  f: Forecast;
  base: Forecast;
  simulating: boolean;
  simulated: boolean;
  onSimulated: () => void;
}) {
  const hist = useRef<HTMLDivElement>(null);
  const drops = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(440);
  const [grow, setGrow] = useState(0);
  const [landed, setLanded] = useState(0);
  const done = useRef(onSimulated);
  done.current = onSimulated;

  useLayoutEffect(() => {
    const el = hist.current;
    if (!el) return;
    const measure = () => setW(Math.max(360, el.clientWidth || 440));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Drops: each falls from a random point above into the bin its run landed in.
  useEffect(() => {
    if (!simulating) return;
    const cv = drops.current, g = cv?.getContext?.("2d");
    if (!cv || !g) {
      done.current();
      return;
    }
    const b = bins(f), total = b.reduce((s, v) => s + v, 0);
    const pick = () => {
      let r = Math.random() * total;
      for (let i = 0; i < b.length; i++) if ((r -= b[i]!) <= 0) return i;
      return b.length - 1;
    };
    const ms = 2200, t0 = performance.now(), bw = w / b.length;
    const falling: { i: number; x0: number; born: number }[] = [];
    let raf = 0;
    // Each frame reads the clock itself: a frame's own timestamp may count from another origin.
    const frame = () => {
      const now = performance.now();
      const t = Math.max(0, (now - t0) / ms);
      if (t < 1) for (let k = 0; k < 5; k++) falling.push({ i: pick(), x0: Math.random() * w, born: now });
      g.clearRect(0, 0, cv.width, cv.height);
      g.save();
      g.scale(2, 2);
      g.fillStyle = "#5be7ff";
      for (const d of falling) {
        const a = (now - d.born) / 700;
        if (a > 1) continue;
        const tx = d.i * bw + bw / 2, e = 1 - Math.pow(1 - a, 3);
        g.globalAlpha = 1 - a * 0.7;
        g.beginPath();
        g.arc(d.x0 + (tx - d.x0) * e, -6 + (HIST_H - 10) * a * a, 1.6, 0, 7);
        g.fill();
      }
      g.restore();
      setGrow(Math.min(1, t));
      setLanded(Math.round(f.trials * Math.min(1, t)));
      if (t < 1.35) raf = requestAnimationFrame(frame);
      else {
        g.clearRect(0, 0, cv.width, cv.height);
        done.current();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      g.clearRect(0, 0, cv.width, cv.height);
    };
    // One shower per simulation; a later change of width or forecast does not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulating]);

  const frac = simulated ? 1 : Math.max(0, Math.min(1, grow));
  const b = bins(f), bb = bins(base);
  const max = Math.max(...b, ...bb, 1), n = b.length, bw = w / n;
  const x = (i: number) => i * bw;
  const y = (v: number) => HIST_H - (v / max) * (HIST_H - 18) * frac;
  const ti = f.targetDay - BAND[0];
  const changed = f !== base;
  // The axis names each Monday among the ship days.
  const mondays = b.slice(0, n - 2).flatMap((_, i) => (addWorkdays(TODAY, i + BAND[0]).getDay() === 1 ? [i + BAND[0]] : []));
  const mark = (d: number, cls: string) => {
    const i = d - BAND[0];
    if (i < 0 || i >= n) return null;
    const mx = x(i) + bw / 2, top = y(b[i]!);
    return (
      <g key={cls}>
        <line className={`lx-mk lx-${cls}`} x1={mx} x2={mx} y1={top - 4} y2={top - 16} />
        <circle className={`lx-mkd lx-${cls}`} cx={mx} cy={top - 19} r="3.2" />
      </g>
    );
  };
  let ghost = `M0,${HIST_H}`;
  bb.forEach((v, i) => (ghost += `L${x(i)},${y(v)}L${x(i + 1)},${y(v)}`));

  return (
    <div className="lx-fgrid">
      <div className={f.p >= 0.8 ? "lx-dial lx-ok" : "lx-dial"} data-ref="Ship chance" data-dial="">
        <div className="lx-ringwrap">
          <svg viewBox="0 0 160 160" aria-hidden="true">
            <defs>
              <linearGradient id="lx-rg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#5be7ff" />
                <stop offset="1" stopColor="#8c7cff" />
              </linearGradient>
            </defs>
            <circle className="lx-rt" cx="80" cy="80" r="70" />
            <circle className="lx-rticks" cx="80" cy="80" r="62" />
            <circle className="lx-rv" cx="80" cy="80" r="70" transform="rotate(-90 80 80)" style={{ strokeDasharray: `${DIAL * (simulated ? f.p : 0)} ${DIAL}` }} />
          </svg>
          <div className="lx-rnum">
            <span className="lx-pv lx-num">
              <Count value={simulated ? Math.round(f.p * 100) : 0} />
            </span>
            <small>%</small>
          </div>
        </div>
        <div className="lx-rcap">
          chance to ship by<b> Thu 18 Mar</b>
        </div>
      </div>
      <div className="lx-fright">
        <div className="lx-hist" ref={hist} data-ref="Ship-date distribution">
          <svg viewBox={`0 0 ${w} ${HIST_H + 26}`} className="lx-hs" role="img" aria-label={`Simulated ship days: most likely ${dayOf(f.p50)}, 85% by ${dayOf(f.p85)}`}>
            {[1, 2, 3].map((k) => {
              const gy = HIST_H - (k * (HIST_H - 18)) / 3;
              return <line key={k} className="lx-hg" x1="0" x2={w} y1={gy} y2={gy} />;
            })}
            <rect className="lx-late" x={x(ti + 1)} y="0" width={Math.max(0, w - x(ti + 1))} height={HIST_H} />
            {b.map((v, i) => (
              <rect key={i} className={i + BAND[0] <= f.targetDay ? "lx-hb lx-in" : "lx-hb"} x={x(i) + 2} width={bw - 4} y={y(v)} height={HIST_H - y(v)} rx="3" />
            ))}
            {changed && simulated && <path className="lx-ghost" d={`${ghost}L${w},${HIST_H}`} />}
            <line className="lx-tline" x1={x(ti + 1)} x2={x(ti + 1)} y1="6" y2={HIST_H} />
            <text className="lx-tlab" x={x(ti + 1) - 6} y="14" textAnchor="end">
              Target 18 Mar
            </text>
            {mondays.map((d) => (
              <text key={d} className="lx-ax" x={x(d - BAND[0]) + 2} y={HIST_H + 21}>
                {dayOf(d)}
              </text>
            ))}
            {frac > 0 && mark(f.p50, "p50")}
            {frac > 0 && mark(f.p85, "p85")}
          </svg>
          <canvas className="lx-drops" ref={drops} width={w * 2} height={(HIST_H + 26) * 2} />
        </div>
        <div className="lx-fstats">
          <div className="lx-kv">
            <span className="lx-k">Earliest likely · 10%</span>
            <span className="lx-v lx-num">{simulated ? dayOf(f.p10) : "—"}</span>
          </div>
          <div className="lx-kv">
            <span className="lx-k">
              <i className="lx-dotp50" />
              Most likely
            </span>
            <span className="lx-v lx-num">{simulated ? dayOf(f.p50) : "—"}</span>
          </div>
          <div className="lx-kv">
            <span className="lx-k">
              <i className="lx-dotp85" />
              You can promise · 85%
            </span>
            <span className="lx-v lx-num">{simulated ? dayOf(f.p85) : "—"}</span>
          </div>
          <div className="lx-kv">
            <span className="lx-k">Simulated runs</span>
            <span className="lx-v lx-num">{int(simulated ? f.trials : landed)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- levers ----------
export function LeversPanel({ on, impacts, onToggle }: { on: Levers; impacts: Partial<Record<LeverId, number>>; onToggle: (id: LeverId) => void }) {
  return (
    <div className="lx-levers">
      {LEVERS.map((l) => {
        const v = impacts[l.id];
        const tone = v === undefined ? "lx-muted" : v > 0.02 ? "lx-good" : v < -0.02 ? "lx-bad" : "lx-muted";
        return (
          <div key={l.id} className={on[l.id] ? "lx-lever lx-on" : "lx-lever"} data-lever={l.id} data-ref={l.short}>
            <button type="button" className="lx-toggle" role="switch" aria-checked={Boolean(on[l.id])} aria-label={l.label} onClick={() => onToggle(l.id)} />
            <div className="lx-lt">
              <div className="lx-ll">{l.label}</div>
              <div className="lx-lc">{l.cost}</div>
            </div>
            <span className="lx-own">{l.owner}</span>
            <span className={`lx-imp lx-num ${tone}`} title="Change in the chance of 18 March, on the same 2,000 runs">
              {v === undefined ? "…" : pp(v)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- signals ----------
export function SignalsPanel({ onEnter, onLeave }: { onEnter: (s: Signal, row: Element) => void; onLeave: () => void }) {
  return (
    <div className="lx-sigs">
      {SIGNALS.map((s) => {
        const worse = s.better === "lower" ? s.now > s.target : s.now < s.target;
        return (
          <div key={s.id} className="lx-sg" data-signal={s.id} data-ref={s.label} title={s.detail} onMouseEnter={(e) => onEnter(s, e.currentTarget)} onMouseLeave={onLeave}>
            <div className="lx-sl">
              <div>{s.label}</div>
              <small>{s.source}</small>
            </div>
            <div>
              <Spark values={s.series} target={s.target} tone={worse ? "bad" : "good"} />
            </div>
            <div className="lx-sv">
              <b className={`lx-num ${worse ? "lx-bad" : "lx-good"}`}>
                {(s.id === "crash" ? s.now.toFixed(2) : s.now) + s.unit}
              </b>
              <small>
                goal {s.target}
                {s.unit}
              </small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- agents ----------
export type Dot = "run" | "wait" | "ok";
export interface Workers {
  /** Tests passing in the worker's sandbox, of 16. */
  ok: number;
  work: Dot;
  line: string;
  review: Dot;
  reviewLine: string;
}
export const WORKERS: Workers = {
  ok: 14,
  work: "run",
  line: "Two reconnect cases still fail. Retrying with the outbox drained first.",
  review: "wait",
  reviewLine: "Starts when the worker’s tests pass. Runs the suite again from scratch.",
};

export function AgentsPanel({ w }: { w: Workers }) {
  return (
    <div className="lx-ags">
      <div className="lx-ag lx-work" data-agent="worker" data-ref="Coding worker">
        <div className="lx-ah">
          <span className={`lx-ad lx-${w.work}`} />
          <b>Coding worker</b>
          <span className="lx-muted">Codex · sandboxed worktree</span>
        </div>
        <div className="lx-at">R-428 Replay interrupted merges</div>
        <div className="lx-ticks" aria-label={`${w.ok} of 16 tests pass`}>
          {Array.from({ length: 16 }, (_, i) => (
            <i key={i} className={i < w.ok ? "lx-ok" : undefined} />
          ))}
        </div>
        <div className="lx-am lx-mono">
          <span>{w.ok}/16 tests</span>
          <span>22 min</span>
          <span>est. $0.38</span>
          <span>
            <span className="lx-good">+84</span> <span className="lx-bad">−19</span>
          </span>
        </div>
        <div className="lx-alog lx-mono">
          <Typed text={w.line} />
        </div>
      </div>
      <div className="lx-ag lx-rev" data-agent="review">
        <div className="lx-ah">
          <span className={`lx-ad lx-${w.review}`} />
          <b>Independent review</b>
          <span className="lx-muted">Claude · read-only tools</span>
        </div>
        <div className="lx-alog lx-mono">
          <Typed text={w.reviewLine} />
        </div>
      </div>
      <div className="lx-ag lx-tri">
        <div className="lx-ah">
          <span className="lx-ad lx-ok" />
          <b>CI triage</b>
          <span className="lx-muted">On device</span>
        </div>
        <div className="lx-alog lx-mono">14 failures, 2 causes: reconnect during replay (11), clock skew in one fixture (3).</div>
      </div>
    </div>
  );
}
