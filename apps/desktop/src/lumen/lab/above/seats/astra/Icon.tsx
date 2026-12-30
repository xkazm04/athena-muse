const strokes = {
  clash: "M3 3l12 12M15 3L3 15",
  changes: "M3 14L14 3M5 3h9v9",
  again: "M2 8a7 7 0 1 1 2 6M2 3v5h5",
  helps: "M2 10l5 5 9-12",
  new: "M9 2v14M2 9h14",
  prev: "M11 3L5 9l6 6",
  next: "M7 3l6 6-6 6",
  back: "M8 3L2 9l6 6M2 9h14",
  send: "M3 8l6-6 6 6M9 2v14",
  search: "M13 8a5.6 5.6 0 1 1-11.2 0A5.6 5.6 0 1 1 13 8ZM11.5 12l5 5",
  box: "M4 2h10q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V4q0-2 2-2z",
  checked: "M4 2h10q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V4q0-2 2-2zM5 9l2.5 2.5L13 6",
  select: "M16 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0M5.5 9l2.5 2.5L12.5 6",
  circle: "M16 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
  links: "M7 11l4-4M7 7l4-4a3 3 0 1 1 4 4l-3 3M11 11l-4 4a3 3 0 1 1-4-4l3-3",
  here: "M15 7q0 4-6 10Q3 11 3 7a6 6 0 0 1 12 0M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  speaking: "M2 8v3M5.5 4v10M9 1v16M12.5 6v6M16 8v2",
  map: "M2 9h5C11 9 8 3 13 3h3M7 9h9M6 9c5 0 2 6 7 6h3",
};

export function Icon({ name, size = 17 }: { name: keyof typeof strokes; size?: number }) {
  return <svg className={["prev","next","back","map"].includes(name) ? "as-flip" : undefined} width={size} height={size} viewBox="0 0 18 18" aria-hidden="true"><path d={strokes[name]} /></svg>;
}
