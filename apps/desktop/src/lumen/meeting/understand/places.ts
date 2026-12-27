// Places and numbers: "the third one", "the last", "the one on the left", "number seven", "ten dollars". The same words
// mean other things in other company, and those are left alone: "a second" is a pause, "one moment" too, "the first
// thing" is no place, "right" is a yes and "First Athena" is somebody's name (choice.ts looks for names first).

export interface Place {
  /** Which one, counted from 0. */
  at: number;
  /** Its words: from the first to after the last. */
  from: number;
  to: number;
}

const list = (words: string): readonly string[] => words.split(" ");

const ORDINALS: readonly (readonly string[])[] = [
  list("first 1st الاول الاولي اول"),
  list("second 2nd الثاني الثانيه"),
  list("third 3rd الثالث الثالثه"),
  list("fourth 4th الرابع الرابعه"),
  list("fifth 5th الخامس الخامسه"),
  list("sixth 6th السادس السادسه"),
  list("seventh 7th السابع السابعه"),
  list("eighth 8th الثامن الثامنه"),
  list("ninth 9th التاسع التاسعه"),
  list("tenth 10th العاشر العاشره"),
  list("eleventh 11th"),
  list("twelfth 12th"),
];
const CARDINALS: readonly (readonly string[])[] = [
  list("one واحد واحده"),
  list("two اثنان اثنين"),
  list("three ثلاثه"),
  list("four اربعه"),
  list("five خمسه"),
  list("six سته"),
  list("seven سبعه"),
  list("eight ثمانيه"),
  list("nine تسعه"),
  list("ten عشره"),
  list("eleven"),
  list("twelve"),
];
const LAST = new Set(list("last final الاخير الاخيره"));
const LEFT = new Set(list("left leftmost اليسار يسار الايسر اليسري"));
const RIGHT = new Set(list("right rightmost اليمين يمين الايمن اليمني"));
const MIDDLE = new Set(list("middle centre center الوسط المنتصف الاوسط الوسطي"));
/** In front of a number that names a card. */
const NUMBERED = new Set(list("number option nr card choice answer رقم الرقم الخيار"));
const LETTER = "abcdefghijkl";

/** After these an ordinal is about something else: "the first thing", "the second time", "the last week". */
const ELSEWHERE = new Set(list("thing things time times day days week month year question step name letter word floor of athena two three few hand answer decision choice"));
/** Before these it is one too: "at first", "a second", "just one second", "you first". */
const NOT_AFTER = new Set(list("at a an one half per every each you me i ladies safety"));

const indexIn = (table: readonly (readonly string[])[], word: string | undefined): number => (word ? table.findIndex((l) => l.includes(word)) : -1);

/** "the one on the left": the same side twice over in two scripts, because an Arabic page begins on the right. */
function sideOf(words: readonly string[], i: number, count: number, rtl: boolean): Place | null {
  const word = words[i]!;
  const alone = words.length === 1;
  const said = alone || ["the", "on", "far", "most", "to", "at", "في", "علي"].includes(words[i - 1] ?? "") || words[i + 1] === "one" || word.startsWith("ال");
  if (MIDDLE.has(word)) return count % 2 && count > 1 && said ? { at: (count - 1) / 2, from: i, to: i + 1 } : null;
  if (RIGHT.has(word) && (alone || words[i - 1] === "that's" || words[i + 1] === "now") && word === "right") return null;
  if (!said) return null;
  const left = LEFT.has(word) !== rtl;
  return { at: left ? 0 : count - 1, from: i, to: i + 1 };
}

/** "second from the right", "second to last", "last but one". Null when the words after a place say nothing about it. */
function counted(words: readonly string[], i: number, at: number, count: number, rtl: boolean): Place | null {
  const after = words.slice(i + 1, i + 5).join(" ");
  const side = /^(?:one )?(?:from|on|in) the (left|right|end|back)\b/.exec(after);
  if (side) {
    const fromEnd = side[1] === "end" || side[1] === "back" || (side[1] === "right") !== rtl;
    return { at: fromEnd ? count - 1 - at : at, from: i, to: i + 1 + side[0].split(" ").length };
  }
  const last = /^(?:to |from |but )?(?:the )?last\b/.exec(after);
  return last && at > 0 ? { at: count - 1 - at, from: i, to: i + 1 + last[0].split(" ").length } : null;
}

function ordinal(words: readonly string[], i: number, count: number, rtl: boolean): Place | null {
  const word = words[i]!;
  const next = words[i + 1];
  if (NOT_AFTER.has(words[i - 1] ?? "") || (next && ELSEWHERE.has(next))) return null;
  if (LAST.has(word)) {
    const but = /^(?:one )?but (one|two)\b/.exec(words.slice(i + 1, i + 4).join(" "));
    if (but) return { at: count - (but[1] === "one" ? 2 : 3), from: i, to: i + 1 + but[0].split(" ").length };
    return { at: count - 1, from: i, to: i + 1 };
  }
  const at = indexIn(ORDINALS, word);
  if (at < 0) return null;
  const said = words.length === 1 || words[i - 1] === "the" || next === "one" || /^(?:ال|\d)/.test(word);
  return counted(words, i, at, count, rtl) ?? (said ? { at, from: i, to: i + 1 } : null);
}

/** "number three", "option b", "3", and "two" where it stands alone or is taken ("I'll take two"). */
function cardinal(words: readonly string[], i: number, takes: boolean): Place | null {
  const word = words[i]!;
  const at = /^\d{1,2}$/.test(word) ? Number(word) - 1 : indexIn(CARDINALS, word);
  const before = words[i - 1] ?? "";
  // "No. 3" is a number, and "no one" and "no, a message" are none
  if (NUMBERED.has(before) || (before === "no" && /^\d/.test(word))) {
    const letter = word.length === 1 ? LETTER.indexOf(word) : -1;
    const found = at >= 0 ? at : letter;
    return found >= 0 ? { at: found, from: i - 1, to: i + 1 } : null;
  }
  // "the eight one" is what the ears make of "the eighth one"
  const alone = words.length === 1 || (words.length === 2 && words[1] === "please") || (before === "the" && words[i + 1] === "one");
  return at >= 0 && (alone || (takes && at > 0 && i === words.length - 1)) ? { at, from: i, to: i + 1 } : null;
}

/**
 * The places a sentence names, in a row of `count`; none of them when one of them is not there ("the first and the
 * third", of two). `rtl`: the row begins on the right. `takes`: the words before a bare number say that something is taken.
 */
export function placesIn(words: readonly string[], count: number, rtl: boolean, takes: boolean): Place[] {
  const found: Place[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const side = LEFT.has(word) || RIGHT.has(word) || MIDDLE.has(word);
    const place = side ? sideOf(words, i, count, rtl) : (ordinal(words, i, count, rtl) ?? cardinal(words, i, takes));
    if (place) {
      found.push(place);
      i = Math.max(i, place.to - 1);
    }
  }
  return found.every((p) => p.at >= 0 && p.at < count) ? found : [];
}

// ---------- amounts ----------

const TEENS = list("ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen");
const TENS = list("twenty thirty forty fifty sixty seventy eighty ninety");

function small(word: string): number {
  const one = indexIn(CARDINALS.slice(0, 9), word);
  if (one >= 0) return one + 1;
  const teen = TEENS.indexOf(word);
  if (teen >= 0) return teen + 10;
  const ten = TENS.indexOf(word);
  return ten >= 0 ? (ten + 2) * 10 : -1;
}

/** "The middle one" is no amount, and "one dollar" is. */
const ONE_OF = /^(?:hundred|dollars?|euros?|bucks?|pounds?)$/;

/**
 * The one whole amount a sentence names, 1 to 999, in digits or in words ("$35", "twenty five", "a hundred and twenty").
 * Null when there is none, or more than one.
 */
export function amountIn(words: readonly string[]): number | null {
  const found: number[] = [];
  let sum = -1;
  const close = () => {
    if (sum > 0) found.push(sum);
    sum = -1;
  };
  words.forEach((word, i) => {
    const digits = /^\$?(\d{1,3})\$?$/.exec(word);
    const said = word !== "one" || words.length === 1 || sum >= 20 || ONE_OF.test(words[i + 1] ?? "");
    const n = digits ? Number(digits[1]) : said ? small(word) : -1;
    if (word === "hundred") sum = (sum > 0 ? sum : 1) * 100;
    else if (word === "and" && sum >= 100 && small(words[i + 1] ?? "") > 0) return;
    else if (n < 0) close();
    else if (digits || sum < 0) {
      close();
      sum = n;
    } else sum += n;
  });
  close();
  return found.length === 1 && found[0]! > 0 && found[0]! < 1000 ? found[0]! : null;
}
