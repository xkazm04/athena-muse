// Questions she can answer by herself, from lines that were recorded for them ("a.trust" is the answer to `trust`).
// A question that only touches one of these subjects is not one of them: "how much do you cost?" is, "how much does a
// flight to Tokyo cost?" is not, and goes to her mind. So a prepared answer needs a sentence with nothing else in it.

import type { StepId } from "../kept";
import { phrases, says } from "./phrases";
import type { Sentence } from "./sentence";
import { isContent } from "./small";
import { HERE, SUBJECTS, type About } from "./subjects";

export { ABOUT, type About } from "./subjects";

/** The reason behind the question that is open, and help with it. */
const WHY = phrases(`
  why, why's that, why is that, why this, why that, why do you ask, why are you asking, why do you want to know, why do you need that, why do you need this, why do you need to know, why do you need to know that,
  why does it matter, why does that matter, why is this important, why is that important, why should i, why would i, how come, what for, for what, what's it for, what is it for, what's this for, what is this for, what's that for,
  explain, explain it, explain that, explain this, please explain, what do you mean, what do you mean by that, what does that mean, what does this mean, what does it mean, what is that supposed to mean, meaning,
  i don't understand, i do not understand, don't understand, i don't understand this, i don't understand that, i don't understand it, i don't understand the question, i don't get it, i don't get that, i don't get this,
  what do i have to do, what do i need to do, what am i supposed to do, what am i supposed to say, what should i do, what should i say, what can i say, what do i say, what do i do, what do i do now, what do i do here, how do i answer, how do i answer that,
  what questions, which questions, what kind of questions, what do you want to ask, what do you want to ask me, what will you ask, what will you ask me,
  why sign, why do i have to sign, why do i have to sign it, why do i have to sign this, why do i need to sign, why do i need to sign this, why should i sign, why should i sign it, why should i sign this, why must i sign, why must i sign this,
  why do you need my signature, why do you want my signature, why do you need me to sign, what am i signing, what am i signing here, what exactly am i signing, what do you need from me, what do you need,
  can you do it without, can't you do it without, can you do without it, can't you do without it, can't you do without, i don't know what that is,
  what went wrong, what's wrong, what is wrong, what happened, what's the problem, what is the problem, what's the matter, why did it fail, why did that fail, why does it fail, why doesn't it work, why didn't it work, why isn't it working, why won't it work,
  i didn't understand, i didn't understand that, i'm confused, i'm lost, that's confusing, no idea what you mean, i don't know what you mean, i don't know what that means, i don't know what this means, i don't know what this is,
  for example, like what, like what for example, such as, such as what, what for example, give me an example, show me an example, an example, an example please, examples, what kind of thing, what kind of things, what sort of thing, what sort of things,
  what could that be, what do others say, what do other people say, what do people say, what do others want,
  help, help me, i need help, can you help me, what do you want to know, what do you want from me, what are you asking, what are you asking me, what exactly do you want to know, tell me more, more information,
  لماذا, ليش, ليه, ما السبب, اشرحي, اشرح, ماذا تقصدين, ماذا تعنين, ماذا يعني هذا, لا افهم, لم افهم, ما فهمت, مش فاهم, مش فاهمه, ساعديني, ساعدني
`);

/** "Tell me about Claude", "I wonder what it costs": no question mark was heard, and it is one. */
const WANTS_TO_KNOW =
  / (?:tell me (?:(?:more|something|anything|everything|all|a bit|a bit more|a little|a little more) )?(?:about|what|how|who|whose|why|where|which)|(?:know|learn|hear|read|find out) more (?:about|on)|information (?:about|on)|compare|i wonder|i'm wondering|i was wondering|wondering|i want to know|i'd like to know|i would like to know|need to know|(?:don't|do not) (?:know|understand|get|see) (?:what|how|who|why|where|which)|not sure (?:what|how|who|why|where)|no idea (?:what|how|who|why|where)|(?:never|don't|do not|haven't) (?:\\S+ )?(?:heard of|know|used|tried) (?:claude|chatgpt|anthropic|openai)|explain|do you know|اخبريني عن|اريد ان اعرف) /;

export const wantsToKnow = (s: Sentence): boolean => s.asks || WANTS_TO_KNOW.test(s.t) || says(s, WHY);

const IS_WHY = /^ (?:(?:so|and|but|well|okay|oh) )*(?:why|how come|لماذا|ليش|ليه) /;
/** "Why do you need the microphone?" is about this question, and not about the microphone. */
const LESS_THAN_WHY: ReadonlySet<About> = new Set<About>(["listen", "key", "claude", "chatgpt", "twin", "which", "change", "long", "what"]);

/** "Can I switch later?" is about switching, and "I'd like to know more about Claude" about Claude. */
const BESIDE_IT = new Set("later afterwards anytime today tomorrow exactly somehow know learn wonder wondering explain information info heard used tried compare".split(" "));
const ARABIC = /[\u0621-\u064a]/;

/** What a question is about, at the step that is open; null when it is about something else. `known`: words that name
 *  a choice, and say nothing more. */
export function aboutOf(s: Sentence, step: StepId | null, known: (word: number) => boolean = () => false): About | null {
  if (says(s, WHY) || / what do you mean (?:by|with) /.test(s.t)) return "why";
  const rest = s.words.filter((w, i) => !known(i) && isContent(w) && !BESIDE_IT.has(w));
  // of the small words of Arabic only the most common are known here
  const room = ARABIC.test(s.t) ? 4 : 2;
  // "why birds?", "why do you need a mind?": the reason of the question that is open
  const why = IS_WHY.test(s.t) && !rest.length;
  for (const { about: id, clear, loose } of [...((step && HERE[step]) ?? []), ...SUBJECTS]) {
    /** How many words are about something else, or null when nothing in it is about this. */
    const strange = (of: RegExp | null): number | null => {
      const its = of && s.t.match(of);
      if (!its) return null;
      const own = new Set(its.join(" ").split(" "));
      return rest.filter((w) => !own.has(w)).length;
    };
    const sure = strange(clear);
    if ((sure !== null && sure < room) || strange(loose) === 0) return why && LESS_THAN_WHY.has(id) ? "why" : id;
  }
  return why ? "why" : null;
}
