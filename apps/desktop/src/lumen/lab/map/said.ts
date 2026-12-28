// What the map says, from the catalog, in the language of the page: its owner hands these to it (words.ts).

import { andList } from "../../locale/format";
import { isolated, t } from "../../locale/t";
import type { MapWords, ThingFacts } from "./words";

const names = (of: readonly string[]) => andList(of.map(isolated));
/** Sentences, each heard on its own. */
const heard = (parts: (string | false)[]) =>
  parts
    .filter((p): p is string => !!p)
    .map((p) => p.replace(/[.]$/, ""))
    .join(". ");

const stateOf = (f: ThingFacts) => t(f.kind === "idea" ? "lab.map.is.idea" : f.state === "draft" ? "lab.map.is.draft" : "lab.map.is.kept");

export const mapWords = (): MapWords => ({
  canvas: (name, n) => heard([isolated(name), t("lab.areas", { n: n.areas }), t("lab.map.decisions", { n: n.decisions }), n.ideas > 0 && t("lab.ideas.n", { n: n.ideas }), t("lab.map.ties", { n: n.ties }), n.asked.length > 0 && t("lab.map.touches", { names: names(n.asked) })]),
  thing: (f) =>
    heard([
      f.name,
      stateOf(f),
      f.again && t("lab.map.is.again"),
      f.sign !== null && t(`lab.map.sign.${f.sign}`),
      f.clash.length > 0 && t("lab.map.is.clash", { names: names(f.clash) }),
      f.text !== f.name && f.text,
      f.on.length > 0 && t("lab.map.is.on", { names: names(f.on) }),
      f.by.length > 0 && t("lab.map.is.by", { names: names(f.by) }),
    ]),
  area: (name, count, waits) => heard([t("lab.map.area", { name: isolated(name), points: t("lab.map.decisions", { n: count }) }), waits > 0 && t("lab.map.waits", { n: waits })]),
  marked: (n) => t("lab.map.marked", { n }),
  moved: (n) => t("lab.map.moved", { n }),
  went: (name, area) => t("lab.map.went", { name: isolated(name), area: isolated(area) }),
  rests: (name, on) => t("lab.map.rests", { name: isolated(name), on: isolated(on) }),
  put: (name) => t("lab.map.put", { name: isolated(name) }),
  list: (name) => t("lab.map.list", { name: isolated(name) }),
  open: t("lab.map.read"),
  rewrite: t("lab.map.rewrite"),
  addTo: (area) => t("lab.map.addTo", { area: isolated(area) }),
  picked: (n) => t("lab.map.picked", { n }),
  move: t("lab.map.move"),
  ask: t("lab.map.ask"),
  out: t("lab.map.out"),
  about: t("lab.map.about"),
  keepIt: t("lab.map.keepIt"),
  keepAll: (n) => t("lab.map.keepAll", { n }),
  leaveIt: t("lab.map.leaveIt"),
  take: t("lab.offer.take"),
  refuse: t("lab.offer.leave"),
  holds: t("lab.map.holds"),
  acts: (name) => t("lab.map.acts", { name: isolated(name) }),
  others: t("lab.map.others"),
  write: t("lab.map.write"),
  reword: (name) => t("lab.map.reword", { name: isolated(name) }),
  name: t("lab.map.name"),
  text: t("lab.map.text"),
  on: (name) => t("lab.map.is.on", { names: isolated(name) }),
  into: (area) => t("lab.map.into", { area: isolated(area) }),
  keep: t("lab.map.keep"),
  lose: t("lab.map.lose"),
  drop: t("lab.map.drop"),
  stay: t("lab.map.stay"),
  find: t("lab.map.find"),
  hits: (nth, count) => (!count ? t("lab.map.hits.none") : nth ? t("lab.map.hits.nth", { nth, n: count }) : t("lab.map.hits", { n: count })),
  before: t("lab.map.before"),
  next: t("lab.map.next"),
  close: t("lab.map.close"),
  zoom: t("lab.map.zoom"),
  farther: t("lab.map.farther"),
  percent: (n) => t("lab.map.percent", { n }),
  full: t("lab.map.full"),
  closer: t("lab.map.closer"),
  all: t("lab.map.all"),
  tidy: t("lab.map.tidy"),
  undo: t("lab.map.undo"),
  redo: t("lab.map.redo"),
  back: t("lab.map.back"),
  more: (n) => t("lab.map.more", { n }),
});
