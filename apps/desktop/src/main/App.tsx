import { lazy, memo, Suspense, useCallback, useEffect, useState } from "react";
import * as api from "../lib/api";
import { getConnection, retryService } from "../lib/daemon";
import { showcase } from "../lib/dev/devModes";
import { useAppEvents } from "../ui";
import { needsSetup, opensMeeting } from "./firstRun";
import { useLocale } from "../lumen/locale/t";
import { comeHome } from "../lumen/meeting/home";
import { closeAsleep } from "../lumen/meeting/kept";
import { useKeptLocale, useKeptLook } from "../lumen/service/boot";
import { useFirstPicture } from "../lumen/service/first";
import { Waking } from "../lumen/service/Waking";
import { isLumenRoute, LumenShell } from "../lumen/shell/LumenShell";
import { takeFrame } from "../lumen/shell/window";
import { keepWindow } from "../lumen/pages/frame/guard";
import { tryWallsSoon } from "../lumen/pages/frame/walls";
import { isRedirected, toHash } from "./route";
import { useMain } from "./store";

/** The first meeting comes with her stage, her voice and her ears: only a window that shows it loads them. */
const MeetingPage = lazy(() => import("../lumen/meeting/page/Meeting").then((m) => ({ default: m.MeetingPage })));

type Boot = { phase: "waking" } | { phase: "down"; error: unknown } | { phase: "up" };

export function App() {
  const [boot, setBoot] = useState<Boot>({ phase: "waking" });
  const setEngine = useMain((s) => s.setEngine);
  const loadAll = useMain((s) => s.loadAll);
  const navigate = useMain((s) => s.navigate);
  const language = useMain((s) => s.settings?.locale?.locale);
  const look = useMain((s) => s.settings?.look);
  const meets = useMain((s) => s.route.view === "meet");
  const drawn = useFirstPicture((s) => s.here);
  useLocale();
  useKeptLocale(language);
  useKeptLook(look);

  const wake = useCallback(async () => {
    setBoot({ phase: "waking" });
    try {
      await getConnection();
      const engine = await api.engine();
      setEngine(engine);
      // The first run is the first meeting (ADR 0113). A showcase window (ADR 0098) opens on its seeded
      // projects, labelled simulated, not the first run. Whoever chose the plain pages stays on them.
      const { route } = useMain.getState();
      if (!showcase() && opensMeeting(engine, route)) navigate({ view: "meet" });
      else if (!needsSetup(engine) && route.view !== "meet") closeAsleep();
      setBoot({ phase: "up" });
      void loadAll();
    } catch (e) {
      setBoot({ phase: "down", error: e });
    }
  }, [setEngine, loadAll, navigate]);

  useEffect(() => {
    void wake();
  }, [wake]);
  useEffect(() => takeFrame(), []);
  useEffect(() => keepWindow(), []);

  const up = boot.phase === "up";
  // Whether a page can get out of its frame is tried at every start, once nobody waits for anything.
  useEffect(() => (up ? tryWallsSoon() : undefined), [up]);
  return (
    <>
      {up ? <Shell /> : null}
      <Waking gone={up && (!meets || drawn)} failed={boot.phase === "down" ? boot : null} onRetry={() => void retryService().then(wake, wake)} />
    </>
  );
}

export const Shell = memo(function Shell() {
  const route = useMain((s) => s.route);
  const syncRoute = useMain((s) => s.syncRoute);
  const handleEvent = useMain((s) => s.handleEvent);

  useAppEvents(handleEvent);

  useEffect(() => {
    const on = () => syncRoute(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, [syncRoute]);

  // A meeting they left in the middle is over once they are at home, and what was on their mind waits there.
  useEffect(() => {
    if (route.view === "home") comeHome();
  }, [route.view]);

  // An older address that now names another place gives way to the new one, without a step in the history.
  useEffect(() => {
    if (typeof window !== "undefined" && isRedirected(window.location.hash)) window.history.replaceState(null, "", toHash(route));
  }, [route]);

  // Every page of the main window is a place in Lumen (ADR 0085, ADR 0099): a project's phases, the setup, a
  // build-up, Settings, the twins and the places, on the same stores and event stream.
  // The first meeting alone has the window for itself.
  if (route.view === "meet")
    return (
      <Suspense fallback={null}>
        <MeetingPage />
      </Suspense>
    );
  return isLumenRoute(route) ? <LumenShell route={route} /> : null;
});
