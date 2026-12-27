// The sounds Kokoro was trained on, one character each, and where the stress in a word lies. Part of a port of
// misaki's English rules (Apache-2.0).

/** The strong stress and the light one. */
export const MAIN = "ˈ";
export const SIDE = "ˌ";

/** A as in day, I as in my, O as in go (Q in British), W as in now, Y as in boy; the small letters are IPA. */
export const VOWELS: ReadonlySet<string> = new Set("AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ");
export const CONSONANTS: ReadonlySet<string> = new Set("bdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ");
const DOUBLE: ReadonlySet<string> = new Set("AIOQWYʤʧ");

/** How a word sounds; null when nobody knows. */
export type Sounds = string | null;

const hasVowel = (ps: string) => [...ps].some((c) => VOWELS.has(c));

/** Puts every stress right before the vowel it belongs to. */
export function restress(ps: string): string {
  const letters = [...ps];
  return letters
    .map((c, i) => {
      if (c !== MAIN && c !== SIDE) return { c, at: i };
      let vowel = i;
      while (vowel < letters.length && !VOWELS.has(letters[vowel]!)) vowel++;
      return { c, at: vowel - 0.5 };
    })
    .sort((a, b) => a.at - b.at)
    .map(({ c }) => c)
    .join("");
}

/**
 * Says a word more or less strongly: below -1 without any stress, -1 and -.5 lighter, 0 to 1 at least a light
 * stress, 2 a strong one. Null leaves it as it is.
 */
export function stress(ps: string, how: number | null): string;
export function stress(ps: Sounds, how: number | null): Sounds;
export function stress(ps: Sounds, how: number | null): Sounds {
  if (ps === null || how === null) return ps;
  const main = ps.includes(MAIN);
  const side = ps.includes(SIDE);
  if (how < -1) return ps.replaceAll(MAIN, "").replaceAll(SIDE, "");
  if (how === -1 || ((how === 0 || how === -0.5) && main)) return ps.replaceAll(SIDE, "").replaceAll(MAIN, SIDE);
  if ((how === 0 || how === 0.5 || how === 1) && !main && !side) return hasVowel(ps) ? restress(SIDE + ps) : ps;
  if (how >= 1 && !main && side) return ps.replaceAll(SIDE, MAIN);
  if (how > 1 && !main && !side) return hasVowel(ps) ? restress(MAIN + ps) : ps;
  return ps;
}

/** How long a word takes to say: a double sound counts twice. */
export const weight = (ps: string) => [...ps].reduce((n, c) => n + (DOUBLE.has(c) ? 2 : 1), 0);

export { hasVowel };
