// Do they ask for something, or tell how things are? "Make it dark" wants it dark. "Your voice is too deep", "I use
// Claude at work" and "nobody pushes back here" name a choice as well, and want nothing of the sort: taking them for a
// wish would give the first of them the deepest voice there is. So what is said for another step than the open one
// changes something only when it was asked for (many.ts).

import type { Sentence } from "./sentence";

const AHEAD =
  "(?:(?:and|but|so|well|oh|ah|um|yes|yeah|no|okay|also|then|now|actually|honestly|because|since|please|just|maybe|perhaps|i think|i guess|i suppose|i believe|i mean|i find|i feel|i know|you know|by the way) )*";
const OFTEN = "(?:(?:really|just|only|also|always|still|definitely|usually|mostly|never|already|all|both|do|does) )*";
/** "You should be the birds", "it has to be short": these want it so. */
const MUST = "(?:can|could|should|may|might|must|will|would|needs? to|have to|has to|better|ought to)";
const IS = "(?:is|are|was|were|isn't|aren't|wasn't|weren't|looks|sounds|seems|feels|uses|used|(?:has|had)(?! to )|argues|argued|pushes|pushed|talks|talked|speaks|spoke|writes|wrote)";

const TELLS = new RegExp(
  [
    `^ ${AHEAD}(?:you're|it's|that's|there's|she's|he's|they're|we're|you've|we've|i've) `,
    `^ ${AHEAD}(?:this|that|these|those|there) ${IS} `,
    // "you look like glass", "nobody pushes back here"
    `^ ${AHEAD}(?:you|she|he|it|we|they|nobody|no one|everybody|everyone|somebody|someone|people|most people) ${OFTEN}(?!${MUST} )\\S`,
    // "I use Claude at work"
    `^ ${AHEAD}i ${OFTEN}(?!(?:want|wanna|prefer|need|take|choose|pick|like|love|wish|say|vote|would|could|can|will|may|think|guess|suppose|believe|mean|find|feel|know) )\\S`,
    `^ ${AHEAD}i'm (?!(?:going with|going for|taking|choosing|picking|for) )`,
    // "I like the dark colours" praises what is there, "I like it dark" wants it
    `^ ${AHEAD}i ${OFTEN}(?:like|love|enjoy) (?:the|this|that|these|those|your|you|how) `,
    // "at work I use ChatGPT"
    "(?<! can| could| may| should| let) (?:i|we) (?:use|used|have|had|pay|own) ",
    // "Claude is great", "my friend uses ChatGPT"; "use what is on this computer" still asks for it
    `(?<! what| whatever| that| which| who| as it) ${IS} `,
  ].join("|"),
);

/** They say how something is, and ask for nothing. */
export const tells = (part: Sentence): boolean => TELLS.test(part.t);

/** "Your form is too cold", "you never argue": it is about her. "You help me with my taxes" is not. */
const OF_HER = new RegExp(`^ ${AHEAD}(?:you|you're|you've|your) (?!.* (?:me|my|us|our) )`);
export const tellsOfHer = (s: Sentence): boolean => TELLS.test(s.t) && OF_HER.test(s.t);

/** "I like Claude": they like it, which is no order. */
const LIKES = new RegExp(`^ ${AHEAD}i ${OFTEN}(?:like|love|enjoy|adore) `);
export const likes = (part: Sentence): boolean => LIKES.test(part.t);

/** "My boss always pushes back", "nobody argues here": it is about somebody else. "You never argue" may be how they want her, and "my way" is an answer. */
const OTHERS = new RegExp(
  `^ ${AHEAD}(?:(?:nobody|no one|everybody|everyone|somebody|someone|people|most people|he|she|they) ${OFTEN}(?!${MUST} )\\S|(?:my|our|his|her|their|the) \\S+ (?:never|always|often|usually|just|only|really|\\S+s) )`,
);
export const tellsOfOthers = (part: Sentence): boolean => OTHERS.test(part.t);
