// The commands over the question box while `/` is typed: arrows go through them, Enter runs one, Tab writes it out,
// Escape puts the list away and leaves what was typed.

import { useEffect, useState, type KeyboardEvent } from "react";
import { t } from "../../locale/t";
import { offered, type Command } from "./commands";

const ID = "lm-commands";

/** The list's state for the box it belongs to. `onRun` runs one, `onWrite` puts its name into the box. */
export function useCommands(text: string, onRun: (c: Command) => void, onWrite: (text: string) => void) {
  const [at, setAt] = useState(0);
  const [away, setAway] = useState(false);
  const found = offered(text);
  const typed = text.startsWith("/");
  useEffect(() => setAt(0), [text]);
  useEffect(() => {
    if (!typed) setAway(false);
  }, [typed]);
  const shown = away ? [] : found;
  const lit = shown[Math.min(at, shown.length - 1)];
  /** True when the key was the list's. */
  const onKey = (e: KeyboardEvent): boolean => {
    if (!lit || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.key === "ArrowDown") setAt((at + 1) % shown.length);
    else if (e.key === "ArrowUp") setAt((at - 1 + shown.length) % shown.length);
    else if (e.key === "Enter") onRun(lit);
    else if (e.key === "Tab" && !e.shiftKey) onWrite(`${lit.name} `);
    else if (e.key === "Escape") setAway(true);
    else return false;
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation(); // the window's own keys (shell/keys.ts) would leave the box on Escape
    return true;
  };
  const box = lit ? ({ role: "combobox", "aria-expanded": true, "aria-controls": ID, "aria-autocomplete": "list", "aria-activedescendant": ID + lit.name } as const) : {};
  return { shown, lit, onKey, onRun, box };
}

export function CommandList({ shown, lit, onRun }: { shown: readonly Command[]; lit: Command | undefined; onRun: (c: Command) => void }) {
  if (!lit) return null;
  return (
    <ul className="lm-commands" id={ID} role="listbox" aria-label={t("keys.cmds")}>
      {shown.map((c) => (
        // the box keeps the focus: a press on a line runs it
        <li key={c.name} id={ID + c.name} role="option" aria-selected={c === lit} onMouseDown={(e) => e.preventDefault()} onClick={() => onRun(c)}>
          <code dir="ltr">{c.name}</code>
          <span>{t(c.says)}</span>
        </li>
      ))}
    </ul>
  );
}
