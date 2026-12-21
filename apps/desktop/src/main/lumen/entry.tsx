// The bar's way into Lumen (ADR 0085). Lumen is the view of a project in the booted app now; the early
// preview over a mocked Relay (Lumen.tsx) no longer takes the window over and stays only until the pages
// track retires this folder.
import { lumenRoute, routeSpace, type Route } from "../route";
import { useMain } from "../store";

/** The bar's button: opens the project this page is about (else the active one) in Lumen. */
export function LumenEntry({ route }: { route: Route }) {
  const navigate = useMain((s) => s.navigate);
  return (
    <button
      type="button"
      className="m-bar__lumen"
      title="Open this project in Lumen, the next design"
      onClick={() => navigate(lumenRoute(routeSpace(route) ?? null))}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2 2M10.6 10.6l2 2M12.6 3.4l-2 2M5.4 10.6l-2 2" />
      </svg>
      <span>Lumen</span>
    </button>
  );
}
