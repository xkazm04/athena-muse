// An answer in words, for the reader: what is said back to them, and what a list of answers shows.

import { andList, dateFormat, numberFormat } from "../locale/format";
import { t } from "../locale/t";
import { optionOf, type Step, type Value } from "./steps";

/** Dates are kept as days without a time: read and written at the same hour everywhere. */
export const dayWords = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" }): string =>
  dateFormat({ ...opts, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export function amountWords(answer: Step["answer"], n: number): string {
  if (answer.as !== "amount") return numberFormat().format(n);
  if (answer.money) return numberFormat({ style: "currency", currency: answer.money, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
  const figure = numberFormat({ maximumFractionDigits: 2 }).format(n);
  return answer.unit ? `${figure} ${answer.unit}` : figure;
}

/** A place on a scale: its own name, one of the two ends, or how far it is between them. */
export function placeWords(answer: Extract<Step["answer"], { as: "scale" }>, at: number): string {
  const last = answer.stops - 1;
  const own = answer.names?.[at];
  if (own) return own;
  if (at === 0) return answer.ends[0];
  if (at === last) return answer.ends[1];
  if (at === last / 2) return t("talk.scale.middle");
  return t("talk.scale.towards", { end: at < last / 2 ? answer.ends[0] : answer.ends[1] });
}

export function named(step: Step, value: Value): string {
  const { answer } = step;
  switch (value.as) {
    case "one":
      return optionOf(answer, value.id)?.title ?? value.id;
    case "several":
      return value.ids.length ? andList(value.ids.map((id) => optionOf(answer, id)?.title ?? id)) : t("talk.named.none");
    case "scale":
      return answer.as === "scale" ? placeWords(answer, value.at) : "";
    case "compare":
      return value.id === null ? (answer.as === "compare" && answer.same) || t("talk.named.same") : (optionOf(answer, value.id)?.title ?? value.id);
    case "day":
      return dayWords(value.day);
    case "amount":
      return amountWords(answer, value.amount);
    case "yes": {
      const side = value.yes ? ((answer.as === "yes" && answer.yes) || t("talk.yes")) : ((answer.as === "yes" && answer.no) || t("talk.no"));
      return value.reason ? t("talk.named.reason", { answer: side, reason: value.reason }) : side;
    }
    case "words":
      return value.text;
    case "open":
      return t(`talk.named.${value.how}`);
  }
}
