// The small words of a sentence, by what they do in it. Around the name of a choice they decide whether it was taken,
// only to be seen, or refused; and a word that is in none of these lists means that the sentence says something more.

const words = (...lists: readonly string[]): ReadonlySet<string> => new Set(lists.join(" ").split(/\s+/).filter(Boolean));

/** They hold a sentence together and say nothing by themselves. */
export const LIGHT = words(
  "a an the this that these those it it's he she her him his they them i i'm i'll i'd i've me my mine myself we we'll we'd we're we've us our you you'll you'd you're you've your",
  "is are was were be being am do does have has having can could will would shall should may might must to of for in on at by from into onto through via as like with about up",
  "and or but so then also too well just only even still already here there now today please maybe perhaps possibly probably definitely surely certainly",
  "think guess suppose believe say meant tell told course sure okay alright yes yeah yep um uh uhm ehm ahm er hm hmm mm oh ah eh hey hi hello sir athena actually honestly really rather quite very obviously clearly naturally simply totally completely absolutely preferably ideally always bit little lot most much more some any all both",
  "one ones thing something anything else other others another different new again instead version kind sort type who which let let's that's thanks thank go going goes come right made time first long many few get gets getting got",
  "انا انت هو هي هذا هذه ذلك تلك من الى في علي عن مع و يا نعم اريد اود ان افضل اعتقد ربما فقط ايضا الذي التي واحد واحده شكرا فضلك لو سمحت سمحتي رجاء ارجوك",
);

/** Somebody takes it: "I'll take", "go with", "my choice is". */
export const TAKES = words(
  "take taking use using choose chooses chose chosen choosing pick picked picking want keep keeping prefer need decide decides decided settle settled switch change turn run running make set put give start starting begin beginning stay stick become get choice vote wins",
  "اريد اختار اخترت ساختار اختر خذي خذ ساخذ افضل",
);

/** They want to see or hear it first. */
export const SEES = words("see seeing show hear hearing play try look listen read view watch preview sample meet back again demo", "اريني ارني اعرضي اسمع اسمعي");

/** It would do. */
export const ACCEPTS = words("good great fine perfect best better favourite enough works fits suits", "جيد مناسب افضل");
/** They like it, which is not choosing it. */
export const ADMIRES = words(
  "nice nicer beautiful lovely cool pretty interesting cute sweet funny wonderful amazing awesome gorgeous impressive charming elegant tempting love loved like liked preferred looks sounds seems feels sound feel seem",
  "جميل جميله رائع رائعه حلو حلوه يعجبني تعجبني اعجبني اعجبتني احب",
);

/** Not this one. */
export const REFUSES = words(
  "not no never without don't doesn't didn't won't wouldn't can't couldn't isn't aren't shouldn't except than hate skip avoid neither nor none nothing against unless afraid scared wrong false untrue remove delete drop",
  "ليس ليست لا بدون ما غير الا",
);

/** Only under a condition, and nobody knows whether it holds. */
export const DEPENDS = words("if when whenever unless whether until while before after between either", "اذا لو عندما بين");

export const ASKING = words("what what's how how's who who's which where where's when's why whose", "ماذا كيف لماذا هل اي");

/** What the meeting itself is about. Next to these a question is still one about her, or about this page. */
const WORLD = words(
  "claude chatgpt openai anthropic gpt codex ai robot model models engine app work works working program software computer machine laptop screen internet online offline cloud server account accounts",
  "key keys api plan plans subscription password passwords login data notes memory voice voices microphone mic sound words word name question questions answer answers setup step steps meeting choice choices card cards",
  "twin mail mails email emails message messages money bill price month monthly week year minute minutes hour hours day days download downloads file files size gigabyte gigabytes megabytes disk space company",
  "person people human someone somebody anyone anybody everyone everybody nobody mind private privacy safe secure security code source part parts settings form forms option options number light colour colours difference mean means call calls called",
  "theme background accent mode shape tone style row page window button line middle place left right end",
);

/** A word that says something of its own. */
export const isContent = (w: string): boolean =>
  ![LIGHT, TAKES, SEES, ACCEPTS, ADMIRES, REFUSES, DEPENDS, ASKING, WORLD].some((set) => set.has(w)) && !/^[\d$]+$/.test(w);

/** It says nothing at all by itself: "show me", "the one with", "I'd take". */
export const isSmall = (w: string): boolean => [LIGHT, TAKES, SEES, REFUSES].some((set) => set.has(w));
