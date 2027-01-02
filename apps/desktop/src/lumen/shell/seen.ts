// Words from outside on the trusted frame, with nothing in them that the eye does not get. A character that is not drawn,
// or that turns the order of the letters around it, stands there as its number, so that what is read is what is there.

/** Every control and format character, the line and paragraph separators, and letters that are drawn as nothing. */
const UNSEEN = /[\p{Cc}\p{Cf}\u2028\u2029\u115f\u1160\u3164\uffa0]/gu;
/** Of those, what writing needs: a new line, a tab, the joiners and marks of Arabic and Persian (and of a picture made of
 *  several), and the Arabic number signs, which are drawn. */
const NEEDED = /[\n\t\u200c-\u200f\u061c\u0600-\u0605\u06dd\u070f\u0890\u0891\u08e2]/;

export const seen = (text: string): string =>
  text.replaceAll("\r\n", "\n").replace(UNSEEN, (c) => (NEEDED.test(c) ? c : `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`));
