import { useCallback, useEffect, useState, type ReactNode } from "react";
import * as api from "../lib/api";
import { getConnection, UNREACHABLE } from "../lib/daemon";
import { Backdrop, Seal } from "../theme";
import { useAppEvents } from "../ui";
import { needsSetup } from "./firstRun";
import { isLumenRoute, LumenShell } from "../lumen/shell/LumenShell";
import { isRedirected, isTwinRoute, toHash } from "./route";
import { SettingsView } from "./settings/Settings";
import { TwinsView } from "./twins/Twins";
import { DepthFrame, InBar } from "./shell/Depth";
import { reasonOf, useMain } from "./store";

type Boot = { phase: "waking" } | { phase: "down"; reason: string } | { phase: "up" };

export function App() {
  const [boot, setBoot] = useState<Boot>({ phase: "waking" });
  const setEngine = useMain((s) => s.setEngine);
  const loadAll = useMain((s) => s.loadAll);
  const navigate = useMain((s) => s.navigate);

  const wake = useCallback(async () => {
    setBoot({ phase: "waking" });
    try {
      await getConnection();
      const engine = await api.engine();
      setEngine(engine);
      // The first run is the Lumen setup (ADR 0090): it opens at its engine step.
      if (needsSetup(engine)) navigate({ view: "setup", step: "engine" });
      setBoot({ phase: "up" });
      void loadAll();
    } catch (e) {
      setBoot({ phase: "down", reason: reasonOf(e, UNREACHABLE) });
    }
  }, [setEngine, loadAll, navigate]);

  useEffect(() => {
    void wake();
  }, [wake]);

  if (boot.phase === "waking") {
    return (
      <Centered>
        <Seal state="rest" size={96} label="Athena" />
        <p className="m-lead" role="status">
          Waking Athena
        </p>
      </Centered>
    );
  }
  if (boot.phase === "down") {
    return (
      <Centered>
        <Seal state="rest" size={96} label="Athena" />
        <p className="m-lead" role="alert">
          {boot.reason}
        </p>
        <button type="button" className="btn btn-primary" onClick={() => void wake()}>
          Try again
        </button>
      </Centered>
    );
  }
  return <Shell />;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="m-firstrun">
      <Backdrop />
      <main className="m-firstrun__stage m-boot">{children}</main>
    </div>
  );
}

export function Shell() {
  const route = useMain((s) => s.route);
  const syncRoute = useMain((s) => s.syncRoute);
  const handleEvent = useMain((s) => s.handleEvent);
  const navigate = useMain((s) => s.navigate);

  useAppEvents(handleEvent);

  useEffect(() => {
    const on = () => syncRoute(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, [syncRoute]);

  // An older address that now names another place gives way to the new one, without a step in the history.
  useEffect(() => {
    if (typeof window !== "undefined" && isRedirected(window.location.hash)) window.history.replaceState(null, "", toHash(route));
  }, [route]);

  if (isLumenRoute(route)) {
    // Lumen (ADR 0085, ADR 0099): every place, a project's phases, the setup and a build-up, on the same
    // stores and event stream.
    return <LumenShell route={route} />;
  }

  if (isTwinRoute(route)) {
    // The twins page fills the body; a twin's setup keeps its own header. It stays in the older frame until
    // the twins track brings it into Lumen.
    return (
      <DepthFrame route={route}>
        <TwinsView route={route} top={(extra) => (extra ? <InBar>{extra}</InBar> : null)} navigate={navigate} />
      </DepthFrame>
    );
  }

  // Settings, until the settings track brings it into Lumen.
  return (
    <DepthFrame route={route}>
      <main className="m-content">{route.view === "settings" && <SettingsView item={route.item} />}</main>
    </DepthFrame>
  );
}
