import type { AboveProps } from "../../design";

/** Not drawn yet. */
export function Above({ design, onClose }: AboveProps) {
  return <button onClick={onClose}>{design.places.length}</button>;
}
