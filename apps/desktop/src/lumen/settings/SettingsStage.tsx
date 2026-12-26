// Settings inside Lumen: every setting the person can change, live on the daemon, as panels on the stage.
// L0 is the overview, one panel per item with a figure, a line and where it stands; L1 gives one item the
// stage with its controls and, beside them, what it does and where it is kept. `#settings/<item>` names the
// open item and is kept in step with it both ways: a click or Escape writes the address, and an address
// typed or followed opens the item. The old shell's names (engine, look, accounts, data, devices) still
// open their items. The stage wears the palette the person chose, so a look is judged where it is chosen.

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useMain } from "../../main/store";
import { toggleAthena } from "../../lib/windows";
import { useAppEvents } from "../../ui";
import { t } from "../locale/t";
import { useStageHead, usePrompts } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { focusPanel, unfocus, useLayers } from "../shell/state";
import type { PanelDef, Prompt, StageProps } from "../shell/types";
import { useWalk } from "../setup/walk";
import { useAccountsItem } from "./accounts";
import { useCostsItem } from "./costs";
import { useDataItem } from "./data";
import { useDevicesItem } from "./devices/item";
import { useEngineItem } from "./engine";
import { onSettingsEvent } from "./events";
import { useLabItem } from "./lab";
import { useLinksItem } from "./links";
import { useLookItem } from "./look";
import { useMannerItem } from "./manner";
import { StandingChip } from "./parts";
import { usePeopleItem } from "./people/item";
import { useSpendItem } from "./spend";
import { ITEMS, isItem, type Item, type ItemDef } from "./types";
import { useVoiceItem } from "./voice";
import "./settings.css";

/** Every item, in ITEMS' order. Hooks, so each item reads and follows its own part of the daemon. */
function useItems(): ItemDef[] {
  const items = [
    useEngineItem(),
    useSpendItem(),
    useLookItem(),
    useMannerItem(),
    useVoiceItem(),
    useAccountsItem(),
    useLinksItem(),
    useDevicesItem(),
    usePeopleItem(),
    useLabItem(),
    useCostsItem(),
    useDataItem(),
  ];
  return ITEMS.map((id) => items.find((i) => i.id === id)!);
}

/** An item as a panel: its glance at L0 and its controls once it has the stage. */
function panelOf(def: ItemDef, focused: boolean): PanelDef {
  const body: ReactNode = focused ? (
    <div className="lm-st-detail">{def.detail()}</div>
  ) : (
    <div className="lm-st-l0">
      {def.glance}
      {def.standing ? <StandingChip standing={def.standing} word={def.word} /> : null}
    </div>
  );
  return {
    id: def.id,
    title: def.title,
    sub: def.sub,
    tag: def.tag,
    span: def.span,
    state: def.state,
    problem: def.problem,
    retry: def.retry,
    empty: def.empty,
    partial: def.state === "partial" ? t("settings.partial", { why: def.problem ?? "" }) : undefined,
    wait: t("settings.reading"),
    body,
    more: def.about,
    pointAs: def.title,
  };
}

export function SettingsStage({ step }: StageProps) {
  const navigate = useMain((s) => s.navigate);
  const loadSettings = useMain((s) => s.loadSettings);
  const focused = useLayers((s) => s.focused);
  const items = useItems();
  const item: Item | null = isItem(step) ? step : null;
  const unknown = step && !item ? step : null;

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);
  useAppEvents(onSettingsEvent);

  // The address and the open item follow each other. The address's item is opened once this stage's first
  // effects have run, so the address does not first follow the layers as they were before it opened.
  const live = useRef(false);
  useEffect(() => {
    const id = setTimeout(() => {
      live.current = true;
      const want = isItem(step) ? step : null;
      if (want) focusPanel(want);
    }, 0);
    return () => clearTimeout(id);
    // once, when the stage opens; later addresses go through the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!live.current) return;
    const now = useLayers.getState().focused;
    if (item === now) return;
    if (item) focusPanel(item);
    else unfocus();
  }, [item]);
  useEffect(() => {
    if (!live.current) return;
    const open = isItem(focused) ? focused : null;
    if (open !== item && !(open === null && unknown)) navigate({ view: "settings", item: open });
    // the address follows the layers; `item` is read, not followed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

  const open = items.find((i) => i.id === focused) ?? null;
  const at = open ? ITEMS.indexOf(open.id) : -1;
  const head = useMemo(
    () => ({
      kicker: open ? [t("settings.kicker"), open.title] : [t("settings.kicker"), t("settings.kicker.count", { n: ITEMS.length })],
      title: open ? open.question : unknown ? t("settings.missing", { name: unknown }) : t("settings.title"),
      titleText: open ? open.question : unknown ? t("settings.missing", { name: unknown }) : t("settings.title"),
      tools: open ? (
        <span className="lm-st-hop">
          <button type="button" className="lm-btn lm-st-mini" title={t("settings.prev")} onClick={() => focusPanel(ITEMS[(at + ITEMS.length - 1) % ITEMS.length]!)}>
            <i className="lm-chev lm-st-back" aria-hidden="true" />
            {items[(at + ITEMS.length - 1) % ITEMS.length]!.title}
          </button>
          <button type="button" className="lm-btn lm-st-mini" title={t("settings.next")} onClick={() => focusPanel(ITEMS[(at + 1) % ITEMS.length]!)}>
            {items[(at + 1) % ITEMS.length]!.title}
            <i className="lm-chev" aria-hidden="true" />
          </button>
        </span>
      ) : undefined,
    }),
    [open, at, items, unknown],
  );
  useStageHead(head);

  const prompts = useMemo<Prompt[]>(
    () => [
      {
        label: t("settings.prompt.welcome"),
        run: () => {
          // The welcome is the Lumen setup's greeting (ADR 0090): it opens again; nothing already set changes.
          useWalk.getState().set((w) => {
            w.seen = false;
          });
          navigate({ view: "setup", step: "engine" });
        },
      },
      { label: t("settings.prompt.her"), run: () => void toggleAthena() },
      { label: t("settings.prompt.twins"), run: () => navigate({ view: "twins" }) },
    ],
    [navigate],
  );
  usePrompts(prompts);

  const panels = items.map((def) => panelOf(def, def.id === focused));
  return <PanelGrid label={t("settings.panels")} panels={panels} />;
}
