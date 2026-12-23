import { useCallback, useEffect, useState, type ReactNode } from "react";
import * as api from "../lib/api";
import { getConnection, retryService, ServiceDown, UNREACHABLE } from "../lib/daemon";
import { showcase } from "../lib/dev/devModes";
import { Backdrop, Seal } from "../theme";
import { useAppEvents } from "../ui";
import { needsSetup } from "./firstRun";
import { t, useLocale } from "../lumen/locale/t";
import { useKeptLocale } from "../lumen/service/boot";
import { LastWords } from "../lumen/service/LastWords";
import { ServiceLine } from "../lumen/service/ServiceLine";
import { SLOW_AFTER_MS, whyOf } from "../lumen/service/words";
import { isLumenRoute, LumenShell } from "../lumen/shell/LumenShell";
import { isRedirected, toHash } from "./route";
import { reasonOf, useMain } from "./store";

type Boot = { phase: "waking" } | { phase: "down"; error: unknown } | { phase: "up" };

export function App() {
  const [boot, setBoot] = useState<Boot>({ phase: "waking" });
  const setEngine = useMain((s) => s.setEngine);
  const loadAll = useMain((s) => s.loadAll);
  const navigate = useMain((s) => s.navigate);
  const language = useMain((s) => s.settings?.locale?.locale);
  const [slow, setSlow] = useState(false);
  useLocale();
  useKeptLocale(language);

  useEffect(() => {
    if (boot.phase !== "waking") return;
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [boot.phase]);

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
      setBoot({ phase: "down", error: e });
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
          {t("service.waking")}
        </p>
        <p className="m-note" role="status">
          {slow ? t("service.slow") : null}
        </p>
      </Centered>
    );
  }
  if (boot.phase === "down") {
    return (
      <Centered>
        <Seal state="rest" size={96} label="Athena" />
        <p className="m-lead" role="alert">
          {boot.error instanceof ServiceDown ? whyOf(boot.error) : reasonOf(boot.error, UNREACHABLE)}
        </p>
        {boot.error instanceof ServiceDown ? (
          <p className="m-note">
            <LastWords words={boot.error.words} />
          </p>
        ) : null}
        <button type="button" className="btn btn-primary" onClick={() => void retryService().then(wake, wake)}>
          {t("service.retry")}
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
  return (
    <>
      {isLumenRoute(route) ? <LumenShell route={route} /> : null}
      <ServiceLine />
    </>
  );
}
