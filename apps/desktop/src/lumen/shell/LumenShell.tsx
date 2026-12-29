// Lumen in the booted app (ADR 0085): the main window's view of a project and of every place (ADR 0099),
// on the stores and the event stream the window keeps. It lays out the prototype's frame with grids, never
// a scaled stage (ADR 0088): the bar, the stage with its head and panels, the dock, and over them the lens,
// the threads, the floating reply and the trusted frame.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type MouseEvent } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { isTwinRoute, lumenRoute, type Route } from "../../main/route";
import { useMain } from "../../main/store";
import { onboards } from "../journey/rules";
import { useSession } from "../journey/session";
import { applyLocale, setLocale, t, useLocale } from "../locale/t";
import { ShownRouteProvider, usePassage } from "../motion/passage";
import { loadNeeds, useNeeds } from "../needs/store";
import { useKept } from "../avatar/now";
import { useTried } from "../avatar/tried";
import { worn } from "../avatar/worn";
import { persistToSettings, setPrefsPersist, useLightBy } from "../prefs";
import { ServiceLine } from "../service/ServiceLine";
import "../stages";
import { wornBy } from "../theme/character";
import { LumenContext, type LumenFrame } from "./api";
import { attach, clearThreads, rest } from "./attention";
import { Bar } from "./Bar";
import { Dock, type AskHandle } from "./Dock";
import { defaultPhase, Head, phaseLabel, projectSteps, type StepperProps } from "./Head";
import { PageGuard } from "./PageGuard";
import { useKeyboardOwner, type KeyboardOwner } from "./keys";
import { PAGES, whereSheIs, whoBringsIn } from "./pages";
import { useStageOwner } from "./registry";
import { Sheet } from "./Sheet";
import { ClosingAsk } from "../standing/Closing";
import { WindowControls } from "./WindowControls";
import { addRef, closePop, closeSheet, setBlueprint, setPointing, unfocus, useLayers, usePoint, usePop, useStageHooks } from "./state";
import { leaveTurn, useTurn } from "./turn";
import { type Phase, type PlaceKey, type StageKey, type StageProps } from "./types";
import { useTalking } from "../interview/here";
import { Bubble } from "./Voice";
import { Files, FilesChip } from "../pages/Files";
import { Making } from "../pages/Making";
import { usePaged } from "../pages/here";
import { LookChip } from "./Look";
import { leaveStage, setHere, useVoice } from "./words";
import { useVoiceFront } from "../voice/Mic";
import { Her } from "../her/Her";
import { Company } from "../around/Company";
import { Ways } from "../around/Ways";
import { Distance } from "../home/Distance";
import { useHomeKind } from "../home/kind";
import { useFresh } from "../many/fresh";
import "./frame.css";
import "./stage.css";
import "./dock.css";
import { isProtoPage, useProto } from "../proto/kind";
import { Versions } from "../proto/Switch";
import "./sheet.css";
import { LAYOUT_VARS } from "../theme/layout";

const SETUP_FIRST = "engine";

/** What the bar has at home, the same elements every time: they do not draw the bar again. */
const AT_HOME = { middle: <Distance />, before: <Ways />, after: <Company /> };

/** The views Lumen draws as a place rather than a project's phase, the setup or a build-up (ADR 0099). */
type PlaceRoute = Extract<Route, { view: "home" | "projects" | "many" | "project" | "athena" | "lab" | "avatar" | "devices" | "monitoring" }>;

/** The place a route opens, or null when it is not a place (ADR 0099). */
export function placeOf(route: Route): PlaceKey | null {
  switch (route.view) {
    case "home":
    case "projects":
    case "many":
    case "project":
    case "lab":
    case "avatar":
    case "devices":
    case "monitoring":
    case "athena":
      return route.view;
    default:
      return null;
  }
}

const isPlaceRoute = (r: Route): r is PlaceRoute => placeOf(r) !== null;

/** The routes the Lumen shell draws: a project, the setup, a build-up, Settings, the twins with their pages,
 *  and the places. */
export type LumenRouteT =
  | PlaceRoute
  | Extract<Route, { view: "lumen" | "setup" | "buildup" | "settings" | "twins" | `twin${string}` }>;

export const isLumenRoute = (r: Route): r is LumenRouteT =>
  r.view === "lumen" || r.view === "setup" || r.view === "buildup" || r.view === "settings" || isTwinRoute(r) || isPlaceRoute(r);

/** She is large on the page of that address. Only places and Settings have her so. */
function seatsHer(route: Route): boolean {
  const key = route.view === "settings" ? route.view : placeOf(route);
  if (!key) return false;
  const version = key === "home" ? useHomeKind.getState().kind : isProtoPage(key) ? useProto.getState().kinds[key] : "now";
  return whereSheIs(PAGES[key], { step: isPlaceRoute(route) ? placeStep(route) : null, version }) === "seat";
}

/** A place's own part of the address: which of the places of Athena's page. */
function placeStep(route: PlaceRoute): string | null {
  switch (route.view) {
    case "athena":
      return route.in ?? null;
    case "avatar":
      return route.step;
    default:
      return null;
  }
}

/**
 * Moves the place sequential focus starts from to the frame's start, leaving nothing focused: after the
 * focused element went with its stage, a browser would otherwise go on from where it stood.
 */
function restartTabs(frame: HTMLElement): void {
  const had = frame.hasAttribute("tabindex");
  if (!had) frame.tabIndex = -1;
  frame.focus({ preventScroll: true });
  frame.blur();
  if (!had) frame.removeAttribute("tabindex");
}

/** The project a place is about: a project's own page. What she keeps for one stands on her page, in her light. */
const placeProject = (route: PlaceRoute): string | null => (route.view === "project" ? route.id : null);

export function LumenShell({ route: asked }: { route: LumenRouteT }) {
  // The page that is shown: the one asked for, once the one before it has been taken leave of (lumen/motion).
  const stageRef = useRef<HTMLElement>(null);
  const route = usePassage(asked, stageRef, seatsHer);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const noProjects = useMain((s) => s.spacesLoad === "ready" && !s.spaces.length);
  const navigate = useMain((s) => s.navigate);
  const waitingCount = useMain((s) => s.waiting.length);
  useLightBy(useMain((s) => s.settings?.look?.light_by));
  const prefs = useKept();
  const locale = useLocale();
  // A palette or language chosen here is kept by the daemon, so both windows and the next run agree.
  useEffect(() => setPrefsPersist(persistToSettings), []);
  useFresh();

  const setup = route.view === "setup";
  // She is made for the first page that has a seat for her, and never twice (ADR 0116).
  const [made, setMade] = useState(!setup);
  if (!made && !setup) setMade(true);
  // Settings (`#settings/<item>`) is a place of its own: no project, the item as its step.
  const inSettings = route.view === "settings";
  // A build-up before its project exists (`#start`, `#build/<id>`, ADR 0092) stands on the Build stage.
  const building = route.view === "buildup";
  // work in a folder is becoming a project that is never delivered: its steps end at Use
  const adopting = useSession((s) => onboards(s.buildup)) && building;
  // The twins and their pages stand on a stage of their own: a twin is not a project's phase.
  const twins = isTwinRoute(route);
  const place = placeOf(route);
  const id = route.view === "lumen" ? route.id : isPlaceRoute(route) ? placeProject(route) : null;
  // A need not kept yet stands on the Use stage like a project, but is in none of the projects' lists.
  const needsLoad = useNeeds((s) => s.load);
  // The one project, never the list: a change in any other draws nothing here.
  const known = useMain((s) => (id ? s.spaces.find((p) => p.id === id) : undefined));
  const need = useNeeds((s) => (id && !known ? s.needs.find((n) => n.id === id) : undefined));
  const project: SpaceSummary | null = known ?? need ?? null;
  // What belongs to a project stays with it: her words wait there (words.ts), and its open sheet closes on
  // the way to anywhere else.
  const here = id ?? null;
  const was = useRef(here);
  useLayoutEffect(() => {
    setHere(here);
    if (was.current !== null && was.current !== here) closeSheet();
    was.current = here;
  }, [here]);
  const once = project?.life === "once";
  // A design in Think lab stands whole on a stage of its own, whatever phase the address names (ADR 0101).
  const design = route.view === "lumen" && !!project?.lab;
  // These pages show her words themselves, in a panel of their own: the shell keeps no second copy of them.
  const ownWords = once || design;
  const unknown = !!id && spacesLoad === "ready" && !project;
  useEffect(() => {
    if (unknown && useNeeds.getState().load === "idle") void loadNeeds();
  }, [unknown]);
  const phase: Phase | null =
    setup || inSettings || twins || place || design ? null : building ? "build" : once ? "use" : route.view === "lumen" && route.phase ? route.phase : project ? defaultPhase(project) : null;
  const stage: StageKey = place ?? (design ? "lab" : setup ? "setup" : inSettings ? "settings" : twins ? "twins" : (phase ?? "use"));
  const owner = useStageOwner(stage);
  const step = route.view === "setup" ? (route.step ?? SETUP_FIRST) : route.view === "settings" ? route.item : isPlaceRoute(route) ? placeStep(route) : null;

  // `#lumen` opens the active project, else the first; the address then names it.
  const unnamed = route.view === "lumen" && !route.id;
  const pick = useMain((s) => (unnamed && s.spacesLoad === "ready" ? (s.spaces.find((p) => p.id === s.active) ?? s.spaces[0])?.id : undefined));
  useEffect(() => {
    if (pick) navigate(lumenRoute(pick));
  }, [pick, navigate]);

  // The locale on the root (lang, dir), from the person's choice.
  useEffect(() => {
    setLocale(prefs.locale);
    applyLocale(prefs.locale);
  }, [prefs.locale]);

  // A new stage starts with nothing focused, no threads, no lens, and no parts of a turn drawing on it. A
  // place's own address (what Settings has open) is part of it: another one is another stage.
  // It is cleared before the new stage's own effects run (a layout effect runs before every passive one), so a
  // stage that opens what its address names (Athena's `#athena/you`) is not undone after it.
  // It is cleared once per stage: React's development check, which runs every effect twice on mount, would
  // otherwise clear it again after the stage's own effects. When the focus was in the stage that went, Tab
  // starts again at the bar, not where the old stage stood.
  const stageId = `${stage}:${project?.id ?? ""}:${place && place !== "athena" && place !== "avatar" ? (step ?? "") : ""}`;
  const frameRef = useRef<HTMLDivElement>(null);
  // a colour they are only looking at, the whole window wears; a project's pages wear the project's
  useTried(frameRef, prefs, !project);
  const clearedFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (clearedFor.current !== stageId) {
      clearedFor.current = stageId;
      unfocus();
      setBlueprint(false);
      clearThreads(true);
      rest();
      closePop();
      const lost = document.activeElement;
      if (frameRef.current && (!lost || lost === document.body || !lost.isConnected)) restartTabs(frameRef.current);
    }
    return () => {
      leaveTurn();
      leaveStage();
    };
  }, [stageId]);

  const lensRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLSpanElement>(null);
  const threadsRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const [frame, lens, caption, threads] = [frameRef.current, lensRef.current, captionRef.current, threadsRef.current];
    if (frame && lens && caption && threads) attach({ frame, lens, caption, threads });
    return () => attach(null);
  }, []);

  // the phases this project has: its key goes nowhere for one it does not
  const phases = projectSteps(project, phase);
  const hasDevelop = phases.some((s) => s.id === "develop");
  const askRef = useRef<AskHandle>(null);
  const keyOwner: KeyboardOwner = useMemo(
    () => ({
      onPhase:
        setup || inSettings || twins || !project || ownWords
          ? null
          : (p: Phase) => {
              if (p !== "develop" || hasDevelop) navigate(lumenRoute(project.id, p));
            },
      focusAsk: () => askRef.current?.focus(),
    }),
    [setup, inSettings, twins, project, ownWords, hasDevelop, navigate],
  );
  useKeyboardOwner(keyOwner);
  // Her voice (ADR 0096): the voice is read once, and her replies are read out while speaking is on.
  useVoiceFront();

  // Every place wears the light the person chose (ADR 0108); a page whose look names a palette wears its own.
  const { palette } = prefs;
  // Home is one of several for now (home/kind.ts); the living ones have the window for themselves
  const homeKind = useHomeKind((s) => s.kind);
  const home = stage === "home" && homeKind !== "panels" ? homeKind : undefined;
  // a page whose prototypes stand side by side: a new one has the window for itself, as a home has (proto/kind.ts)
  const protos = isProtoPage(stage) ? stage : null;
  const version = useProto((s) => (protos ? s.kinds[protos] : "now"));
  const fresh = version !== "now";
  // where she is follows from the address (shell/pages.ts): a corner drawn beside a page that seats her would take her on
  // the way there. A part of such a page may send her there, and a page that says nothing may still seat her.
  const at = { step, version: stage === "home" ? homeKind : version };
  const where = whereSheIs(owner, at);
  const moved = useProto((s) => (where === "seat" ? s.cornered > 0 : where === "corner" && s.seated > 0));
  const her = where === "none" ? undefined : (where === "seat") !== moved ? "home" : "corner";
  // what stands around her opened over one home, not over the next
  useEffect(() => void closePop(), [home]);
  // A page that shows her words itself has no floating reply over it: that one rests in the corner there. At home they
  // hang from her line (home/Reply.tsx), wherever they stand elsewhere.
  // Her own page has no dock, and so no corner: there they float.
  const reply = home || (stage === "avatar" && prefs.reply === "corner") ? "float" : ownWords && prefs.reply === "float" ? "corner" : prefs.reply;
  const frame: LumenFrame = useMemo(
    () => ({ project, phase, stage, step, palette, locale, reply }),
    [project, phase, stage, step, palette, locale, reply],
  );

  const wears = worn(prefs);
  const props: StageProps = { project, phase, step };
  // A project's own page stands beside its phases (ADR 0099): on it no phase is current.
  const projectPage = project
    ? {
        label: t("places.page.step"),
        sub: t("places.page.step.title", { name: project.name }),
        current: place === "project",
        onOpen: () => navigate({ view: "project", id: project.id }),
      }
    : undefined;
  const stepper: StepperProps | null = setup
    ? owner?.steps
      ? { steps: owner.steps(props), current: step, label: t("setup.steps"), onStep: (s) => navigate({ view: "setup", step: s }) }
      : null
    : building
      ? { steps: projectSteps(null).filter((s) => !adopting || s.id !== "develop"), current: "build", label: t("stepper.label"), onStep: () => undefined }
      : project && !ownWords
      ? {
          steps: phases,
          current: phase,
          label: t("stepper.label"),
          keys: { build: "B", use: "U", develop: "D" },
          onStep: (s) => navigate(lumenRoute(project.id, s as Phase)),
          page: projectPage,
        }
      : null;

  const speaking = useVoice((s) => s.speaking);
  const running = useTurn((s) => s.running);
  const seal = speaking || running ? "working" : waitingCount ? "waiting" : "rest";
  const pointing = usePoint((s) => s.pointing);
  const popOpen = usePop((s) => s.open !== null);
  const blueprint = useLayers((s) => s.blueprint);

  // Alt and click (or the point button, then click) names a thing for the question box.
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (popOpen && !target.closest(".lm-popwrap, .lm-br-panel, [data-lm-sheet]")) closePop();
    if (!(e.altKey || usePoint.getState().pointing)) return;
    const el = target.closest<HTMLElement>("[data-ref]");
    if (!el || target.closest("[data-lm-dock], [data-lm-bar], [data-lm-sheet]")) return;
    e.preventDefault();
    e.stopPropagation();
    addRef({ label: el.dataset.ref ?? "", el });
    if (!e.altKey) setPointing(false);
    askRef.current?.focus();
  };

  const missing = route.view === "lumen" && !!route.id && unknown && (needsLoad === "ready" || needsLoad === "problem");
  const fallback = setup
    ? { kicker: [t("setup.kicker")], title: t("setup.title") }
    : inSettings
      ? { kicker: [t("settings.kicker")], title: t("settings.title") }
      : twins
        ? { kicker: [t("pages.twins")], title: t("shell.reading") }
    : project
      ? { kicker: [project.name, phaseLabel(phase ?? "use")], title: project.brief || project.name }
      : { kicker: [t("brand.name")], title: missing ? t("shell.missing") : noProjects ? t("shell.noProjects") : t("shell.reading") };

  const Stage = owner?.Component;
  // A place draws its own reading, missing and refused states; a phase needs its project first.
  const showStage = setup || inSettings || building || twins || !!place || !!project;
  // a talk that begins a project has the window for itself (interview/here.ts)
  const talking = useTalking((s) => s.on > 0) && stage === "build";
  const paged = usePaged((s) => s.on > 0) && stage === "use";
  const whole = (design || paged || !!owner?.whole || !!home || talking || fresh || !!owner?.open) && showStage;

  return (
    <LumenContext.Provider value={frame}>
      <div
        ref={frameRef}
        className="lm-frame"
        data-lumen=""
        {...(project ? { "data-palette": palette } : wears)}
        data-reply={reply}
        data-stage={stage}
        data-home={home ?? (fresh || owner?.open ? "proto" : undefined)}
        data-proto={fresh ? version : undefined}
        data-talking={talking ? "" : undefined}
        // A project's own stages wear its tint, the accent from its hue (palettes.css), as the prototype
        // tints each project; the setup, Settings, the twins and the other places wear the person's own colour
        // and the light of her form instead (ADR 0127).
        // A need's or a project's character is worn there too, on six axes and its own hue (ADR NEXT-a).
        data-tint={project ? "" : undefined}
        {...wornBy(project?.character)}
        style={project ? ({ ...LAYOUT_VARS, "--lm-hue": project.character?.hue ?? project.hue } as CSSProperties) : { ...LAYOUT_VARS, ...wears.style }}
        data-pointing={pointing ? "" : undefined}
        data-blueprint={blueprint ? "" : undefined}
        onClickCapture={onClickCapture}
      >
        <div className="lm-atmo" aria-hidden="true">
          {/* another of her fades into it (palettes.css); to and from a project's light it changes with the page */}
          <div key={project ? "project" : "hers"} className="lm-aurora">
            <i />
            <i />
            <i />
          </div>
          <div className="lm-grid" />
          <div className="lm-vignette" />
        </div>
        {/* a page that is being written is tried here, unseen, wherever the person is */}
        <Making />
        {/* A part keyed on the locale reads its words again, memoized ones too, when the language changes. */}
        <Bar
          key={`bar:${locale}`}
          project={once ? null : project}
          stage={stage}
          reply={home ? "float" : prefs.reply}
          middle={home ? AT_HOME.middle : protos && fresh ? <Versions page={protos} /> : null}
          before={home ? AT_HOME.before : protos && !fresh ? <Versions page={protos} /> : null}
          after={home ? AT_HOME.after : null}
          palette={palette}
          seal={seal}
          blueprint={owner?.blueprint ?? "none"}
          onBlueprintKey={pressBlueprint}
        />
        <ServiceLine />
        <main ref={stageRef} key={`stage:${locale}`} className="lm-stage" aria-label={t("stage.label")} data-whole={whole ? "" : undefined} data-own={paged ? "" : undefined} data-entrance={whoBringsIn(owner, at)}>
          {whole ? null : <Head stepper={stepper} fallback={fallback} look={project ? <ProjectChips project={project} /> : null} />}
          <div className="lm-stage__body">
            {showStage && Stage ? (
              <ShownRouteProvider value={route}>
                <PageGuard of={`${stageId}${step ?? ""}:${home ?? ""}:${version}`} home={stage === "home"}>
                  <Page Stage={Stage} {...props} />
                </PageGuard>
              </ShownRouteProvider>
            ) : (
              <Elsewhere missing={missing} none={noProjects} problem={useMain.getState().spacesProblem} />
            )}
          </div>
        </main>
        {/* she is in every place but the setup, which has her own mark on it: there she has no seat, and is kept */}
        {made ? <Her palette={project?.character?.palette ?? palette} /> : null}
        <svg ref={threadsRef} className="lm-threads" aria-hidden="true">
          <defs>
            <linearGradient id="lm-thread" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1600" y2="0">
              <stop offset="0" stopColor="var(--lm-a1)" />
              <stop offset="1" stopColor="var(--lm-a2)" />
            </linearGradient>
          </defs>
        </svg>
        {/* The lens is placed by measured, physical coordinates (attention.ts), so it is anchored physically. */}
        <div ref={lensRef} className="lm-lens" data-rest="" aria-hidden="true" style={{ left: 0, top: 0 }}>
          <i className="lm-lens__trail" />
          <i className="lm-lens__halo" />
          <i className="lm-lens__halo" />
          <i className="lm-lens__core" />
          <span ref={captionRef} className="lm-caption" />
        </div>
        {reply === "float" && !talking ? <Bubble slotted={!!home} /> : null}
        {/* where her words are the page's own the dock's corner keeps no second copy of them (UI night: her
            words twice) */}
        {/* on her own page the window is hers from edge to edge: what hangs from her line stands where the dock is */}
        {stage === "avatar" || talking ? null : <Dock key={`dock:${locale}`} ref={askRef} project={project} reply={ownWords && reply === "corner" ? "float" : reply} her={her} />}
        <Files key={`files:${locale}`} project={project} />
        <Sheet key={`sheet:${locale}`} project={project} />
        <ClosingAsk key={`closing:${locale}`} />
        <div className="lm-grain" aria-hidden="true" />
        <WindowControls />
      </div>
    </LumenContext.Provider>
  );
}

/** What every stage of a project carries beside its own tools: how it looks, and its files. */
const ProjectChips = ({ project }: { project: SpaceSummary }) => (
  <>
    <LookChip space={project} />
    <FilesChip />
  </>
);

const pressBlueprint = () => useStageHooks.getState().key?.(new KeyboardEvent("keydown", { key: "b" }));

/** The page on the stage. It follows what it shows by itself, so a frame that is drawn again (a menu opens, she begins
 *  to speak, the window takes another colour) leaves it as it is. */
const Page = memo(function Page({ Stage, ...props }: StageProps & { Stage: ComponentType<StageProps> }) {
  return <Stage {...props} />;
});

/** Nothing to put on the stage: still reading, no projects yet, or the project in the address is gone. */
function Elsewhere({ missing, none, problem }: { missing: boolean; none: boolean; problem: string }) {
  const navigate = useMain((s) => s.navigate);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const loadSpaces = useMain((s) => s.loadSpaces);
  if (spacesLoad === "problem")
    return (
      <div className="lm-canvas" role="region" aria-label={t("stage.panels")}>
        <section className="lm-panel lm-panel--note" data-state="error">
          <div className="lm-pb">
            <div className="lm-problem" role="alert">
              <p>{problem}</p>
              <button type="button" className="lm-btn" onClick={() => void loadSpaces()}>
                {t("panel.retry")}
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  if (missing || none)
    return (
      <div className="lm-canvas" role="region" aria-label={t("stage.panels")}>
        <section className="lm-panel lm-panel--note" data-state="empty">
          <div className="lm-pb">
            <div className="lm-empty">
              <p>{missing ? t("shell.missing.why") : t("shell.noProjects.why")}</p>
              {missing ? (
                <button type="button" className="lm-btn" onClick={() => navigate({ view: "projects" })}>
                  {t("places.projects.all")}
                </button>
              ) : (
                <button type="button" className="lm-btn" onClick={() => navigate({ view: "buildup", id: null })}>
                  {t("places.start")}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    );
  return (
    <div className="lm-canvas" role="region" aria-label={t("stage.panels")}>
      {[8, 4, 12].map((span, i) => (
        <section key={i} className="lm-panel" data-state="loading" style={{ "--lm-span": span } as CSSProperties}>
          <i className="lm-shimmer" aria-hidden="true" />
          <div className="lm-pb">
            <span className="lm-wait" role="status">
              {t("shell.reading")}
            </span>
          </div>
        </section>
      ))}
    </div>
  );
}
