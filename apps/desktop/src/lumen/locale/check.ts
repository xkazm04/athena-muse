// What holds an Arabic catalog file to its English one (ADR 0089). The catalog test runs it over every
// file; a key Arabic leaves out is allowed (it reads the English) and only counted.

/** Arabic's six plural categories (CLDR), every one required where English is a plural. */
export const AR_FORMS = ["zero", "one", "two", "few", "many", "other"] as const;
/** The forms that may say the count in words and leave `{n}` out ("لوحتان"). */
const COUNT_IN_WORDS = new Set(["zero", "one", "two"]);

/** Names that stay in Latin script in every locale. */
export const LATIN_NAMES = ["Athena", "Anthropic", "Claude", "OpenAI", "ChatGPT", "Codex", "Gmail", "Google", "Outlook", "Microsoft", "Slack", "WhatsApp", "Whisper"];

const INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;

/** The `{slot}` names a message fills. */
export function slotsOf(text: string): Set<string> {
  return new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!));
}

function forms(msg: unknown): [string, string][] {
  if (typeof msg === "string") return [["", msg]];
  if (msg && typeof msg === "object") return Object.entries(msg as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string");
  return [];
}

function slotsAll(msg: unknown): Set<string> {
  const out = new Set<string>();
  for (const [, text] of forms(msg)) for (const s of slotsOf(text)) out.add(s);
  return out;
}

/** Every problem with one Arabic file against its English file, as "key: what". */
export function arabicProblems(english: Record<string, unknown>, arabic: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [key, msg] of Object.entries(arabic)) {
    if (!(key in english)) {
      out.push(`${key}: English has no such key`);
      continue;
    }
    const enMsg = english[key];
    const want = slotsAll(enMsg);
    const enPlural = typeof enMsg !== "string";
    if (enPlural && typeof msg === "string") {
      out.push(`${key}: English is a plural, so Arabic needs all six forms`);
      continue;
    }
    if (typeof msg !== "string") {
      const have = msg as Record<string, unknown>;
      const lacking = AR_FORMS.filter((f) => typeof have[f] !== "string");
      for (const f of lacking) out.push(`${key}: no ${f} form`);
      for (const f of Object.keys(have)) if (!(AR_FORMS as readonly string[]).includes(f)) out.push(`${key}: ${f} is not an Arabic plural form`);
      if (lacking.length) continue;
    }
    for (const [form, text] of forms(msg)) {
      const at = form ? `${key}.${form}` : key;
      const got = slotsOf(text);
      for (const s of want) if (!got.has(s) && !(s === "n" && COUNT_IN_WORDS.has(form))) out.push(`${at}: drops {${s}}`);
      for (const s of got) if (!want.has(s)) out.push(`${at}: adds {${s}}`);
      if (INDIC.test(text)) out.push(`${at}: Arabic-Indic digits (the app writes Western digits)`);
    }
    const enText = forms(enMsg)
      .map(([, t]) => t)
      .join(" ");
    const arText = forms(msg)
      .map(([, t]) => t)
      .join(" ");
    for (const name of LATIN_NAMES) if (new RegExp(`\\b${name}\\b`).test(enText) && !arText.includes(name)) out.push(`${key}: drops the name ${name}`);
  }
  return out;
}

/** The keys English has and Arabic does not, in English's order. */
export function missingKeys(english: Record<string, unknown>, arabic: Record<string, unknown>): string[] {
  return Object.keys(english).filter((k) => !(k in arabic));
}
