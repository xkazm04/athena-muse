import { useCallback, useEffect, useState, type ReactNode } from "react";
import * as api from "../lib/api";
import { getConnection, UNREACHABLE } from "../lib/daemon";
import { showcase } from "../lib/dev/devModes";
import { Backdrop, Seal } from "../theme";
import { useAppEvents } from "../ui";
import { needsSetup } from "./firstRun";
import { isLumenRoute, LumenShell } from "../lumen/shell/LumenShell";
import { isRedirected, toHash } from "./route";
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
      // The first run is the Lumen setup (ADR 0090): it opens at its engine step. A showcase window (ADR 0098)
      // opens on its seeded projects, labelled simulated, not the first run.
      if (needsSetup(engine) && !showcase()) navigate({ view: "setup", step: "engine" });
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

  // Every page of the main window is a place in Lumen (ADR 0085, ADR 0099): a project's phases, the setup, a
  // build-up, Settings, the twins and the places, on the same stores and event stream.
  return isLumenRoute(route) ? <LumenShell route={route} /> : null;
}
