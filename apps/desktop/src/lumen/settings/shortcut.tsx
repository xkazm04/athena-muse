// The shortcut of her small window (ADR 0225), as Settings shows it: which one it is, that another program has it when
// that is so, with one that is free, and another one by pressing it. The shell keeps it and asks the system for it.

import { type KeyboardEvent, useState } from "react";
import { create } from "zustand";
import { chooseSmallShortcut, type SmallShortcut, smallShortcut, toggleAthena } from "../../lib/windows";
import { t } from "../locale/t";
import { keyLabel } from "../voice/keys";
import { Refused } from "./parts";

export const useShortcut = create<{ now: SmallShortcut | null }>()(() => ({ now: null }));

/** Whether another program has it is asked each time, for that changes behind the window. */
export async function readShortcut(): Promise<void> {
  try {
    useShortcut.setState({ now: (await smallShortcut()) ?? null });
  } catch {
    // not read: the row only opens the window
  }
}

/** Why it could not be had, in words; "" when it could. */
export async function chooseShortcut(keys: string | null): Promise<string> {
  try {
    useShortcut.setState({ now: (await chooseSmallShortcut(keys)) ?? null });
    return "";
  } catch (e) {
    return e === "taken" ? t("small.keys.taken", { keys: keysLabel(keys ?? "") }) : t(e === "unfit" ? "small.keys.unfit" : "settings.problem.unknown");
  }
}

const NAMES: Record<string, string> = { Super: navigator.userAgent.includes("Mac") ? "Cmd" : "Win", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
const partsOf = (keys: string): string[] => keys.split("+").map((k) => NAMES[k] ?? keyLabel(k));
/** "Ctrl + Shift + Space". It reads from the left in every language, as on the keyboard. */
export const keysLabel = (keys: string): string => `\u2066${partsOf(keys).join(" + ")}\u2069`;

const HELD = [["ctrlKey", "Ctrl"], ["altKey", "Alt"], ["shiftKey", "Shift"], ["metaKey", "Super"]] as const;
/** The keys that are down, as the shell reads them; `whole` once there is one beside those that are only held. */
export function pressedKeys(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">): { keys: string; whole: boolean } {
  const held = HELD.filter(([is]) => e[is]).map(([, name]) => name);
  const whole = !!e.code && !/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(e.code);
  return { keys: [...held, ...(whole ? [e.code] : [])].join("+"), whole };
}

const Keys = ({ keys }: { keys: string }) => (
  <span className="lm-set-keys" dir="ltr">
    {partsOf(keys).map((k) => (
      <kbd key={k}>{k}</kbd>
    ))}
  </span>
);

export function ShortcutPanel() {
  const now = useShortcut((s) => s.now);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  /** What is held while the new one is pressed; null while none is asked for. */
  const [press, setPress] = useState<string | null>(null);
  if (!now) return null;
  const choose = async (keys: string | null) => {
    setBusy(true);
    setRefused(await chooseShortcut(keys));
    setBusy(false);
  };
  const { keys, taken, free } = now;
  return (
    <section className="lm-st-sec" aria-label={t("small.keys")}>
      {keys ? <Keys keys={press || keys} /> : null}
      {/* that another program has it stands over this panel, wherever it is opened from */}
      <p>{t(!keys ? "small.keys.none.hint" : taken ? "small.keys.taken.hint" : "small.keys.hint")}</p>
      <div className="lm-st-acts">
        {taken && free ? (
          <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={busy} onClick={() => void choose(free)}>
            {t("small.keys.use", { keys: keysLabel(free) })}
          </button>
        ) : null}
        <button
          type="button"
          className="lm-btn lm-st-mini"
          aria-pressed={press !== null}
          disabled={busy}
          onClick={() => setPress(press === null ? "" : null)}
          onBlur={() => setPress(null)}
          onKeyUp={(e) => {
            if (press === null) return;
            e.preventDefault(); // the space bar is a key like any other here, and presses nothing
            setPress(pressedKeys({ ...held(e), code: "" }).keys);
          }}
          onKeyDown={(e) => {
            if (press === null || e.key === "Tab") return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape") return setPress(null);
            const next = pressedKeys(e);
            if (!next.whole) return setPress(next.keys);
            setPress(null);
            if (next.keys !== keys || taken) void choose(next.keys);
          }}
        >
          {t(press !== null ? "small.keys.press" : keys ? "small.keys.change" : "small.keys.choose")}
        </button>
        {keys ? (
          <button type="button" className="lm-btn lm-st-mini" disabled={busy} onClick={() => void choose(null)}>
            {t("small.keys.off")}
          </button>
        ) : null}
        <button type="button" className="lm-btn lm-st-mini" onClick={() => void toggleAthena()}>
          {t("small.keys.open")}
        </button>
      </div>
      <Refused reason={refused} />
    </section>
  );
}

const held = ({ ctrlKey, altKey, shiftKey, metaKey }: KeyboardEvent) => ({ ctrlKey, altKey, shiftKey, metaKey });
