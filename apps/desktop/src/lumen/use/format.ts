// Words and figures for the workspace. Nothing here computes a figure: every number is the daemon's, and
// this only says it in the reader's language (Western digits in Arabic, ADR 0087), with its unit and,
// for money, its currency. A record's own words (a title, a name) are data and shown as they are.

import type { Binding, BlockValue, RecordBy, RecordItem, RecordOrigin, StoredKind } from "../../lib/contract";
import { comma, dateFormat, numberFormat } from "../locale/format";
import { t, type MessageKey } from "../locale/t";

const CURRENCY = /^[A-Z]{3}$/;

/** The reader's number format: Western digits in every locale (ADR 0089). */
const nf = (opts?: Intl.NumberFormatOptions) => numberFormat(opts);
const dtf = (opts: Intl.DateTimeFormatOptions) => dateFormat(opts);

/** A plain number, at most two decimals. */
export function num(n: number): string {
  return nf({ maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 }).format(n);
}

/** A compact number for a chart's axis (1.2K). */
export function compact(n: number): string {
  return nf({ notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export const isCurrency = (unit: string | undefined): unit is string => !!unit && CURRENCY.test(unit);

/** An estimate said to the precision it has: three significant figures, in the one way the page writes
 *  money (CZK 11,100,000), so a figure worked from a handful of asking prices never reads as known to the
 *  crown and never stands in a second style beside a table's CZK 180,000 (UI night: "CZK 11.1M" beside
 *  "CZK 180,000"). The exact one is the caller's to keep as a tooltip. */
export function rough(n: number, unit?: string): string {
  const opts: Intl.NumberFormatOptions = { maximumSignificantDigits: 3 };
  if (isCurrency(unit)) {
    try {
      return nf({ ...opts, style: "currency", currency: unit }).format(n);
    } catch {
      return t("use.unit.code", { v: nf(opts).format(n), code: unit });
    }
  }
  return nf(opts).format(n);
}

/** The signs a head writes its money in, and the currency each one names; a sign two currencies share ($)
 *  names none. */
const SIGNS: Record<string, string> = { "€": "EUR", "£": "GBP", "Kč": "CZK", "¥": "JPY", "₹": "INR", "zł": "PLN", "₩": "KRW" };
/** A head that scales its numbers: "(million CZK)", "CZK m", "'000 EUR", "in thousands". */
const SCALED = /\b(thousands?|millions?|billions?|mil\.?|mln|bn|tis\.?)\b|['’]000|\b[A-Z]{3}\s?[kKmM]\b|\b[kKmM]\s?[A-Z]{3}\b/;
const CODES = new Set(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : []);

/** The currency a column's head writes its money in, "Amount (€)" or "Cost, CZK"; none when it names none
 *  or more than one. A column of numbers under it is set as money, as every other figure on the page is. */
export function currencyOfHead(head: string): string | undefined {
  // a head that counts its money in thousands or millions writes no amount of it: its numbers stay as
  // written (UI night: "Price (million CZK)" set 9.2 as "CZK 9.20")
  if (SCALED.test(head)) return undefined;
  const named = new Set<string>();
  for (const [sign, code] of Object.entries(SIGNS)) if (head.includes(sign)) named.add(code);
  for (const word of head.match(/\b[A-Z]{3}\b/g) ?? []) if (CODES.has(word)) named.add(word);
  return named.size === 1 ? [...named][0] : undefined;
}

/** Whether a column's head names a year, an id or a code: its numbers are written as they are, never
 *  grouped or summed (UI night, z- pass: the literature review's sources, "2,019"). */
export const plainHead = (head: string): boolean => /^\s*(?:year|years|yr|rok|jahr|année|año|anno|سنة|العام|id|code|kód|no\.?|number|číslo|#)(?![\p{L}\d])/iu.test(head);

/** The unit a column's head gives its numbers: its currency, else percent when it says "%". */
export const unitOfHead = (head: string): string | undefined => currencyOfHead(head) ?? (head.includes("%") ? "percent" : undefined);

const UNIT_WORDS: Record<string, MessageKey> = {
  percent: "use.unit.percent",
  seconds: "use.unit.seconds",
  minutes: "use.unit.minutes",
  hours: "use.unit.hours",
  days: "use.unit.days",
  bytes: "use.unit.bytes",
};

/** An amount under a thousand with cents in it (a thousand and over is written whole). */
const hasCents = (n: unknown): boolean => typeof n === "number" && Math.abs(n) < 1000 && !Number.isInteger(Math.round(n * 100) / 100);

/** Whether a part's amounts are written with their currency's minor digits: when one of them has cents,
 *  every one does, so a part never sets €4 beside €7.50 (UI night, the dinners' board). Give the answer to
 *  `figure` for each amount of the part. */
export function centsIn(amounts: readonly unknown[]): boolean {
  return amounts.some(hasCents);
}

/**
 * One figure with its unit: money in its currency, a quantity in its own words, a count bare. `word` is
 * the part's own word (a stat's `unit`, "views"), said only where the records name no unit (ADR 0060).
 * `cents` is the part's (`centsIn`): given, every amount of it keeps its minor digits or none does.
 */
export function figure(n: number, unit?: string, word?: string, cents?: boolean): string {
  if (isCurrency(unit)) {
    // Alone, a whole amount (or a thousand and over) has no decimals, €700; one with cents keeps its
    // currency's, €12.50. Among a part's amounts, as the part's are.
    const whole = cents === undefined ? Math.abs(n) >= 1000 || !hasCents(n) : !cents;
    try {
      return nf({ style: "currency", currency: unit, ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) }).format(n);
    } catch {
      return t("use.unit.code", { v: num(n), code: unit });
    }
  }
  if (unit && unit !== "count" && UNIT_WORDS[unit]) return t(UNIT_WORDS[unit]!, { n, v: num(n) });
  if (unit && unit !== "count") return t("use.unit.word", { v: num(n), word: unit });
  if (word) return t("use.unit.word", { v: num(n), word });
  return num(n);
}

/** An amount and a currency code after it ("170,000 CZK", "12.5 EUR"): the code is a word of its own. */
const CODE_AFTER = /(?<![\p{L}\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\u00a0?\s?([A-Z]{3})(?![\p{L}\d])/gu;

/** Her words with every amount written after its currency code set as the page writes money, the code
 *  before it (UI night, critic: the flat's table read "54 m² × 170,000 CZK" beside "CZK 9,200,000"). An
 *  amount already written so, or with its sign, stands as it is; a code that names no currency is a word. */
export function moneyInText(text: string): string {
  return text
    .replace(CODE_AFTER, (whole, int: string, frac: string | undefined, code: string) => {
      if (!CODES.has(code)) return whole;
      const n = Number(int.replace(/,/g, "") + (frac ? `.${frac}` : ""));
      return Number.isFinite(n) ? figure(n, code) : whole;
    })
    .replace(PER_M2, "$1/m²");
}

/** An amount "per m²" in words: the page writes it "/m²", as its dashboard does (UI night, critic b4: the
 *  flat's "CZK 165,000 per m²" beside "CZK 205,767/m²"). */
const PER_M2 = /(\d)\s+per\s+(?:m²|m2|sq\.?\s?m|square met(?:re|er))(?![\p{L}\d])/gu;

/** The figure a stat part shows, or null when its value has none (a sum or a reading of nothing). */
export function statFigure(value: BlockValue | undefined, word?: string): string | null {
  if (!value) return null;
  if (typeof value.value === "number") return figure(value.value, value.unit, word);
  if (typeof value.count === "number") return figure(value.count, undefined, word);
  return null;
}

/** What a figure does not hold, in words (ADR NEXT-r): the totals or the readings in other units, never
 *  converted, and the records a sum found no figure in. */
export function leftOut(value: BlockValue | undefined): string[] {
  const apart = value?.apart ?? [];
  const sums = apart.filter((a) => typeof a.value === "number");
  const out = sums.length ? [t("use.apart.sum", { amounts: sums.map((a) => figure(a.value!, a.unit)).join(" · ") })] : [];
  for (const a of apart) {
    if (typeof a.value !== "number") out.push(a.unit ? t("use.apart.readings", { n: a.count, unit: a.unit }) : t("use.apart.noUnit", { n: a.count }));
  }
  if (value?.without) out.push(t("use.without", { n: value.without }));
  return out;
}

/** A day in the reader's locale: "21 Dec". */
export function day(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return dtf({ day: "numeric", month: "short" }).format(d);
}

/** A day and a time: "21 Dec, 14:02". */
export function when(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return dtf({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

const KIND_WORDS: Record<StoredKind, MessageKey> = {
  creator: "use.kinds.creator",
  track: "use.kinds.track",
  thread: "use.kinds.thread",
  agreement: "use.kinds.agreement",
  file: "use.kinds.file",
  render: "use.kinds.render",
  release: "use.kinds.release",
  stat: "use.kinds.stat",
  request: "use.kinds.request",
  commitment: "use.kinds.commitment",
  finding: "figures.kinds.finding",
  event: "use.kinds.event",
  rsvp: "use.kinds.rsvp",
  note: "use.kinds.note",
  item: "use.kinds.item",
  own: "use.kinds.own",
};

/** A record kind as a noun for `n` of it: "track", "tracks". */
/**
 * A count that reads as a plain plural in every locale, for a noun that stands without its number
 * ("tracks"): English's "other" and Arabic's "few" (2 would pick Arabic's dual, 11 its singular).
 */
const PLURAL = 3;
export const kindWord = (kind: StoredKind, n = PLURAL) => t(KIND_WORDS[kind], { n });

/** A record kind counted: "1 track", "3 tracks". */
export const kindCount = (kind: StoredKind, n: number) => t("use.count", { n, what: kindWord(kind, n) });

const NAME_FIELDS = ["title", "name", "subject", "what", "label", "summary"];

/** A record as a line of words: its title or name, else what the kind says about it, else its key. */
export function recordName(r: RecordItem): string {
  for (const k of NAME_FIELDS) {
    const v = r.body[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  const b = r.body;
  if (r.kind === "stat" && typeof b.metric === "string") return t("use.record.stat", { metric: b.metric, when: day(str(b.measured_at) ?? r.created) });
  if (r.kind === "agreement" && typeof b.creator_key === "string") return t("use.record.agreement", { who: handle(b.creator_key) });
  if (r.kind === "file" && typeof b.track_key === "string") return t("use.record.file", { track: handle(b.track_key) });
  if (r.kind === "render" && typeof b.track_key === "string") return t("use.record.render", { track: handle(b.track_key) });
  if (r.kind === "rsvp" && typeof b.event_key === "string") return t("use.record.rsvp", { event: handle(b.event_key) });
  return handle(r.key);
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** An address as its handle ("@lumen-tide") or its host and path; anything else as it is. */
export function handle(key: string): string {
  try {
    const u = new URL(key);
    const at = u.pathname.split("/").find((p) => p.startsWith("@"));
    if (at) return at;
    const v = u.searchParams.get("v");
    const rest = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./, "")}${rest}${v ? `?v=${v}` : ""}`;
  } catch {
    return key;
  }
}

const FIELD_WORDS: Record<string, MessageKey> = {
  title: "use.field.title",
  name: "use.field.name",
  genre: "use.field.genre",
  verdict: "use.field.verdict",
  creator_key: "use.field.creator",
  found_at: "use.field.found",
  note: "use.field.note",
  url: "use.field.url",
  channel_url: "use.field.channel",
  followed: "use.field.followed",
  state: "use.field.state",
  plan: "use.field.plan",
  terms: "use.field.terms",
  fee: "use.field.fee",
  metric: "use.field.metric",
  value: "use.field.value",
  unit: "use.field.unit",
  measured_at: "use.field.measured",
  last_at: "use.field.last",
  subject: "use.field.subject",
  snippet: "use.field.snippet",
  channel: "use.field.where",
  track_key: "use.field.track",
  thread_key: "use.field.thread",
  file_id: "use.field.file",
  credits: "use.field.credits",
  asked_by: "use.field.askedBy",
  what: "use.field.what",
  received_at: "use.field.received",
  status: "use.field.status",
  due: "use.field.due",
  promised_by: "use.field.promisedBy",
  promised_to: "use.field.promisedTo",
  made_at: "use.field.made",
  source: "use.field.source",
  overdue: "use.field.overdue",
  days_overdue: "use.field.daysOverdue",
  claim: "figures.field.claim",
  holds: "figures.field.holds",
  quote: "figures.field.quote",
  where: "figures.field.where",
  at: "figures.field.at",
  after: "figures.field.after",
  caption: "figures.field.caption",
  lat: "figures.field.lat",
  lon: "figures.field.lon",
  starts_at: "use.field.starts",
  ends_at: "use.field.ends",
  place: "use.field.place",
  event_key: "use.field.event",
  answer: "use.field.answer",
  text: "use.field.text",
  tags: "use.field.tags",
  files: "use.field.files",
  list: "figures.field.list",
  order: "figures.field.order",
  when: "figures.field.when",
  done: "figures.field.done",
  cells: "figures.field.cells",
};

/**
 * The fields of a record worth saying on one line: a `unit` that is a currency is left out when the line
 * also says `value`, which `fieldValue` already shows in that currency ("€700", never "€700 · EUR").
 */
export function saidFields(r: RecordItem, fields: readonly string[]): string[] {
  const money = fields.includes("value") && typeof r.body.value === "number" && isCurrency(str(r.body.unit));
  return money ? fields.filter((f) => f !== "unit") : [...fields];
}

/** A body field's name in words; a field the catalog does not name is shown as it is (data). */
export const fieldWord = (field: string): string => (FIELD_WORDS[field] ? t(FIELD_WORDS[field]!) : field);

/** One field of a body in words: money in its currency, a reading in its unit, times as days. */
export function fieldValue(r: RecordItem, field: string): string {
  const v = r.body[field];
  if (v === undefined || v === null || v === "") return t("use.blank");
  if (typeof v === "boolean") return v ? t("use.yes") : t("use.no");
  if (typeof v === "number") return field === "value" ? figure(v, str(r.body.unit)) : num(v);
  if (typeof v === "object" && !Array.isArray(v)) {
    const m = v as { amount?: unknown; currency?: unknown };
    if (typeof m.amount === "number" && typeof m.currency === "string") return figure(m.amount, m.currency);
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(comma());
  const s = String(v);
  if ((field.endsWith("_at") || field === "due") && !Number.isNaN(new Date(s).getTime())) return s.length > 10 ? when(s) : day(s);
  if (field.endsWith("_key") || field.endsWith("_url") || field === "url") return handle(s);
  return s;
}

const BY_WORDS: Record<RecordBy, MessageKey> = {
  person: "use.by.person",
  athena: "use.by.athena",
  routine: "use.by.routine",
  daemon: "use.by.daemon",
  member: "use.by.member",
};
export const byWords = (by: RecordBy) => t(BY_WORDS[by]);

const ORIGIN_WORDS: Record<RecordOrigin["kind"], MessageKey> = {
  connector: "use.origin.connector",
  app: "use.origin.app",
  site: "use.origin.site",
  file: "use.origin.file",
  person: "use.origin.person",
  model: "use.origin.model",
  member: "use.origin.member",
};

/** Where a revision came from, in words: "the site youtube.example", "you". */
export function originWords(origin: RecordOrigin | undefined): string {
  if (!origin) return t("use.origin.unknown");
  if (origin.kind === "model" && origin.ref === "assumed") return t("once.assumed.origin"); // a need's
  return t(ORIGIN_WORDS[origin.kind], { ref: origin.ref ? handle(origin.ref) : "" }).trim();
}

/** A filter's condition in words: "verdict: none yet", "followed: yes", "metric: views". */
function condition(field: string, want: string | boolean | null): string {
  const value = want === null ? t("use.cond.absent") : typeof want === "boolean" ? (want ? t("use.yes") : t("use.no")) : want;
  return t("use.cond", { field: fieldWord(field), value });
}

const AGG_WORDS: Record<NonNullable<Binding["agg"]>, MessageKey> = {
  count: "use.agg.count",
  sum: "use.agg.sum",
  last: "use.agg.last",
  series: "use.agg.series",
};

/** What a binding reads, in words: "tracks · verdict: none yet", "stats · metric: views · last value". */
export function bindingWords(b: Binding | undefined): string | undefined {
  if (!b) return undefined;
  const parts = [kindWord(b.kind)];
  for (const [f, v] of Object.entries(b.filter ?? {})) parts.push(condition(f, v));
  if (b.agg && b.agg !== "count") parts.push(t(AGG_WORDS[b.agg], { field: b.field ? fieldWord(b.field) : "" }));
  else if (!b.agg && b.field) parts.push(fieldWord(b.field));
  return parts.join(" · ");
}

/** A part's own word for its figure (a stat's or trend's `unit`), when it names one. */
export function wordOf(config: { [key: string]: unknown } | undefined): string | undefined {
  const v = config?.unit;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
