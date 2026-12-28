// A made-up talk with every kind of question, for the tests and the bench page (bench/talk.html). A potter wants a page
// for her orders; she and her kiln are simulated. The Arabic is as much of a draft as the catalog's.

import type { Kind, Step, Turn, Value } from "../steps";

type Asked = Record<Exclude<Kind["as"], never>, Step>;

const EN: Asked = {
  one: {
    id: "first",
    says: "Orders, glaze and money. I can work with that.",
    ask: "What should the page help you with first?",
    why: "A page is about one thing. The rest steps beside it.",
    changes: "Decides what stands at the top",
    answer: {
      as: "one",
      suggest: "week",
      options: [
        { id: "week", title: "What to fire this week", sub: "So that nobody waits", words: ["this week", "the orders"], says: "Then this week comes first." },
        { id: "money", title: "Which pieces earn money", sub: "So that I make more of those", hint: "I need a list of what you sold for this one." },
        { id: "glaze", title: "Never running out of glaze", sub: "So that no pot waits for a jar" },
        { id: "mail", title: "Reading my mail", sub: "Orders come by mail, too", closed: "Your mail is not connected yet." },
      ],
    },
  },
  several: {
    id: "limits",
    ask: "What limits you? Several can hold.",
    why: "Limits give the page its shape.",
    changes: "Each one becomes a row of its own",
    answer: {
      as: "several",
      suggest: ["kiln", "hours"],
      options: [
        { id: "kiln", title: "The kiln", sub: "Only so much fits in", words: ["oven", "firing"] },
        { id: "hours", title: "My hours", sub: "A week is only so long", words: ["time"] },
        { id: "drying", title: "The drying", sub: "A pot waits a week" },
        { id: "stock", title: "The clay I have", sub: "It comes once a month" },
        { id: "shelf", title: "The shelf", sub: "Finished pieces need room" },
      ],
    },
  },
  scale: {
    id: "care",
    ask: "How much may I assume before I ask you?",
    why: "The more I assume, the sooner you see something, and the more you may have to correct.",
    changes: "Decides how often I stop and ask",
    answer: { as: "scale", ends: ["Ask me first", "Go ahead"], stops: 5, suggest: 3 },
  },
  compare: {
    id: "shape",
    ask: "Which of the two would you open every morning?",
    changes: "Decides the shape of the page",
    answer: {
      as: "compare",
      same: "No difference to me",
      options: [
        { id: "long", title: "One long page", sub: "Everything under each other, the week at the top", words: ["long"] },
        { id: "three", title: "Three short ones", sub: "The week, the money and the jars, one touch apart", words: ["short", "three"] },
      ],
    },
  },
  day: { id: "fair", ask: "When is the next fair?", why: "I count back from it.", changes: "The week before it is kept free", answer: { as: "day", from: "2026-12-28" } },
  amount: { id: "places", ask: "How many places does the kiln have?", why: "I stop counting pots into a firing that is full.", changes: "Fills each firing to that number", answer: { as: "amount", unit: "places", from: 1, to: 500, suggest: 40 } },
  yes: { id: "drafts", ask: "May I draft answers to people who wait for a pot?", why: "I write them, and nothing goes out without you.", changes: "Adds a list of drafts to the page", answer: { as: "yes", reason: "no" } },
  words: { id: "else", ask: "What else should I know before I begin?", answer: { as: "words", invite: "Anything that would surprise me" } },
};

const AR: Asked = {
  one: {
    id: "first",
    says: "الطلبات والطلاء والمال. يمكنني العمل بهذا.",
    ask: "بماذا تساعدك الصفحة أولًا؟",
    why: "الصفحة تدور حول شيء واحد، والباقي يقف إلى جانبه.",
    changes: "يحدّد ما يقف في الأعلى",
    answer: {
      as: "one",
      suggest: "week",
      options: [
        { id: "week", title: "ماذا أحرق هذا الأسبوع", sub: "حتى لا ينتظر أحد", says: "إذن هذا الأسبوع أولًا." },
        { id: "money", title: "أي القطع تربح", sub: "حتى أصنع منها أكثر", hint: "أحتاج لهذا إلى قائمة بما بعته." },
        { id: "glaze", title: "ألّا ينفد الطلاء", sub: "حتى لا تنتظر قطعة علبة" },
        { id: "mail", title: "قراءة بريدي", sub: "تصل الطلبات بالبريد أيضًا", closed: "بريدك غير متصل بعد." },
      ],
    },
  },
  several: {
    id: "limits",
    ask: "ما الذي يحدّك؟ يمكن اختيار أكثر من واحد.",
    why: "الحدود تعطي الصفحة شكلها.",
    changes: "يصبح كل واحد منها صفًا",
    answer: {
      as: "several",
      suggest: ["kiln", "hours"],
      options: [
        { id: "kiln", title: "الفرن", sub: "لا يتسع إلا لعدد محدود" },
        { id: "hours", title: "ساعاتي", sub: "الأسبوع ليس طويلًا" },
        { id: "drying", title: "التجفيف", sub: "تنتظر القطعة أسبوعًا" },
        { id: "stock", title: "الطين الذي لديّ", sub: "يصل مرة في الشهر" },
        { id: "shelf", title: "الرف", sub: "تحتاج القطع الجاهزة إلى مكان" },
      ],
    },
  },
  scale: { id: "care", ask: "كم يمكنني أن أفترض قبل أن أسألك؟", why: "كلما افترضت أكثر رأيت شيئًا أسرع.", changes: "يحدّد كم مرة أتوقف وأسأل", answer: { as: "scale", ends: ["اسألي أولًا", "تابعي"], stops: 5, suggest: 3 } },
  compare: {
    id: "shape",
    ask: "أي الاثنتين تفتح كل صباح؟",
    changes: "يحدّد شكل الصفحة",
    answer: {
      as: "compare",
      same: "لا فرق عندي",
      options: [
        { id: "long", title: "صفحة طويلة واحدة", sub: "كل شيء تحت بعضه، والأسبوع في الأعلى" },
        { id: "three", title: "ثلاث صفحات قصيرة", sub: "الأسبوع والمال والعلب" },
      ],
    },
  },
  day: { id: "fair", ask: "متى المعرض القادم؟", why: "أعدّ منه إلى الوراء.", changes: "يبقى الأسبوع الذي قبله فارغًا", answer: { as: "day", from: "2026-12-28" } },
  amount: { id: "places", ask: "كم مكانًا في الفرن؟", changes: "يُملأ كل حرق حتى هذا العدد", answer: { as: "amount", unit: "مكانًا", from: 1, to: 500, suggest: 40 } },
  yes: { id: "drafts", ask: "هل أكتب مسودات ردود لمن ينتظر قطعة؟", why: "أكتبها أنا، ولا يخرج شيء من دونك.", changes: "تضيف قائمة مسودات إلى الصفحة", answer: { as: "yes", reason: "no" } },
  words: { id: "else", ask: "ماذا ينبغي أن أعرف أيضًا قبل أن أبدأ؟", answer: { as: "words", invite: "أي شيء قد يفاجئني" } },
};

export const STEPS: Readonly<Record<"en" | "ar", Asked>> = { en: EN, ar: AR };
export const KINDS = ["one", "several", "scale", "compare", "day", "amount", "yes", "words"] as const;

/** An answer to each of them, for a talk that goes on in the middle. */
const GIVEN: Record<(typeof KINDS)[number], Value> = {
  one: { as: "one", id: "week" },
  several: { as: "several", ids: ["kiln", "hours"] },
  scale: { as: "scale", at: 3 },
  compare: { as: "compare", id: "long" },
  day: { as: "day", day: "2027-05-14" },
  amount: { as: "amount", amount: 40 },
  yes: { as: "yes", yes: true },
  words: { as: "words", text: "The studio is closed on Mondays" },
};

export const turnsBefore = (locale: "en" | "ar", kind: (typeof KINDS)[number]): Turn[] =>
  KINDS.slice(0, KINDS.indexOf(kind)).map((k) => ({ step: STEPS[locale][k], given: { value: GIVEN[k], by: "hand" } }));
