// Picking one project. A few are the system's own select. With more than it can be read through, a box that
// finds one by its words, with the first matches under it: hundreds of options are neither drawn nor scrolled.

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { finder } from "../../lib/find";
import { t } from "../locale/t";

/** With more projects than this, one is found by typing. */
export const PICK_FIND = 12;
const MATCHES = 8;

interface ProjectPickProps {
  spaces: SpaceSummary[];
  /** A project's id, or one of the `first` ones'. */
  value: string;
  onPick: (id: string) => void;
  /** What can be chosen besides a project, listed before them. */
  first?: { id: string; label: string }[];
  className: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
}

export function ProjectPick({ spaces, value, onPick, first = [], ...field }: ProjectPickProps) {
  if (spaces.length > PICK_FIND) return <Find spaces={spaces} value={value} onPick={onPick} first={first} {...field} />;
  return (
    <select {...field} value={value} onChange={(e) => onPick(e.target.value)}>
      {first.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
      {spaces.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

function Find({ spaces, value, onPick, first = [], className, ...field }: ProjectPickProps) {
  const listId = useId();
  /** What is typed; null while the list is closed and the box says what is chosen. */
  const [typed, setTyped] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const open = typed !== null;
  const [found, more] = useMemo(() => {
    if (typed === null) return [[], 0];
    const finds = finder(typed);
    const projects = finds ? spaces.filter(finds) : spaces;
    const all = finds ? [] : first;
    return [[...all, ...projects.slice(0, MATCHES).map((s) => ({ id: s.id, label: s.name }))], Math.max(0, projects.length - MATCHES)];
  }, [typed, spaces, first]);
  const now = first.find((o) => o.id === value)?.label ?? spaces.find((s) => s.id === value)?.name ?? "";

  const show = () => {
    if (open || field.disabled) return;
    setTyped("");
    setAt(0);
  };
  const pick = (id: string) => {
    setTyped(null);
    if (id !== value) onPick(id);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (found.length) setAt((at + step + found.length) % found.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      const one = found[at];
      if (one) pick(one.id);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation(); // it closes the list, not the layer the list stands on
      setTyped(null);
    }
  };

  return (
    <div className="lm-pl-pick">
      <input
        {...field}
        type="text"
        role="combobox"
        className={className}
        autoComplete="off"
        spellCheck={false}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && found[at] ? `${listId}-${at}` : undefined}
        placeholder={open ? now || t("places.find") : t("places.find")}
        value={typed ?? now}
        onClick={show}
        onChange={(e) => {
          setTyped(open ? e.target.value : e.target.value.replace(now, ""));
          setAt(0);
        }}
        onKeyDown={keys}
        onBlur={() => setTyped(null)}
      />
      {open ? (
        <ul id={listId} role="listbox" aria-label={t("places.find")} className="lm-pl-pick__list">
          {found.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.id === value}
              data-at={i === at ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()} // the box keeps the focus until the click lands
              onClick={() => pick(o.id)}
            >
              {o.label}
            </li>
          ))}
          {more || !found.length ? (
            <li role="presentation" className="lm-pl-meta">
              {found.length ? t("places.more", { n: more }) : t("places.find.none")}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
