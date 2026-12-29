// How a figure is said that was signed without `round`: "13 weeks left" for 13.57. The daemon's twin is `pages/spoken.py`; both are held to the
// table `tests/pages/spoken.json`. A plain script: it sets `globalThis.athenaSpoken`.
//
// Only what comes out of a division and is counted in whole ones (weeks, evenings, people, pieces) is rounded. What somebody entered stands as they entered it, and money and
// whatever keeps somebody safe is never rounded here. And it never changes what is true: no "not enough" turns into
// enough and nothing into none, or the finer number stands. The time that is left is said
// shorter, and what is needed in it as more: the harder truth. Where nobody can tell which way is harder, it is the nearest
// one, with "about".
((g) => {
  "use strict";
  /** How far a rounded number may be from the exact one, as a part of it. */
  const FAR = 0.1;
  /** What may stand before a number that is not exact; the first is the one we write. */
  const ABOUT = {
    en: ["about", "around", "roughly", "approximately", "almost", "nearly", "some"], ar: ["نحو", "حوالي", "قرابة", "تقريبا", "تقريبًا"], cs: ["asi", "zhruba", "přibližně", "kolem", "okolo", "skoro", "téměř"],
    de: ["etwa", "ungefähr", "rund", "circa", "ca.", "fast", "knapp", "gut"], fr: ["environ", "presque", "près de"], it: ["circa", "quasi"], nl: ["ongeveer", "circa", "bijna"],
  };
  const isNumber = (v) => typeof v === "number" && Number.isFinite(v), OPS = ["plus", "minus", "times", "divide"];
  const byKey = (list, key) => (list || []).find((x) => x.key === key);
  /** The parts of a rule that are rules; a figure's key among them is that figure's rule. */
  const parts = (rule) => (rule && typeof rule === "object" ? OPS.flatMap((op) => (Array.isArray(rule[op]) ? rule[op] : [])) : []);
  const ruleOf = (set, x) => (typeof x === "string" ? byKey(set.figures, x)?.rule : x);

  function divided(set, given, seen = []) {
    if (typeof given === "string" && seen.includes(given)) return false;
    const rule = ruleOf(set, given), next = typeof given === "string" ? [...seen, given] : seen;
    return !!rule && typeof rule === "object" && (Array.isArray(rule.divide) || parts(rule).some((x) => divided(set, x, next)));
  }
  /** A field of a kind by its name; `piece.places` is asked of the kind that `piece` points to. */
  const fieldOf = (set, kind, path) => {
    const [first, ...rest] = String(path).split("."), f = byKey(byKey(set.kinds, kind)?.fields, first);
    return rest.length && f ? fieldOf(set, f.kind, rest.join(".")) : f;
  };
  /** The field a rule reads its number from, or the value: what says whether it is money or keeps somebody safe. */
  const reads = (set, rule) => {
    if (typeof rule.value === "string") return [byKey(set.values, rule.value)];
    if (typeof rule.sum === "string") return (rule.of || []).map((p) => fieldOf(set, rule.sum, p));
    if (typeof rule.pick === "string") return [fieldOf(set, rule.from, rule.take || rule.of)];
    if (typeof rule.told === "string") return [byKey(set.values, rule.told)];
    if (typeof rule.own === "string") { const [kind, ...path] = rule.own.split("."); return [fieldOf(set, kind, path.join("."))]; }
    return [];
  };
  /** How often money stands in it: once in a sum of money, not at all in the weeks that it lasts. */
  function money(set, given, seen = []) {
    if (typeof given === "string" && seen.includes(given)) return 0;
    const rule = ruleOf(set, given), next = typeof given === "string" ? [...seen, given] : seen;
    if (!rule || typeof rule !== "object") return 0;
    const each = parts(rule).map((x) => money(set, x, next));
    if (Array.isArray(rule.divide)) return each.slice(1).reduce((a, x) => a - x, each[0] ?? 0);
    if (Array.isArray(rule.times)) return each.reduce((a, x) => a + x, 0);
    if (each.length) return each.find((x) => x !== 0) ?? 0;
    return reads(set, rule).filter((f) => f?.type === "money").length;
  }
  const share = (set, rule) => [rule.divide, rule.times].some((l) => Array.isArray(l) && l.some((x) => x === 100 || byKey(set.values, x?.value)?.unit === "%"));
  /** A sum or a difference: a half in it is what somebody entered (half a day of leave), and stands. */
  const added = (set, key) => { const rule = byKey(set.figures, key)?.rule; return !!rule && (Array.isArray(rule.plus) || Array.isArray(rule.minus)); };
  /** The way of the harder truth: -1 for time there still is, and what it leaves; 1 for what has to be done in it; 0 unknown. */
  function harder(set, given, seen = []) {
    if (typeof given === "string" && seen.includes(given)) return 0;
    const rule = ruleOf(set, given), next = typeof given === "string" ? [...seen, given] : seen;
    if (!rule || typeof rule !== "object") return 0;
    if (rule.days_to !== undefined) return -1;
    if (share(set, rule)) return 0; // of that time a part may be what is lost or what is left
    const each = parts(rule).map((x) => harder(set, x, next));
    if (Array.isArray(rule.divide) || Array.isArray(rule.minus)) return each[0] || -(each.slice(1).find((x) => x !== 0) ?? 0) || 0;
    return each.find((x) => x !== 0) ?? 0;
  }
  function careful(set, given, seen = []) {
    if (typeof given === "string" && seen.includes(given)) return false;
    const rule = ruleOf(set, given), next = typeof given === "string" ? [...seen, given] : seen;
    return !!rule && typeof rule === "object" && (reads(set, rule).some((f) => f?.careful) || parts(rule).some((x) => careful(set, x, next)));
  }
  /** What is counted in whole ones, by its unit; a kind of the project is one too. Hours, litres and rates are measured. */
  const COUNTED = {
    en: "day days weekday weekdays week weeks month months year years morning mornings evening evenings night nights weekend weekends person people guest guests piece pieces",
    ar: "يوم يوما يومًا أيام أسبوع أسبوعا أسبوعًا أسابيع شهر شهرا شهرًا أشهر شهور سنة سنوات مساء أمسية أمسيات ليلة ليالي شخص شخصا شخصًا أشخاص ضيف ضيوف قطعة قطع",
    cs: "den dny dní dnů týden týdny týdnů měsíc měsíce měsíců rok roky let večer večery večerů víkend víkendy víkendů osoba osoby osob lidé lidí host hosté hostů kus kusy kusů",
    de: "tag tage tagen woche wochen monat monate monaten jahr jahre jahren abend abende abenden wochenende wochenenden person personen leute gäste stück teile",
    fr: "jour jours semaine semaines mois an ans soir soirs soirée soirées personne personnes invités pièce pièces",
    it: "giorno giorni settimana settimane mese mesi anno anni sera sere persona persone ospiti pezzo pezzi",
    nl: "dag dagen week weken maand maanden jaar avond avonden weekend weekenden persoon personen mensen gasten stuk stuks",
  }, RATE = " a an per in of out pro za na par al alla im von op لكل في من كل ";
  function counted(set, key) {
    const unit = (byKey(set.figures, key)?.unit || "").trim().toLowerCase(), words = unit.split(/\s+/);
    if (!unit) return false;
    if ((set.kinds || []).some((k) => [k.name, k.plural].some((n) => (n || "").toLowerCase() === unit))) return true;
    return words.length <= 2 && !unit.includes("/") && !words.some((w) => RATE.includes(` ${w} `)) && [words[0], words.at(-1)].some((w) => ` ${COUNTED[set.language] || ""} `.includes(` ${w} `));
  }
  const CURRENCY = /(^|[^A-Za-z])[A-Z]{3}([^A-Za-z]|$)|[$€£¥]|Kč/;
  /** Whether a figure may be said with fewer digits than it has. */
  function loose(set, key) {
    const spec = byKey(set.figures, key);
    return !!spec && counted(set, key) && divided(set, key) && !CURRENCY.test(spec.unit || "") && money(set, key) === 0 && !careful(set, key);
  }
  /** What stands beside a figure and is counted in the same thing: whoever reads it compares the two. */
  function beside(set, key, values, figures) {
    const spec = byKey(set.figures, key), unit = (x) => x?.unit || "";
    if (!spec) return [];
    return [...(set.values || []).filter((v) => unit(v) === unit(spec)).map((v) => values[v.key]), ...set.figures.filter((f) => f.key !== key && unit(f) === unit(spec)).map((f) => figures[f.key])].filter(isNumber);
  }
  /** The number as it is said: as few digits as leave it near enough, and on the same side of none and of each `others`. */
  function near(n, others = [], way = 0) {
    const size = Math.abs(n);
    if (!isNumber(n) || Number.isInteger(n)) return { n, digits: 0, about: false };
    for (let digits = 0; digits <= 6; digits++) {
      const p = 10 ** digits, close = Math.floor(size * p + 0.5) / p, exact = Math.abs(close - size) <= 1e-9 * Math.max(1, size);
      const said = exact || !way ? (n < 0 ? -close : close) : (way < 0 ? Math.floor(n * p) : Math.ceil(n * p)) / p;
      if (exact) return { n: said, digits, about: false };
      if (Math.abs(said - n) <= FAR * size && said !== 0 && others.every((o) => Math.sign(said - o) === Math.sign(n - o))) return { n: said, digits, about: !way };
    }
    return { n, digits: 20, about: false };
  }
  /** How a figure is said today, or null where it is said as it is. `values`: what is told; `figures`: what each figure is. */
  function said(set, key, values, figures) {
    const n = figures[key];
    if (!isNumber(n) || !loose(set, key) || (Number.isInteger(n * 2) && added(set, key))) return null;
    const now = near(n, beside(set, key, values, figures), harder(set, key));
    return now.n === n ? null : now;
  }
  /** Puts a number in the place of `{name}`, with the word for "about" where it is one and the sentence has none yet. */
  function put(text, name, number, about, language) {
    const words = ABOUT[language] || [], hole = `{${name}}`;
    let out = "", rest = text;
    for (let at = rest.indexOf(hole); at >= 0; at = rest.indexOf(hole)) {
      const before = rest.slice(0, at), sofar = (out + before).toLowerCase().trimEnd(), there = words.some((w) => sofar === w || sofar.endsWith(` ${w}`) || sofar.endsWith(`(${w}`));
      const first = /(^|[.!?؟:]\s+)$/.test(out + before), word = !words.length ? "≈" : `${first ? words[0][0].toUpperCase() + words[0].slice(1) : words[0]} `;
      out += before + (about && !there && !/≈\s*$/.test(sofar) ? word : "") + number;
      rest = rest.slice(at + hole.length);
    }
    return out + rest;
  }
  g.athenaSpoken = { loose, harder, beside, near, said, put };
})(globalThis);
