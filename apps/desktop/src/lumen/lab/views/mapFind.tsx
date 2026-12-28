// Choosing one by its name, wherever it is and whether or not the map shows it just now: a few letters, the names they
// fit, and one of those by the arrows and Enter or by a press. For what a decision rests on, and for the area it goes to.

import { useEffect, useId, useMemo, useState, type CSSProperties, type KeyboardEvent } from "react";
import { FIND } from "./map.words";

export interface Find {
  id: string;
  name: string;
  /** Where it is, said after it; and its colour. */
  of: string;
  hue: number | null;
}

const plain = (words: string) => words.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

/** Those a few letters fit: names that begin with them, then names with words that do, then what only has them somewhere.
 *  `all` is in the order that is best while nothing is typed. */
export function fitting(all: readonly Find[], typed: string): Find[] {
  const parts = plain(typed).split(/\s+/).filter(Boolean);
  if (!parts.length) return [...all];
  const start = parts.join(" ");
  const rank = (f: Find): number => {
    const [name, all] = [plain(f.name), plain(`${f.name} ${f.of}`)];
    if (!parts.every((p) => all.includes(p))) return 9;
    if (name.startsWith(start)) return 0;
    const words = name.split(/[^\p{L}\p{N}]+/u);
    return parts.every((p) => words.some((w) => w.startsWith(p))) ? 1 : 2;
  };
  return all.map((f) => [f, rank(f)] as const).filter(([, r]) => r < 9).sort((a, b) => a[1] - b[1]).map(([f]) => f);
}

interface FinderProps {
  all: readonly Find[];
  label: string;
  /** How many have room. */
  most: number;
  /** The one that Enter would take. */
  onOver: (id: string | null) => void;
  onPick: (id: string) => void;
  onLeave: () => void;
}

export function Finder({ all, label, most, onOver, onPick, onLeave }: FinderProps) {
  const [typed, setTyped] = useState("");
  // nothing is taken before a letter is typed or an arrow pressed
  const [i, setI] = useState(-1);
  const list = useId();
  const fits = useMemo(() => fitting(all, typed), [all, typed]);
  const rows = fits.slice(0, most);
  const at = Math.min(i, rows.length - 1);
  const on = at < 0 ? null : rows[at]!.id;
  useEffect(() => onOver(on), [on, onOver]);
  useEffect(() => () => onOver(null), [onOver]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Tab") e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = rows.length;
      if (n) setI(e.key === "ArrowDown" ? (at + 1) % n : (Math.max(at, 0) + n - 1) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (on) onPick(on);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (!typed) return onLeave();
      setTyped("");
      setI(-1);
    }
  };
  return (
    <div className="lm-map-find">
      <input
        type="text"
        role="combobox"
        dir="auto"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls={list}
        aria-activedescendant={on ? `${list}-${on}` : undefined}
        aria-label={label}
        placeholder={FIND.holder}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setI(e.target.value.trim() ? 0 : -1);
        }}
        onKeyDown={onKeyDown}
      />
      <ul id={list} role="listbox" aria-label={label}>
        {rows.map((r) => (
          <li key={r.id} id={`${list}-${r.id}`} role="option" aria-selected={r.id === on} data-hue={r.hue === null ? undefined : ""} style={(r.hue === null ? {} : { "--lm-hue": r.hue }) as CSSProperties} onPointerDown={(e) => e.preventDefault()} onClick={() => onPick(r.id)}>
            <span dir="auto">{r.name}</span>
            {r.of ? <small dir="auto">{r.of}</small> : null}
          </li>
        ))}
      </ul>
      {fits.length > rows.length ? <p>{FIND.more(fits.length - rows.length)}</p> : fits.length ? null : <p>{FIND.none}</p>}
    </div>
  );
}
