// A name that was thought of before the end (ADR 0192): while the second picture is drawn there is time for one, and
// nobody has to answer. It is kept on this computer until the making is finished or erased, so a window that is closed
// does not lose it, and stands there when the name is asked for.

import { useCallback, useState } from "react";
import { localKey } from "../../lib/local";

const KEY = "making-names";

function all(): Record<string, string> {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(localKey(KEY)) ?? "{}");
    return kept && typeof kept === "object" && !Array.isArray(kept) ? (kept as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function write(names: Record<string, string>): void {
  try {
    if (Object.keys(names).length) window.localStorage.setItem(localKey(KEY), JSON.stringify(names));
    else window.localStorage.removeItem(localKey(KEY));
  } catch {
    // storage blocked: it holds as long as the page is open
  }
}

export const nameOf = (id: string): string => {
  const name = all()[id];
  return typeof name === "string" ? name : "";
};
export function keepName(id: string, name: string): void {
  const names = { ...all() };
  if (name.trim()) names[id] = name;
  else delete names[id];
  write(names);
}
/** Finished or erased. */
export const forgetName = (id: string): void => keepName(id, "");

export function useOfferedName(id: string | undefined): [name: string, set: (name: string) => void] {
  const [now, setNow] = useState({ id, name: id ? nameOf(id) : "" });
  if (now.id !== id) setNow({ id, name: id ? nameOf(id) : "" });
  const set = useCallback(
    (name: string) => {
      setNow({ id, name });
      if (id) keepName(id, name);
    },
    [id],
  );
  return [now.id === id ? now.name : "", set];
}
