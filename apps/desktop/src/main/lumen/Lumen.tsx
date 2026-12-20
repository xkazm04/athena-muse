// Lumen inside the app: the next-generation design (docs/concepts/next-gen-ui) over one mocked project,
// Relay's release readiness. Athena composes a stage, narrates as she reads, points with her lens and
// ties claims to evidence with threads; anything that leaves the computer waits in a trusted frame for
// a held signature. Nothing here is wired to the service or to a real project: it is all simulated.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from "react";
import "./lumen.css";
import { HoldButton, Icon } from "./parts";
import { dayOf, draftReply, forecastFor, impacts as impactsOf, LEVERS, MAIL, pct, pp, SOURCES, STREAM, STREAMS, TARGET, TODAY, workdays } from "./relay";
import type { Forecast, LeverId, Levers, SourceId, StreamId } from "./relay";
import { AgentsPanel, ForecastPanel, LeversPanel, Panel, PANELS, SignalsPanel, StreamDetail, WebPanel, WORKERS } from "./RelayPanels";
import type { PanelId, PanelState, Workers } from "./RelayPanels";
import { reducedMotion, Stage, type Rect } from "./stage";

type SrcState = "idle" | "reading" | "done";
type SigId = "mara" | "merge";
type SealState = "rest" | "working" | "waiting";

interface SignItem {
  id: SigId;
  title: string;
  meta: string;
  fields: [string, string][];
  checks: { t: string; warn?: boolean }[];
  action: string;
  note?: string;
  after?: string;
  /** Editable text, for a message. */
  body?: string;
}

const PROJECTS: { id: string; name: string; role: string; glyph: ReactNode }[] = [
  { id: "relay", name: "Relay", role: "Release lead", glyph: <path d="M4 8h12l-3-3M20 16H8l3 3" /> },
  { id: "art", name: "Eldervale", role: "Art director", glyph: <><path d="M3 19 9 9l4 6 3-4 5 8Z" /><circle cx="16" cy="6" r="2" /></> },
  { id: "ocr", name: "Papertrail", role: "Bookkeeping", glyph: <><path d="M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21Z" /><path d="M10 8h4M10 12h4" /></> },
  { id: "hiring", name: "Forma", role: "Hiring partner", glyph: <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.5a3 3 0 0 1 0 5.5M18 14.5c1.8.9 3 2.8 3 5" /></> },
  { id: "home", name: "Vinohrady", role: "Selling a flat", glyph: <><path d="M4 11 12 4l8 7v9H4Z" /><path d="M10 20v-5h4v5" /></> },
];

const MODELS: [string, string, string][] = [
  ["On device", "Fast", "Free, slower on long tasks"],
  ["On device", "Balanced", "Free · default"],
  ["Claude", "Deep", "est. $0.02 per answer"],
  ["OpenAI", "Balanced", "est. $0.01 per answer"],
];

const POINTS_LEFT = STREAMS.reduce((n, s) => n + s.remaining, 0);
const KICKER = ["Relay", "Release 1.0", "Wed 24 Feb", `${workdays(TODAY, TARGET)} working days to target`];
const ACCENT = { "--lx-a1": "#5be7ff", "--lx-a2": "#8c7cff", "--lx-a3": "#12306e" } as CSSProperties;

function maraItem(f: Forecast, body: string): SignItem {
  return {
    id: "mara", title: "Reply to Mara Okafor", meta: "Mail · drafted in your voice", body,
    fields: [["From", "Kai · studio mail"], ["To", `${MAIL.from}, Lumio`], ["Thread", `“Launch date?” · ${MAIL.received}`], ["Basis", `${pct(f.p)} by 18 Mar · 85% by ${dayOf(f.p85)}`]],
    checks: [
      { t: "Your twin may propose a date. It never promises one. You sign." },
      { t: "Mara is a known recipient in this thread. No one else is copied." },
      { t: "Mentions no price, contract term or internal names." },
      { t: "The draft follows the levers you choose until you edit it." },
    ],
    action: "Hold to sign and send", after: "Queued in your outbox on this computer. Simulated: nothing was sent.",
  };
}

const MERGE: SignItem = {
  id: "merge", title: "Merge R-428 into release/1.0", meta: "Patch · reviewed · +84 −19",
  fields: [["Repository", "relay · release/1.0"], ["Base", "a3f9c21 (unchanged)"], ["Change", "3 files · +84 −19"], ["Checks", "16/16 in worker · 16/16 in clean review"]],
  checks: [
    { t: "Base revision did not move while the worker ran" },
    { t: "Reviewer used read-only tools and a fresh checkout" },
    { t: "Retry limit is hard-coded at merge.rs:212. Reviewer suggests a follow-up, not a blocker.", warn: true },
    { t: "Merging does not deploy. Rollout stays a separate decision." },
  ],
  action: "Hold to merge", note: "Merging changes your repository. Simulated here.",
};

interface Step {
  source?: SourceId[];
  reveal?: PanelId;
  look?: () => Element | null;
  label?: string;
  say?: string;
  do?: () => unknown;
  wait?: number;
}
interface Prompt {
  label: string;
  match: RegExp;
  run: (asked: string) => Promise<void> | void;
}
interface PopState {
  at: Rect;
  w?: number;
  render: (f: Forecast) => ReactNode;
}

/** The frame keeps a 900 px design height and scales to the window, at least 1,280 design px wide. */
function fitWindow() {
  const W = window.innerWidth || 1280, H = window.innerHeight || 900;
  let s = H / 900;
  if (W / s < 1280) s = W / 1280;
  return { s, w: W / s, h: H / s };
}

const clockAt = (minutes: number) => {
  const m = 10 * 60 + 42 + minutes;
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve, done: false };
}

/** The whole preview. Replay starts the scene again from nothing. */
export default function Lumen({ onExit }: { onExit: () => void }) {
  const [run, setRun] = useState(0);
  return <Scene key={run} onExit={onExit} onReplay={() => setRun((r) => r + 1)} />;
}

function Scene({ onExit, onReplay }: { onExit: () => void; onReplay: () => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const threads = useRef<SVGSVGElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const voice = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stage = useRef<Stage | null>(null);

  const [fit, setFit] = useState(fitWindow);
  const scale = useRef(fit.s);
  scale.current = fit.s;
  useEffect(() => {
    const on = () => setFit(fitWindow());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  // ---- the model ----
  const base = useMemo(() => forecastFor({}), []);
  const [on, setOn] = useState<Levers>({});
  const onRef = useRef(on);
  const f = useMemo(() => forecastFor(on), [on]);
  const [imp, setImp] = useState<Partial<Record<LeverId, number>>>({});
  useEffect(() => {
    const t = setTimeout(() => setImp(impactsOf(on)), 30);
    return () => clearTimeout(t);
  }, [on]);

  // ---- the stage ----
  const [panels, setPanels] = useState(() => Object.fromEntries(PANELS.map((p) => [p.id, "pending"])) as Record<PanelId, PanelState>);
  const [sources, setSources] = useState(() => Object.fromEntries(SOURCES.map((s) => [s.id, "idle"])) as Record<SourceId, SrcState>);
  const [steps, setSteps] = useState({ n: 0, at: 0 });
  const [playing, setPlaying] = useState(true);
  const [busy, setBusy] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simulated, setSimulated] = useState(false);
  const [workers, setWorkers] = useState<Workers>(WORKERS);
  const [maraShown, setMaraShown] = useState(false);
  const [maraEdit, setMaraEdit] = useState<string | null>(null);
  const [mergeShown, setMergeShown] = useState(false);
  const [signed, setSigned] = useState<Partial<Record<SigId, string>>>({});
  const [sheet, setSheet] = useState<{ id: SigId; open: boolean } | null>(null);
  const [pop, setPop] = useState<PopState | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [blueprint, setBlueprint] = useState(false);
  const [pointing, setPointing] = useState(false);
  const [alt, setAlt] = useState(false);
  const [refs, setRefs] = useState<{ label: string; el: Element }[]>([]);
  const [ask, setAsk] = useState("");
  const [ran, setRan] = useState<string[]>([]);
  const [model, setModel] = useState(1);
  const [minutes, setMinutes] = useState(0);

  const simDone = useRef<(() => void) | null>(null);
  const ended = useRef<ReturnType<typeof deferred> | null>(null);
  if (!ended.current) ended.current = deferred();
  const workerFinished = useRef(false);

  const time = clockAt(minutes);
  useEffect(() => {
    const t0 = performance.now();
    const t = setInterval(() => setMinutes(Math.floor((performance.now() - t0) / 60000)), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const sigs: SignItem[] = [];
  if (maraShown) sigs.push(maraItem(f, maraEdit ?? draftReply(f)));
  if (mergeShown) sigs.push(MERGE);
  const pending = sigs.filter((s) => !signed[s.id]);
  const seal: SealState = playing || busy ? "working" : pending.length ? "waiting" : "rest";

  // ---- moves the script and the questions share ----
  const st = () => stage.current!;
  const el = (sel: string) => frame.current?.querySelector(sel) ?? null;
  const node = (id: StreamId) => el(`[data-node="${id}"]`);

  function reveal(id: PanelId) {
    setPanels((p) => (p[id] === "pending" ? { ...p, [id]: "composing" } : p));
    st().later(() => setPanels((p) => (p[id] === "ready" ? p : { ...p, [id]: "ready" })), st().fast ? 0 : 1100);
  }
  function setSource(ids: readonly SourceId[], s: SrcState) {
    setSources((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = s;
      return next;
    });
  }
  const showToast = (text: string) => setToast({ text, key: Date.now() });
  const openPop = (anchor: Element, render: PopState["render"], w?: number) => setPop({ at: st().rect(anchor), render, w });

  function applyLevers(next: Levers) {
    onRef.current = next;
    setOn(next);
  }
  /** Switches a lever and returns the new forecast; her line says what changed unless `quiet`. */
  function setLever(id: LeverId, val: boolean, quiet = false): Forecast {
    const before = forecastFor(onRef.current).p;
    applyLevers({ ...onRef.current, [id]: val });
    const after = forecastFor(onRef.current);
    const fp = el('[data-panel="forecast"]');
    fp?.classList.add("lx-lit");
    st().later(() => fp?.classList.remove("lx-lit"), 900);
    if (!quiet) {
      const l = LEVERS.find((x) => x.id === id)!;
      const crit = after.criticality.storage > 0.5 ? "Storage now sets the date." : `Sync engine still sets the date in ${pct(after.criticality.sync)} of runs.`;
      void st().say(`${val ? "With" : "Without"} “${l.short.toLowerCase()}”, the chance of 18 March is ${pct(after.p)} (${pp(after.p - before)}). ${crit}`);
    }
    return after;
  }
  function resetLevers() {
    applyLevers({});
    void st().say(`Back to the plan as it stands: ${pct(base.p)} for 18 March.`);
  }

  function runSimulation(): Promise<void> {
    if (st().fast) {
      setSimulated(true);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      simDone.current = resolve;
      setSimulating(true);
    });
  }
  function simulationLanded() {
    setSimulating(false);
    setSimulated(true);
    simDone.current?.();
    simDone.current = null;
  }

  /** The worker's last two tests pass, then a reviewer re-runs everything in a clean checkout. */
  function finishWorker() {
    if (workerFinished.current) return;
    workerFinished.current = true;
    const s = st();
    s.later(() => setWorkers((w) => ({ ...w, ok: 15 })), 300);
    s.later(() => setWorkers((w) => ({ ...w, ok: 16 })), 800);
    s.later(() => setWorkers((w) => ({
      ...w, work: "ok", line: "All 16 pass with the outbox drained before replay. Handing to review.",
      review: "run", reviewLine: "Clean checkout at a3f9c21. Re-running all 16 tests and reading the diff…",
    })), 1500);
    s.later(() => {
      setWorkers((w) => ({ ...w, review: "ok", reviewLine: "Tests pass from scratch. One note: the retry limit is hard-coded (merge.rs:212)." }));
      setMergeShown(true);
      showToast("The patch passed an independent review and is waiting for your signature.");
    }, 7500);
  }

  const script = (): Step[] => [
    { source: ["tracker"], reveal: "web", look: () => el('[data-panel="web"]'), label: "Reading 214 issues",
      say: `Reading the tracker: eight streams, ${POINTS_LEFT} points left, and who waits on whom.`, wait: 500 },
    { source: ["ci", "beta", "runbooks"], reveal: "signals", look: () => el('[data-panel="signals"]'), label: "CI · 1,682 runs",
      say: "Checking CI and the beta. Flaky tests more than doubled in two weeks, most of them in sync replay.", wait: 400 },
    { reveal: "forecast", look: () => el('[data-panel="forecast"]'), label: "Simulating 2,000 schedules",
      say: "Simulating 2,000 schedules from each team’s real pace over the last eight weeks…", do: runSimulation, wait: 300 },
    { look: () => node("sync"), label: `Critical in ${pct(base.criticality.sync)} of runs`,
      say: `As planned, 18 March has a ${pct(base.p)} chance. The sync engine sets the date in almost every run.`,
      do: () => st().thread(el("[data-dial]"), node("sync"), { from: "l", to: "r" }), wait: 1300 },
    { reveal: "levers", look: () => el('[data-panel="levers"]'), label: `Testing ${LEVERS.length} changes`,
      say: "I tested five changes your leads could make against the same 2,000 runs.", wait: 700 },
    { look: () => el('[data-lever="lend"] .lx-imp'), label: "This one backfires",
      say: "Lending Diaz to Sync looks helpful, but it moves the critical path to Storage. It lowers the chance.",
      do: () => st().thread(el('[data-lever="lend"]'), node("storage"), { to: "r" }), wait: 1500 },
    { reveal: "agents", look: () => el('[data-panel="agents"]'), label: "Worker: 14/16 tests",
      say: "A coding worker is already patching the replay bug in a sandbox. 14 of 16 tests pass.", wait: 600 },
    { source: ["mail"], look: () => el(".lx-sigcard"), label: "Needs your signature",
      say: "Mara asked you to confirm 18 March. I drafted a reply that proposes a date without promising one.", do: () => setMaraShown(true), wait: 400 },
  ];

  async function play(s: Stage, tok: number) {
    const list = script();
    for (let i = 0; i < list.length; i++) {
      if (!s.alive(tok)) return;
      const step = list[i]!;
      setSteps({ n: list.length, at: i });
      if (step.source) setSource(step.source, "reading");
      if (step.reveal) reveal(step.reveal);
      const moves: Promise<unknown>[] = [];
      if (step.look) moves.push(s.look(step.look(), step.label));
      if (step.say) moves.push(s.say(step.say));
      if (step.do) moves.push(Promise.resolve(step.do()));
      await Promise.all(moves);
      if (!s.alive(tok)) return;
      await s.sleep(step.wait ?? 700);
      if (step.source) setSource(step.source, "done");
      if (!s.fast) s.clearThreads();
    }
    if (!s.alive(tok)) return;
    setSteps({ n: list.length, at: list.length });
    PANELS.forEach((p) => reveal(p.id));
    setSource(SOURCES.map((x) => x.id), "done");
    setMaraShown(true);
    setPlaying(false);
    s.fast = reducedMotion();
    s.rest();
    ended.current!.done = true;
    ended.current!.resolve();
    void s.say(`As planned: ${pct(base.p)} for 18 March. Descoping conflict UI and freezing scope takes it to about ${pct(forecastFor({ descope: true, freeze: true }).p)}. Your call.`);
    s.later(finishWorker, 16000);
  }

  /** Finishes the opening script at once; resolves when it has. */
  async function skip() {
    if (ended.current!.done) return;
    st().hurry();
    if (simDone.current) simulationLanded();
    await ended.current!.promise;
    st().clearThreads();
  }

  const PROMPTS: Prompt[] = [
    { label: "Apply descope + freeze", match: /descope|freeze|apply|pick|90/i, async run(asked) {
      const s = st();
      void s.say("Applying both: conflict UI moves to 1.1, and new scope waits until release.", { you: asked });
      await s.look(el('[data-lever="descope"]'), "Descope conflict UI");
      setLever("descope", true, true);
      await s.sleep(700);
      await s.look(el('[data-lever="freeze"]'), "Freeze scope");
      const after = setLever("freeze", true, true);
      await s.sleep(500);
      await s.look(el("[data-dial]"), `${pct(after.p)} by 18 Mar`);
      await s.say(`With both, 18 March has a ${pct(after.p)} chance and you could promise ${dayOf(after.p85)}. I updated the draft to Mara.`);
      s.rest();
    } },
    { label: "Why does lending Diaz hurt?", match: /diaz|lend|storage|hurt|backfire/i, async run(asked) {
      const s = st();
      void s.say("Storage feeds Observability, and Observability gates Rollout.", { you: asked });
      await s.look(node("storage"), "Storage slows to 55%");
      s.thread(node("storage"), node("observability"), { from: "b", to: "t" });
      await s.sleep(900);
      await s.look(node("observability"), "Paging rehearsal waits");
      s.thread(node("observability"), node("rollout"), { from: "b", to: "r" });
      await s.say("Without Diaz, the restore work finishes about a week later, and the paging rehearsal waits on it. That chain then becomes the slowest path to Rollout.");
    } },
    { label: "What is left in Sync?", match: /sync|left|remain|open/i, async run(asked) {
      const s = st();
      const open = STREAM.sync.open ?? [];
      void s.say(`${open.length} items, ${open.reduce((n, o) => n + o.points, 0)} points. One is with the worker right now.`, { you: asked });
      const n = node("sync");
      await s.look(n, `Sync engine · ${STREAM.sync.remaining} pts`);
      if (n) openPop(n, (fc) => <StreamDetail s={STREAM.sync} f={fc} />, 360);
      s.thread(n, el('[data-agent="worker"]'), { from: "r", to: "l" });
    } },
    { label: "Finish the worker’s patch", match: /worker|patch|test|merge/i, async run(asked) {
      const s = st();
      void s.say("Watching the worker finish, then the independent review.", { you: asked });
      await s.look(el('[data-agent="worker"]'), "Worker · retrying");
      finishWorker();
    } },
  ];

  async function runPrompt(p: Prompt, asked?: string) {
    await skip();
    setRan((r) => (r.includes(p.label) ? r : [...r, p.label]));
    setBusy(true);
    st().clearThreads();
    setPop(null);
    try {
      await p.run(asked ?? p.label);
    } finally {
      setBusy(false);
    }
  }

  /** A question pointed at a stream's node is about that stream. */
  function askAbout(refEls: Element[], asked: string): boolean {
    const n = refEls[0]?.closest("[data-node]");
    if (!n) return false;
    const s = STREAM[n.getAttribute("data-node") as StreamId];
    void st().say(`${s.name}: ${s.note} It sets the date in ${pct(forecastFor(onRef.current).criticality[s.id])} of runs.`, { you: asked });
    openPop(n, (fc) => <StreamDetail s={s} f={fc} />, 360);
    return true;
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = ask.trim();
    if (!text && !refs.length) return;
    const refEls = refs.map((r) => r.el);
    const asked = (refs.length ? `[${refs.map((r) => r.label).join(", ")}] ` : "") + text;
    setAsk("");
    setRefs([]);
    // A pointed question goes to the stage first, so a label cannot trigger a prepared answer.
    if (refEls.length && askAbout(refEls, asked)) return;
    const p = PROMPTS.find((x) => x.match.test(text));
    if (p) {
      void runPrompt(p, asked);
      return;
    }
    void st().say(`In this simulation I can answer a few prepared questions about Relay. Try “${PROMPTS[0]!.label}”.`, { you: asked });
  }

  function sign(id: SigId) {
    st().later(() => {
      setSigned((s) => ({ ...s, [id]: time }));
      if (id === "mara") showToast("Signed. The reply waits in your outbox on this computer. Simulated.");
    }, 350);
  }

  function toggleSheet() {
    if (sheet?.open) return setSheet({ ...sheet, open: false });
    const it = pending[0] ?? sigs[0];
    if (it) setSheet({ id: it.id, open: true });
  }

  /** Point mode (or Alt and click): a click on anything labelled adds it to the question. */
  function pointAt(e: MouseEvent) {
    if (!(e.altKey || pointing)) return;
    const target = (e.target as Element).closest?.("[data-ref]");
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    const label = target.getAttribute("data-ref") ?? "";
    setRefs((r) => (r.some((x) => x.label === label) ? r : [...r, { label, el: target }]));
    input.current?.focus();
    if (!e.altKey) setPointing(false);
  }

  // The latest moves, for effects that start once.
  const api = useRef({ play });
  api.current = { play };

  useEffect(() => {
    const s = new Stage({ frame: frame.current!, lens: lens.current!, threads: threads.current!, line: line.current!, voice: voice.current! }, () => scale.current);
    stage.current = s;
    void api.current.play(s, s.begin());
    return () => s.dispose();
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAlt(true);
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input,textarea")) {
        if (e.key === "Escape") t.blur();
        return;
      }
      if (e.key === "Escape") {
        setPop(null);
        setSheet((s) => (s ? { ...s, open: false } : s));
        setPointing(false);
      }
      if (e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const up = (e: KeyboardEvent) => e.key === "Alt" && setAlt(false);
    const blur = () => setAlt(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const [mp, me] = MODELS[model] ?? MODELS[1]!;
  const suggestions = PROMPTS.filter((p) => !ran.includes(p.label)).slice(0, 3);
  const current = sheet ? sigs.find((s) => s.id === sheet.id) : undefined;
  const first = pending[0] ?? sigs[sigs.length - 1];

  return (
    <div className="lx" style={ACCENT}>
      <div className="lx-viewport">
        <div
          ref={frame}
          className={["lx-frame", blueprint && "lx-blueprint", (pointing || alt) && "lx-pointing"].filter(Boolean).join(" ")}
          data-scene="relay"
          style={{ width: fit.w, height: fit.h, transform: `scale(${fit.s})` }}
          onClickCapture={pointAt}
        >
          <div className="lx-aurora" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className="lx-grid-bg" aria-hidden="true" />
          <div className="lx-vignette" aria-hidden="true" />

          <header className="lx-bar">
            <div className="lx-brand">
              <LxSeal state={seal} />
              Athena
            </div>
            <nav className="lx-projects" aria-label="Projects">
              <div className="lx-rail" role="tablist">
                {PROJECTS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    className="lx-proj"
                    aria-selected={p.id === "relay"}
                    aria-current={p.id === "relay"}
                    disabled={p.id !== "relay"}
                    title={p.id === "relay" ? `${p.name} · ${p.role}` : `${p.name} · ${p.role}: only in the prototype; the app mocks Relay`}
                  >
                    <span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        {p.glyph}
                      </svg>
                    </span>
                    <span className="lx-nm">{p.name}</span>
                    <span className="lx-rl">{p.role}</span>
                  </button>
                ))}
              </div>
            </nav>
            <div className="lx-status">
              <span className="lx-chip" title="A preview of the next design. Records, people and results here are fictional; nothing reaches your projects.">
                <span className="lx-dot" />
                Simulated
              </span>
              <button type="button" className={blueprint ? "lx-chip lx-on" : "lx-chip"} aria-pressed={blueprint} title="Show how this view was put together" onClick={() => setBlueprint((b) => !b)}>
                {Icon.layers}
                <span>Blueprint</span>
              </button>
              <button
                type="button"
                className="lx-chip"
                title="Model and effort for this project"
                onClick={(e) =>
                  openPop(e.currentTarget, () => (
                    <div>
                      <h4>Model for Relay</h4>
                      <div className="lx-muted lx-popnote">
                        Saved with this project. Changing the model never changes what Athena may do.
                      </div>
                      {MODELS.map(([p, eff, note], i) => (
                        <button
                          key={i}
                          type="button"
                          className={i === model ? "lx-model lx-on" : "lx-model"}
                          onClick={() => {
                            setModel(i);
                            setPop(null);
                            showToast(`Relay now uses ${p} · ${eff}. Simulated.`);
                          }}
                        >
                          <b>{p}</b>
                          <span className="lx-muted">{eff}</span>
                          <span className="lx-muted">{note}</span>
                        </button>
                      ))}
                    </div>
                  ), 330)
                }
              >
                {Icon.cpu}
                <b>{mp}</b> {me}
              </button>
              <span className="lx-clock" data-time={time}>
                Wed 24 Feb · {time}
              </span>
              <button type="button" className="lx-chip lx-exit" aria-label="Leave the Lumen preview" title="Leave the Lumen preview" onClick={onExit}>
                {Icon.exit}
              </button>
            </div>
          </header>

          <main className="lx-stage">
            <div className="lx-head">
              <div className="lx-q">
                <div className="lx-kicker">
                  {KICKER.map((k, i) => (
                    <Fragment key={k}>
                      {i > 0 && <i />}
                      {i === 0 ? <b>{k}</b> : k}
                    </Fragment>
                  ))}
                </div>
                <h1>
                  Can we ship 1.0 on <em>18 March</em>?
                </h1>
              </div>
              <div className="lx-tools">
                <button type="button" className="lx-chip" onClick={resetLevers}>
                  Reset levers
                </button>
              </div>
              <div className="lx-sources">
                {SOURCES.map((s) => (
                  <span key={s.id} className="lx-src" data-s={sources[s.id]} title={s.meta}>
                    <i />
                    {s.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="lx-canvas">
              {PANELS.map((def) => (
                <Panel key={def.id} def={def} state={panels[def.id]}>
                  {def.id === "web" && <WebPanel f={f} onNode={(s, n) => openPop(n, (fc) => <StreamDetail s={s} f={fc} />, 360)} />}
                  {def.id === "forecast" && <ForecastPanel f={f} base={base} simulating={simulating} simulated={simulated} onSimulated={simulationLanded} />}
                  {def.id === "levers" && <LeversPanel on={on} impacts={imp} onToggle={(id) => setLever(id, !onRef.current[id])} />}
                  {def.id === "signals" && (
                    <SignalsPanel
                      onEnter={(s, row) => {
                        st().clearThreads();
                        st().thread(row, node(s.stream), { to: "r" });
                      }}
                      onLeave={() => st().clearThreads()}
                    />
                  )}
                  {def.id === "agents" && <AgentsPanel w={workers} />}
                </Panel>
              ))}
            </div>
          </main>

          <svg className="lx-defs" width="0" height="0" aria-hidden="true">
            <defs>
              <linearGradient id="lx-thread" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1600" y2="0">
                <stop offset="0" stopColor="#5be7ff" />
                <stop offset="1" stopColor="#8c7cff" />
              </linearGradient>
              <filter id="lx-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="2.2" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
          </svg>
          <svg ref={threads} className="lx-threads" aria-hidden="true" />
          <div ref={lens} className="lx-lens lx-rest" aria-hidden="true">
            <i className="lx-trail" />
            <i className="lx-halo" />
            <i className="lx-halo" />
            <i className="lx-core" />
            <span className="lx-tag" />
          </div>

          <footer className="lx-dock">
            <div ref={voice} className="lx-voice">
              <LxSeal state={seal} />
              <div className="lx-say">
                <div className="lx-who">
                  <span>Athena</span>
                  <button type="button" hidden={!playing} onClick={() => void skip()}>
                    Skip
                  </button>
                  <button type="button" hidden={playing} onClick={onReplay}>
                    Replay
                  </button>
                </div>
                <p ref={line} className="lx-line" aria-live="polite" />
                <ol className="lx-steps" aria-hidden="true">
                  {Array.from({ length: steps.n }, (_, i) => (
                    <li key={i} className={i < steps.at ? "lx-done" : i === steps.at ? "lx-now" : undefined} />
                  ))}
                </ol>
              </div>
            </div>
            <form className="lx-ask" onSubmit={submit}>
              <div className="lx-suggest">
                {suggestions.map((p) => (
                  <button key={p.label} type="button" title={p.label} onClick={() => void runPrompt(p)}>
                    <span>↗</span>
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="lx-field">
                <span className="lx-refs">
                  {refs.map((r) => (
                    <span key={r.label} className="lx-ref">
                      {Icon.point}
                      {r.label}
                    </span>
                  ))}
                </span>
                <input
                  ref={input}
                  type="text"
                  value={ask}
                  onChange={(e) => setAsk(e.target.value)}
                  placeholder="Ask a follow-up, or point at something first"
                  aria-label="Ask Athena"
                  autoComplete="off"
                />
                <button
                  type="button"
                  className={pointing ? "lx-chip lx-pointbtn lx-on" : "lx-chip lx-pointbtn"}
                  aria-pressed={pointing}
                  title="Point at something on the stage (or hold Alt and click)"
                  onClick={() => setPointing((p) => !p)}
                >
                  {Icon.point}
                </button>
                <button type="submit" className="lx-send" aria-label="Send">
                  {Icon.send}
                </button>
              </div>
            </form>
            <div className="lx-sigdock">
              <div className="lx-siglabel">{pending.length ? "Waiting for your signature" : "Nothing waiting for you"}</div>
              <button
                key={sigs.length}
                type="button"
                className={["lx-sigcard", !pending.length && "lx-empty", sigs.length > 0 && "lx-pulse"].filter(Boolean).join(" ")}
                aria-expanded={Boolean(sheet?.open)}
                onClick={toggleSheet}
              >
                <span className="lx-lock">{Icon.lock}</span>
                {first ? (
                  <span className="lx-sigtext">
                    <span className="lx-t">{first.title}</span>
                    <span className="lx-m">{pending.length ? first.meta : `Signed ${signed[first.id] ?? ""} · simulated`}</span>
                  </span>
                ) : (
                  <span className="lx-sigtext">
                    <span className="lx-t">Nothing to sign yet</span>
                    <span className="lx-m">Sends, publishing and payments stop here</span>
                  </span>
                )}
                {pending.length > 0 && <span className="lx-n">{pending.length}</span>}
              </button>
            </div>
          </footer>

          <section className={sheet?.open && current ? "lx-sheet lx-open" : "lx-sheet"} role="dialog" aria-label="Review and sign" aria-hidden={!(sheet?.open && current)}>
            {current && (
              <>
                <div className="lx-sh">
                  <span className="lx-badge">Trusted frame</span>
                  <span className="lx-t">{current.title}</span>
                  <button type="button" className="lx-x" aria-label="Close" onClick={() => setSheet({ id: current.id, open: false })}>
                    {Icon.x}
                  </button>
                </div>
                <div className="lx-sb">
                  {sigs.length > 1 && (
                    <div className="lx-sigtabs">
                      {sigs.map((s) => (
                        <button key={s.id} type="button" className={s.id === current.id ? "lx-chip lx-on" : "lx-chip"} onClick={() => setSheet({ id: s.id, open: true })}>
                          {signed[s.id] ? "✓ " : ""}
                          {s.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <dl className="lx-meta">
                    {current.fields.map(([k, v]) => (
                      <Fragment key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </Fragment>
                    ))}
                  </dl>
                  {current.body !== undefined && (
                    <textarea aria-label="Message text" spellCheck={false} value={current.body} readOnly={Boolean(signed[current.id])} onChange={(e) => setMaraEdit(e.target.value)} />
                  )}
                  <ul className="lx-checks">
                    {current.checks.map((c) => (
                      <li key={c.t} className={c.warn ? "lx-warn" : undefined}>
                        {c.t}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="lx-sf">
                  {signed[current.id] ? (
                    <div className="lx-receipt lx-stamp">
                      <span>✓</span>
                      Signed {signed[current.id]}. {current.after ?? "Held on this computer. Simulated: nothing was sent."}
                    </div>
                  ) : (
                    <>
                      <span className="lx-note">{current.note ?? "Only you can sign this. Simulated: nothing leaves this computer."}</span>
                      <HoldButton key={current.id} onDone={() => sign(current.id)}>
                        {current.action}
                      </HoldButton>
                    </>
                  )}
                </div>
              </>
            )}
          </section>

          {pop && (
            <Pop at={pop.at} w={pop.w} frameW={fit.w} frameH={fit.h} onClose={() => setPop(null)}>
              {pop.render(f)}
            </Pop>
          )}
          {toast && (
            <div key={toast.key} className="lx-toast" role="status">
              {toast.text}
            </div>
          )}
          <div className="lx-grain" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

function LxSeal({ state }: { state: SealState }) {
  return (
    <span className="lx-seal" data-state={state} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** A popover beside its anchor, kept inside the frame and clear of the bar and the dock. */
function Pop({ at, w, frameW, frameH, onClose, children }: { at: Rect; w?: number; frameW: number; frameH: number; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pw = el.offsetWidth, ph = el.offsetHeight;
    let x = at.x + at.w + 12;
    if (x + pw > frameW - 16) x = at.x - pw - 12;
    if (x < 16) x = Math.min(frameW - pw - 16, at.x);
    setPos({ x, y: Math.max(76, Math.min(frameH - ph - 130, at.y)) });
  }, [at, frameW, frameH]);
  return (
    <div ref={ref} className="lx-pop" role="dialog" style={{ width: w, left: pos?.x ?? 0, top: pos?.y ?? 0, visibility: pos ? undefined : "hidden" }}>
      <button type="button" className="lx-x" aria-label="Close" onClick={onClose}>
        {Icon.x}
      </button>
      {children}
    </div>
  );
}
