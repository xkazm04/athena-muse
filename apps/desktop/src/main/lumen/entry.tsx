// The way into the Lumen preview and back. The preview loads on first use, so the shell carries none
// of its fonts or styles until someone opens it, and it needs no service: everything in it is simulated.
import { lazy, Suspense, useEffect } from "react";
import type { Route } from "../route";
import { useMain } from "../store";

const Lumen = lazy(() => import("./Lumen"));

let back: Route = { view: "home" };

/** The bar's button: remembers where you were, then opens the preview over the whole window. */
export function LumenEntry({ route }: { route: Route }) {
  const navigate = useMain((s) => s.navigate);
  return (
    <button
      type="button"
      className="m-bar__lumen"
      title="Preview the next design, Lumen, on one simulated project"
      onClick={() => {
        back = route;
        navigate({ view: "lumen" });
      }}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2 2M10.6 10.6l2 2M12.6 3.4l-2 2M5.4 10.6l-2 2" />
      </svg>
      <span>Lumen</span>
    </button>
  );
}

/** `#lumen`: the preview, full window. Leaving goes back to where the button was pressed. */
export function LumenRoute() {
  const navigate = useMain((s) => s.navigate);
  const syncRoute = useMain((s) => s.syncRoute);
  useEffect(() => {
    // The shell, which normally follows the address, is not mounted while the preview is open.
    const on = () => syncRoute(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, [syncRoute]);
  return (
    <Suspense fallback={<div className="m-lumen-wait" aria-busy="true" />}>
      <Lumen onExit={() => navigate(back)} />
    </Suspense>
  );
}
