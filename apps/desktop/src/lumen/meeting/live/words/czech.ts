// Czech and Slovak names, said by an English voice. Those languages are written the way they sound: every letter
// has its sound, and the stress is on the first syllable.

import { MAIN } from "./sounds";

/** Letters and the sounds closest to them; the longer ones first. */
const LETTERS: readonly (readonly [letters: string, sounds: string])[] = (
  "ěj jA|ej A|éj A|aj I|áj I|oj Y|ůj ui|uj ui|dž ʤ|ch h|ou O|au W|eu ɛu|dě djɛ|tě tjɛ|ně njɛ|mě mnjɛ|di dji|ti tji|ni nji|dí dji|tí tji|ní nji|" +
  "a ɑ|á ɑ|ä ɛ|b b|c ts|č ʧ|d d|ď dj|e ɛ|é ɛ|ě jɛ|f f|g ɡ|h h|i i|í i|j j|k k|l l|ľ l|ĺ l|m m|n n|ň nj|o O|ó O|ô wO|p p|q kv|r ɹ|ř ɹʒ|ŕ ɹ|" +
  "s s|š ʃ|t t|ť tj|u u|ú u|ů u|v v|w v|x ks|y i|ý i|z z|ž ʒ"
)
  .split("|")
  .map((row) => row.split(" ") as [string, string]);

const VOWEL = /[aáäeéěiíoóôuúůyý]/;
/** At the end of a word a voiced sound loses its voice: "Jaroslav" ends in an f. */
const AT_THE_END: Readonly<Record<string, string>> = { b: "p", d: "t", v: "f", z: "s", ʒ: "ʃ", ɡ: "k", ʤ: "ʧ" };

/** Null when the word has letters these languages do not write. */
export function czech(word: string): string | null {
  const w = word.toLowerCase().normalize("NFC");
  if (!/^[a-záäčďéěíĺľňóôŕřšťúůýž'-]+$/.test(w)) return null;
  let out = "";
  let stressed = false;
  for (let i = 0; i < w.length; ) {
    const found = LETTERS.find(([letters]) => w.startsWith(letters, i));
    if (!found) {
      i++;
      continue;
    }
    const [letters] = found;
    let sounds = found[1];
    if (!stressed && VOWEL.test(letters)) {
      const at = sounds.search(/[ɑɛiOuWAIY]/);
      sounds = sounds.slice(0, at) + MAIN + sounds.slice(at);
      stressed = true;
    }
    // r and l can carry a syllable of their own: "Brno", "Vlk"
    const alone = (letters === "r" || letters === "l") && !VOWEL.test(w[i - 1] ?? "-") && !VOWEL.test(w[i + 1] ?? "-");
    if (alone && stressed) sounds = "ə" + sounds;
    else if (alone) {
      sounds = MAIN + (letters === "r" ? "ɜɹ" : "ʊl");
      stressed = true;
    }
    out += sounds;
    i += letters.length;
  }
  return (AT_THE_END[out.slice(-1)] ? out.slice(0, -1) + AT_THE_END[out.slice(-1)]! : out) || null;
}

/** Names written without any mark that an English dictionary would read in its own way. */
const PLAIN = new Set(
  (
    "radek marek karel pavel petr jan jana hana eva tereza martin milan ivan roman michal tomas lukas jakub filip ondrej matej vojtech adam daniel david lenka katka marketa zuzana " +
    "ivana dana alena jitka vera helena marta renata simona veronika barbora klara anna lucie monika petra romana pavla tomas libor zdenek jaroslav miroslav stanislav vaclav " +
    "frantisek josef jiri jirka honza pepa vlasta dusan igor oleg viktor robert richard radim dalibor"
  ).split(" "),
);
export const isCzechName = (word: string) => PLAIN.has(word.toLowerCase());
/** A letter no other language around here writes. */
export const looksCzech = (word: string) => /[čďěňřšťůýž]/.test(word);
