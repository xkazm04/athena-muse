// Tabs over the window that put two versions of a page side by side while the owner decides about them: the setup of
// December and the first meeting. Only where the app is developed; a build never shows them.

import { useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { readKept, writeKept } from "../meeting/kept";
import "./tryout.css";

const COMPARES = import.meta.env.DEV && import.meta.env.MODE !== "test";

interface Tab {
  id: string;
  label: MessageKey;
  on: boolean;
  go: () => void;
}

export function Tabs({ of, tabs }: { of: MessageKey; tabs: Tab[] }) {
  return (
    <div className="lm-tries" data-lumen="">
      <div className="lm-try" data-lm-sheet="" data-apart="" role="tablist" aria-label={t(of)}>
        <span>{t(of)}</span>
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.on} data-try={x.id} onClick={x.go}>
            {t(x.label)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Tryout() {
  const view = useMain((s) => s.route.view);
  const navigate = useMain((s) => s.navigate);
  if (!COMPARES) return null;
  if (view !== "meet" && view !== "setup") return null;
  const before = () => {
    // looked at, not broken off: the next start does not go on with it
    const kept = readKept();
    if (!kept.done) writeKept({ ...kept, left: true });
    navigate({ view: "setup", step: null });
  };
  return (
    <Tabs
      of="setup.try"
      tabs={[
        { id: "before", label: "setup.try.before", on: view === "setup", go: before },
        { id: "new", label: "setup.try.new", on: view === "meet", go: () => navigate({ view: "meet" }) },
      ]}
    />
  );
}
