// A number in somebody's own words: "about 40", "two and a half", "2,500 euros", "a hundred and twenty". One number is
// an answer; two are a range or a story, and whoever asked has to read that.

const list = (s: string) => s.split(" ");
const ONES = list("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen");
const TENS = list("twenty thirty forty fifty sixty seventy eighty ninety");
/** Arabic writes the units before the tens, joined with "and" (و). */
const ARABIC = new Map<string, number>([
  ["صفر", 0], ["واحد", 1], ["واحدة", 1], ["اثنان", 2], ["اثنين", 2], ["ثلاثة", 3], ["ثلاث", 3], ["اربعة", 4], ["اربع", 4], ["خمسة", 5], ["خمس", 5],
  ["ستة", 6], ["ست", 6], ["سبعة", 7], ["سبع", 7], ["ثمانية", 8], ["ثماني", 8], ["تسعة", 9], ["تسع", 9], ["عشرة", 10], ["عشر", 10], ["عشرون", 20], ["عشرين", 20],
  ["ثلاثون", 30], ["ثلاثين", 30], ["اربعون", 40], ["اربعين", 40], ["خمسون", 50], ["خمسين", 50], ["ستون", 60], ["ستين", 60], ["سبعون", 70], ["سبعين", 70],
  ["ثمانون", 80], ["ثمانين", 80], ["تسعون", 90], ["تسعين", 90], ["مئة", 100], ["مائة", 100], ["مئتان", 200], ["مئتين", 200], ["الف", 1000], ["الفان", 2000], ["الفين", 2000],
]);
const TIMES = new Map<string, number>([["hundred", 100], ["thousand", 1000], ["k", 1000], ["million", 1e6], ["الف", 1000], ["الاف", 1000], ["مئة", 100], ["مائة", 100], ["مليون", 1e6]]);

/** Letters of one kind and digits 0 to 9, whatever the keyboard. */
export const even = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u064b-\u0652]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/[’`]/g, "'");

/** "2,500" and "2.500" are two and a half thousand, "2,5" and "2.5" are two and a half. */
function digits(word: string): number | null {
  if (/^\d{1,3}([.,'])\d{3}(\1\d{3})*$/.test(word)) return Number(word.replace(/[.,']/g, ""));
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(word)) return Number(word.replace(/,/g, ""));
  return /^\d+([.,]\d{1,2})?$/.test(word) ? Number(word.replace(",", ".")) : null;
}

function named(word: string): number | null {
  const one = ONES.indexOf(word);
  if (one >= 0) return one;
  const ten = TENS.indexOf(word);
  if (ten >= 0) return (ten + 2) * 10;
  const [tens, ones] = word.split("-");
  if (ones && TENS.includes(tens!) && ONES.indexOf(ones) > 0 && ONES.indexOf(ones) < 10) return (TENS.indexOf(tens!) + 2) * 10 + ONES.indexOf(ones);
  return ARABIC.get(word) ?? ARABIC.get(word.replace(/^و/, "")) ?? null;
}

/** Every number that is named, in the order in which they stand there. */
export function numbersIn(text: string): number[] {
  const words = even(text)
    .replace(/½/g, " and a half ")
    .replace(/(\d)\s*(k|m²|€|\$|£|%)/g, "$1 $2 ")
    .replace(/([€$£])\s*(\d)/g, "$1 $2")
    .replace(/(\d)([a-z]+)/g, "$1 $2")
    .split(/[^\p{L}\p{N}.,'-]+|[.,](?=\s|$)/u)
    .filter(Boolean);
  const found: number[] = [];
  let whole = 0;
  let part: number | null = null;
  const close = () => {
    if (part !== null || whole) found.push(whole + (part ?? 0));
    [whole, part] = [0, null];
  };
  words.forEach((word, i) => {
    const next = words[i + 1] ?? "";
    const figure = digits(word);
    if (figure !== null) {
      close();
      part = figure;
      return;
    }
    const times = TIMES.get(word);
    if (times && (part !== null || word === "hundred" || word === "thousand" || word === "million") && (part !== null || words[i - 1] === "a")) {
      const n = (part ?? 1) * times;
      if (times === 100) part = n;
      else [whole, part] = [whole + n, null];
      return;
    }
    // "two and a half", "a hundred and twenty"
    if (word === "and" && (part !== null || whole) && (next === "a" || named(next) !== null)) {
      if (next !== "a" && !(part !== null ? part >= 100 : whole)) close();
      return;
    }
    if (word === "a" && (next === "half" || TIMES.has(next))) return;
    if (word === "half" || word === "ونصف" || word === "نصف") {
      if (words[i - 1] === "a" && words[i - 2] === "and" && part !== null) part += 0.5;
      else if (word === "ونصف" && part !== null) part += 0.5;
      else {
        close();
        part = 0.5;
      }
      return;
    }
    const n = named(word);
    // "the middle one", "this one": nobody counts there
    if (n === null || (word === "one" && /^(?:the|this|that|which|other|a|good|no|any|every)$/.test(words[i - 1] ?? ""))) return close();
    if (part === null) part = n;
    else if ((part >= 20 && part % 100 === 0 && n < 100) || (part % 100 >= 20 && part % 10 === 0 && n < 10) || word.startsWith("و")) part += n;
    else {
      close();
      part = n;
    }
  });
  close();
  return found;
}
