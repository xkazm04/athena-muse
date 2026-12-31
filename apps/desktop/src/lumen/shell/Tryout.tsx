// Tabs over the window that put versions of a page side by side while the owner decides about them: the setup of
// December and the first meeting, and three places for the reports people sent. Only where the app is developed; a build never shows them.

import { useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { useHomeKind } from "../home/kind";
import { readKept, writeKept } from "../meeting/kept";
import { chooseForm, type Form, useSent } from "../sent/store";
import { togglePop } from "./state";
import "./tryout.css";

const COMPARES = import.meta.env.DEV && import.meta.env.MODE !== "test";

interface Tab {
  id: string;
  label: MessageKey;
  on: boolean;
  go: () => void;
}

function Tabs({ of, tabs, low }: { of: MessageKey; tabs: Tab[]; low?: boolean }) {
  return (
    <div className="lm-tries" data-lumen="">
      <div className="lm-try" data-lm-sheet="" data-apart="" data-low={low ? "" : undefined} role="tablist" aria-label={t(of)}>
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

/** Three places for the reports people sent, side by side: each tab goes where its own is seen. */
function Reports({ form }: { form: Form }) {
  const choose = (next: Form) => {
    chooseForm(next);
    if (next === "people") return togglePop("friends");
    useMain.getState().navigate({ view: next === "stars" ? "projects" : "home" });
  };
  return <Tabs of="sent.try" low tabs={(["letters", "stars", "people"] as const).map((id) => ({ id, label: `sent.try.${id}`, on: form === id, go: () => choose(id) }))} />;
}

export function Tryout() {
  const view = useMain((s) => s.route.view);
  const navigate = useMain((s) => s.navigate);
  const home = useHomeKind((s) => s.kind);
  const received = useSent((s) => s.items.length > 0);
  const form = useSent((s) => s.form);
  if (!COMPARES) return null;
  if ((view === "home" && home === "near") || view === "projects") return received ? <Reports form={form} /> : null;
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
