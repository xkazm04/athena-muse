// A value of a card's arguments as the trusted frame shows it, wherever one stands on the sheet.

import type { ReactNode } from "react";

/**
 * A value of a card's arguments exactly as it is signed: words whole, a figure or a yes or no as JSON
 * writes it, a list as its items in order, and a structure (a record's body) as its own fields, named
 * by their keys, in order, to any depth. Nothing is cut, hidden or reworded: the sheet scrolls instead.
 */
export function Signed({ value }: { value: unknown }): ReactNode {
  if (Array.isArray(value)) {
    if (!value.length) return <code dir="ltr">[]</code>;
    return (
      <ol className="lm-meta__list">
        {value.map((v, i) => (
          <li key={i} dir="auto">
            <Signed value={v} />
          </li>
        ))}
      </ol>
    );
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (!entries.length) return <code dir="ltr">{"{}"}</code>;
    return (
      <dl className="lm-meta lm-meta--in">
        {entries.map(([k, v]) => (
          <div key={k}>
            <dt dir="auto">{k}</dt>
            <dd dir="auto">
              <Signed value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  if (value === "") return <code dir="ltr">""</code>;
  return typeof value === "string" ? value : <code dir="ltr">{JSON.stringify(value) ?? String(value)}</code>;
}
