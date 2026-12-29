// What Athena says on a page as the window writes it: a figure or a value she named stands in the reader's own numbers.

import type { OwnField, OwnSet, OwnValue, PagePartField, PageSaid } from "../../lib/contract";
import { currencyNames } from "../locale/format";
import { t } from "../locale/t";
import { valueWords } from "./saying";

const NAMED = /\{([^{}\s]+)\}/g;

/** Whether the words after a sum name its currency themselves ("25 dinars", "12 euros"): then the number stands alone. */
function namesIt(currency: string, language: string, after: string): boolean {
  const word = /^\s*([\p{L}€$£]+)/u.exec(after)?.[1]?.toLowerCase();
  if (!word) return false;
  const names = currencyNames(currency, [language, "en"]);
  return names.some((name) => name === word || (name.length > 3 && word.length > 3 && word.slice(0, 4) === name.slice(0, 4)));
}

export function herWords(own: OwnSet, said: Pick<PageSaid, "say" | "figures" | "values">): string {
  return said.say.replace(NAMED, (all, id: string, at: number) => {
    if (id.startsWith("value:")) {
      const spec = own.values.find((v) => `value:${v.key}` === id);
      if (!spec) return all;
      const v = said.values?.[spec.key];
      return v === undefined || v === null ? t("say.unknown") : valueWords(spec.type === "money" ? spec : { ...spec, unit: undefined }, v, {}, own.region);
    }
    const named = id.replace(/^in_words:/, ""), worked = said.figures.find((f) => f.id === named);
    if (!worked) return all;
    const unit = own.figures.find((f) => f.key === worked.key)?.unit;
    const day = typeof worked.value === "string" && /^\d{4}-\d\d(-\d\d)?$/.exec(worked.value);
    const as: OwnField = { key: id, label: "", type: /^[A-Z]{3}$/.test(unit ?? "") ? "money" : day ? (day[1] ? "day" : "month") : "words", ...(unit ? { unit } : {}) };
    // she writes any unit but a currency herself
    if (as.type !== "money") delete as.unit;
    // the figure's own sentence, the one the person signed: for less than none it says so without a minus
    const whole = named !== id && worked.in_words, rough = worked.said, n = rough?.n ?? worked.value, value = whole && typeof n === "number" ? Math.abs(n) : n;
    const number = value === undefined ? t("say.unknown") : valueWords(as, value, {}, own.region);
    if (whole) {
      const bare = as.type === "money" && typeof value === "number" && namesIt(as.unit!, own.language, whole.split("{n}")[1] ?? "");
      return whole.replaceAll("{n}", () => (bare ? valueWords({ ...as, type: "number", unit: undefined }, value) : number));
    }
    // the word for "about" is said once: she may have written it herself
    return rough?.about && !said.say.slice(0, at).toLowerCase().trimEnd().endsWith(rough.about.trim()) ? rough.about + number : number;
  });
}

/** One side of a field she would change; a link comes with the name it points to. */
export function partWords(field: PagePartField, v: unknown): string {
  const as = { key: "", label: field.label, type: field.type === "link" || field.type === "links" ? "words" : field.type, ...(field.unit ? { unit: field.unit } : {}) } as OwnField | OwnValue;
  return v === undefined ? t("say.nothing") : valueWords(as, v);
}
