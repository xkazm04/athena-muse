// English words for the figures a report part draws in a blueprint's panel: a graph of work, a gauge, an
// evidence matrix, a map and a gallery, and a trend's rows. Keys start with "figures." so no two files
// can claim the same one.

import type { Entry } from "./entry";

export const figures = {
  // each new kind of part, as the blueprint names it
  "figures.kind.graph": "A graph of work",
  "figures.kind.gauge": "A gauge",
  "figures.kind.matrix": "An evidence matrix",
  "figures.kind.map": "A map",
  "figures.kind.gallery": "A gallery",

  // what each says when its records hold nothing for it
  "figures.empty.graph": "No work to draw yet.",
  "figures.empty.gauge": "No reading to set on its range yet.",
  "figures.empty.matrix": "No findings yet.",
  "figures.empty.map": "No reading names its place yet.",
  "figures.empty.gallery": "No pictures yet.",

  // the record kind and its fields
  "figures.kinds.finding": { one: "finding", other: "findings" },
  "figures.field.claim": "Claim",
  "figures.field.holds": "How it holds",
  "figures.field.quote": "Quote",
  "figures.field.where": "Where",
  "figures.field.at": "Found",
  "figures.field.after": "Waits on",
  "figures.field.caption": "Caption",
  "figures.field.lat": "Latitude",
  "figures.field.lon": "Longitude",
} as const satisfies Record<string, Entry>;
