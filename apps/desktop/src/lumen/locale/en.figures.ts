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
  "figures.kind.table": "A table",
  "figures.kind.checklist": "A checklist",
  "figures.kind.timeline": "A timeline",

  // what each says when its records hold nothing for it
  "figures.empty.graph": "No work to draw yet.",
  "figures.empty.gauge": "No reading to set on its range yet.",
  "figures.empty.matrix": "No findings yet.",
  "figures.empty.map": "No reading names its place yet.",
  "figures.empty.gallery": "No pictures yet.",
  "figures.empty.table": "No rows yet.",
  "figures.empty.checklist": "Nothing to tick yet.",
  "figures.empty.timeline": "No steps yet.",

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
  "figures.field.list": "List",
  "figures.field.order": "Place",
  "figures.field.when": "When",
  "figures.field.done": "Ticked",
  "figures.field.cells": "Columns",

  // a graph of work
  "figures.graph.open": "Open",
  "figures.graph.late": "Past due",
  "figures.graph.done": "Done",
  "figures.graph.dropped": "Dropped",
  "figures.graph.node": "{name}: {state}, due {due}",
  "figures.graph.sets": "sets the date",
  "figures.graph.about": "≈ {day}",
  "figures.graph.line": "{name} sets the date",
  "figures.graph.none": { one: "{n} piece of work open", other: "{n} pieces of work open" },
  "figures.graph.aria": { one: "{name}: {n} piece of work and what it waits on", other: "{name}: {n} pieces of work and what each waits on" },
  "figures.graph.lead": {
    one: "{n} piece of work from {what}. The marked chain is the open work that ends latest: it sets the date.",
    other: "{n} pieces of work from {what}, each joined to what it waits on. The marked chain is the open work that ends latest: it sets the date.",
  },
  "figures.graph.onChain": "On the chain",
  "figures.graph.chain": "The chain that sets the date",
  "figures.graph.rest": "The rest of the work",
  "figures.graph.sub": { one: "{n} piece of work", other: "{n} pieces of work" },
  "figures.more": { one: "{n} more not drawn.", other: "{n} more not drawn." },

  // a gauge
  "figures.gauge.line": "between {low} and {high}",
  "figures.gauge.first": "first {value}",
  "figures.gauge.aria": "{name}: {value}, between {low} and {high}",
  "figures.gauge.now": "Now",
  "figures.gauge.low": "Lowest",
  "figures.gauge.high": "Highest",
  "figures.gauge.firstWord": "First reading",
  "figures.gauge.readings": "Readings",
  "figures.gauge.whole": "The whole it is counted of",
  "figures.gauge.lead": "The latest reading of {what}, set between the lowest and the highest it has read. No target is set: every end is the records'.",
  "figures.gauge.leadPercent": "The latest reading of {what}, set on nought to a hundred percent. No target is set.",
  "figures.gauge.leadCount": "How many of {whole} are {what}, set on nought to the whole.",

  // an evidence matrix
  "figures.matrix.shown": "Shown in work",
  "figures.matrix.said": "Only said",
  "figures.matrix.missing": "Not covered yet",
  "figures.matrix.none": "nothing found",
  "figures.matrix.aria": "{n} sources against {m} claims",
  "figures.matrix.lead": "Each of {n} sources against {m} claims: whether its work shows the claim, it only says so, or it does not cover it yet. Nothing is scored or ranked.",
  "figures.matrix.quotes": "What each source shows, in its words",
  "figures.matrix.sub": "{n} × {m}",
  "figures.matrix.count": "{n} shown",

  // a map
  "figures.map.line": "from {low} to {high}",
  "figures.map.place": "A place",
  "figures.map.places": "Places",
  "figures.map.unplaced": "Read with no place",
  "figures.map.aria": { one: "{name}: {n} place", other: "{name}: {n} places" },
  "figures.map.lead": "The latest reading at each place the records name, drawn on a plain projection. No map service is asked: the places are the records' own.",
  "figures.map.metres": "{n} m",
  "figures.map.km": "{n} km",

  // a gallery
  "figures.gallery.ref": "the picture {name}",
  "figures.gallery.pictures": "Pictures",
  "figures.gallery.other": "Other files",
  "figures.gallery.lead": { one: "{n} picture the project holds, with its caption.", other: "{n} pictures the project holds, side by side, each with its caption." },
  "figures.gallery.from": "The project's files, read on this computer",
  "figures.gallery.sub": { one: "{n} picture", other: "{n} pictures" },

  // a trend's rows
  "figures.rows.ref": "{name}: {value}",
  "figures.rows.lead": { one: "{n} reading over time, its latest beside it.", other: "{n} readings over time side by side, each with its latest." },
  "figures.rows.sub": { one: "{n} signal", other: "{n} signals" },

  // a table, a checklist and a timeline: lines the person sorts, ticks and keeps
  "figures.table.sub": { one: "{n} row", other: "{n} rows" },
  "figures.table.sort": "Sort by {column}",
  "figures.table.lead": { one: "{n} row in {m} columns; a head sorts by its column.", other: "{n} rows in {m} columns; a head sorts by its column." },
  "figures.table.assumed": "Assumed by Athena",
  "figures.check.sub": "{done} of {total} ticked",
  "figures.check.lead": "{done} of {total} ticked. A tick is kept; tick again to take it back.",
  "figures.check.problem": "That tick was not kept. Try again.",
  "figures.steps.sub": { one: "{n} step", other: "{n} steps" },
  "figures.steps.dated": { one: "{n} step, by date.", other: "{n} steps, by date." },
  "figures.steps.listed": { one: "{n} step, in order.", other: "{n} steps, in order." },
  "figures.steps.today": "Today",
  "figures.steps.done": "done",
} as const satisfies Record<string, Entry>;
