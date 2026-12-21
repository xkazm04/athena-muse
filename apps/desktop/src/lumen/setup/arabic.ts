// Arabic beside the English, as the city's signs pair the two scripts (DESIGN.md "Looks for viewers in
// the UAE"). Part of the Pearl and Dune looks, not of the locale: it stands beside the English in every
// locale, like a sign, and is never translated by the catalog. Set in Noto Kufi Arabic, never
// letter-spaced, with Western digits and no diacritics except the greeting's conventional tanween.
// A first draft for a native speaker to review before anyone outside the team sees it.

export const ARABIC = {
  /** The brand, beside "Athena" in the bar. */
  brand: "أثينا",
  /** The greeting under the arch: "welcome". */
  greeting: "أهلاً وسهلاً",
  /** Each step's title, at the end of the title row. */
  steps: {
    hello: "تعرف على أثينا",
    engine: "محرك أثينا",
    tone: "أسلوب أثينا",
    twin: "توأمك الرقمي",
    ready: "أثينا جاهزة",
  },
} as const;

export type ArabicStep = keyof typeof ARABIC.steps;
