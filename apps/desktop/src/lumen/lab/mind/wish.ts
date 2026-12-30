// Where to on the map, in the person's own words, found with lists of words and without a model: at once and for nothing.
// English and Arabic, typed or heard. Only a whole sentence that is such a wish is one. A thought about the design ("show the
// money, I think it is too tight") goes to Athena whole, and so does whatever is in doubt. Nothing here changes the design,
// except `undo`, and what is said to something new while all it touches is in sight. Pure.

import type { Lab } from "../../../lib/contract";
import type { Lane } from "../above/design";
import { phrases, type Phrases } from "../../meeting/understand/phrases";
import { plain, sentence } from "../../meeting/understand/sentence";
import type { Depth } from "./folds";
import type { Near } from "./lead";
import { askTwig, treeOf } from "./tree";

export type Wish =
  | { as: "zoom"; by: 1 | -1 }
  | { as: "whole" }
  | { as: "back" }
  | { as: "depth"; depth: Depth }
  | { as: "show"; ids: readonly string[]; near: Near }
  /** All that hangs on one, itself first. */
  | { as: "rest"; id: string; ids: readonly string[] }
  /** Several fit equally well: all of them are shown, and she asks which. `read`: it is to be read. */
  | { as: "which"; ids: readonly string[]; near: Near; read: boolean }
  /** `id` null: "read it", whatever was shown last. */
  | { as: "read"; id: string | null }
  | { as: "close" }
  | { as: "waits"; ids: readonly string[]; near: Near }
  /** One after the other: what only they can decide, or her drafts where nothing is open. */
  | { as: "decide"; which: "open" | "drafts" | "clash" }
  /** On all of it from above, or on the map again. */
  | { as: "view"; view: "canvas" | "above" }
  /** Into a place, so that it stands in the middle; null: one step out of it. */
  | { as: "into"; id: string | null }
  | { as: "move"; x: number; y: number }
  /** The next of what is gone through, or the one before it. */
  | { as: "next"; by: 1 | -1 }
  /** Through what something new touches: the first of a kind, all with her reasons aloud, the one that is read left out or put
   *  back, and all of it taken or left. */
  | { as: "touches"; kind?: Lane }
  | { as: "tour" }
  | { as: "out"; out: boolean }
  | { as: "take"; take: boolean }
  | { as: "undo" };

type Design = Pick<Lab, "areas" | "points" | "ideas" | "clashes" | "links" | "name" | "sentence">;
export interface Around {
  /** Her question on show, by its id. */
  ask?: string | null;
  /** What the answer to the question before it touched, where that was the last step. */
  answered?: readonly string[];
  /** She has just asked which of these: a name alone answers it, and so does "the second". */
  which?: { ids: readonly string[]; read: boolean } | null;
  /** All of the design is seen from above. */
  above?: boolean;
  /** Something new is on the table, and all it touches was found. */
  impact?: boolean;
  /** Something is gone through one after the other. */
  goes?: boolean;
}

// ---------- what needs no name ----------

const IN = phrases(`
  in, closer, nearer, bigger, larger, make it larger, a bit bigger, zoom in, zoom closer, zoom, further in, farther in, go in, come in, go closer, go nearer, move in, move closer, come closer, get closer, zoom in on it, magnify, enlarge the map, make the map bigger, the map bigger, make the letters bigger, bigger letters,
  قربي, قرب, اقرب, اكبر, اقتربي, اقترب, تقريب, اجعليها اكبر, كبري, كبر, تكبير, كبري الخريطة, قربي الخريطة, الى الداخل, قربيها, كبريها
`);
const OUT = phrases(`
  out, zoom out, smaller, step back, take a step back, one step back, further out, farther out, further away, farther away, further, farther, go out, go further out, move further out, move further away, go further away, move away, further back, farther back, zoom back out, pull back, pull out, shrink the map, make the map smaller, the map smaller,
  ابعد, اصغر, خطوة الى الوراء, خطوة الى الخلف, ارجعي خطوة, ابعدي, بعدي, ابتعدي, ابتعد, تبعيد, صغري, صغر, تصغير, صغري الخريطة, ابعدي الخريطة, الى الخارج, ابعديها, صغريها
`);
const ABOVE = phrases(`
  from above, view from above, the view from above, show from above, show it from above, show me from above, show me it from above, show this from above, show that from above, show me this from above, show me that from above, show everything from above, show me everything from above, show all of it from above, show me all of it from above, show the design from above, show me the design from above, show the map from above, show me the map from above, see it from above, see all of it from above, see everything from above, look from above, look at it from above, look at all of it from above, go above, open the view from above, bird's eye view, the bird's eye view, a bird's eye view, show me a bird's eye view, the round tree, show the round tree, show me the round tree, the tree, show the tree, show me the tree,
  من الاعلى, من فوق, المشهد من الاعلى, العرض من الاعلى, اريني من الاعلى, اعرضي من الاعلى, اريني كل شيء من الاعلى, اعرضي كل شيء من الاعلى, اريني التصميم من الاعلى, اعرضي التصميم من الاعلى, اريني الخريطة من الاعلى, اعرضي الخريطة من الاعلى, انظري من الاعلى, اريد ان ارى من الاعلى, الشجرة, اريني الشجرة, اعرضي الشجرة
`);
/** Said while one looks from above, these are the map one came from. */
const MAP = phrases(`
  canvas, the canvas, back to the canvas, go back to the canvas, show the canvas, show me the canvas, open the canvas, the map, show the map, show me the map, open the map, back to the map, go back to the map, go to the map, back on the map, to the map, take me back to the map, close this view, close the view, close the view from above, go back down, back down, down to the map,
  اللوحة, عودي الى اللوحة, ارجعي الى اللوحة, اعرضي اللوحة, اريني اللوحة, الخريطة, عودي الى الخريطة, ارجعي الى الخريطة, اعرضي الخريطة, اريني الخريطة, الى الخريطة
`);
const UP = phrases(`
  step out, step out of it, step out of here, step out of this, step outside, go up a level, go up one level, go one level up, one level up, up one level, a level up, up a level, leave this place, out of here, get out of here, take me out of here, out of this place,
  اخرجي, اخرج, اخرجي من هنا, اخرجي منه, اخرجي منها, مستوى الى الاعلى, اصعدي مستوى, الى خارج هذا المكان
`);
const MOVES: readonly (readonly [x: number, y: number, Phrases])[] = [
  [-1, 0, phrases("left, to the left, go left, move left, move to the left, go to the left, further left, scroll left, pan left, يسارا, الى اليسار, اذهبي يسارا, تحركي الى اليسار, اذهبي الى اليسار")],
  [1, 0, phrases("right, to the right, go right, move right, move to the right, go to the right, further right, scroll right, pan right, يمينا, الى اليمين, اذهبي يمينا, تحركي الى اليمين, اذهبي الى اليمين")],
  [0, -1, phrases("up, go up, move up, further up, scroll up, pan up, الى الاعلى, الى فوق, تحركي الى الاعلى, اذهبي الى الاعلى")],
  [0, 1, phrases("down, go down, move down, further down, scroll down, pan down, الى الاسفل, الى تحت, تحركي الى الاسفل, اذهبي الى الاسفل")],
];
const ONWARDS = phrases(`
  next, next one, the next, the next one, next please, go on, go on to the next, go on to the next one, on to the next, on to the next one, go to the next, go to the next one, show me the next one, show the next one, show me the next, continue, keep going, later, decide later, skip it, skip this one, skip that one, skip this,
  التالي, التالية, الى التالي, اريني التالي, اعرضي التالي, تابعي, استمري, اكملي, لاحقا, تخطي هذا
`);
const BEFORE = phrases(`
  previous, previous one, the previous, the previous one, go to the previous one, back to the previous one, show me the previous one, the one before, the one before it, the one before that, back to the one before, one before,
  السابق, السابقة, الى السابق, اريني السابق, عودي الى السابق, الذي قبله
`);
const TOUR = phrases(`
  take me through it, take me through this, take me through that, take me through all of it, take me through what it touches, take me through the impact, walk me through it, walk me through this, walk me through that, walk me through all of it, walk me through what it touches, walk me through the impact, go through it with me, go through it, go through this with me, go through them with me, take me through them, walk me through them, talk me through it, talk me through this, tell me what it touches, tell me what it would touch, read me what it touches, read it all to me, tell me why, explain it, explain it to me, explain this to me, guide me through it, lead me through it,
  خذيني خلالها, خذيني خلاله, مري بي عليها, اشرحيها لي, اشرحيه لي, اشرحي لي, اخبريني بما يمسه, اخبريني بما تمسه, لنمر عليها معا, قوديني خلالها
`);
/** What something new touches, by kind; without a kind, what weighs most. */
const TOUCHES: readonly (readonly [Lane | undefined, Phrases])[] = [
  [
    undefined,
    phrases(`
      what does it touch, what does this touch, what does that touch, what would it touch, what would this touch, what would that touch, what it touches, show what it touches, show me what it touches, show me what this touches, show me what that touches, show me what it would touch, show what it would touch, what does it do to the rest, what does this do to the rest, what would it do to the rest, what happens to the rest, what does it change, what would it change, what would this change, what would that change, show me what it changes, show me what it would change, the impact, impact, show the impact, show me the impact, what is the impact, what's the impact,
      ماذا يمس, ماذا تمس, ما الذي يمسه, ما الذي تمسه, اريني ما يمسه, اريني ما تمسه, اعرضي ما يمسه, ماذا سيتغير, ماذا يغير, ماذا تغير, ما الاثر, الاثر, اريني الاثر, اعرضي الاثر
    `),
  ],
  [
    "clash",
    phrases(`
      the clashes, clashes, show the clashes, show me the clashes, show me the clash, the clash, what clashes, show me what clashes, what does it clash with, what does this clash with, what would it clash with, where does it clash, what cannot stay, what can't stay, show me what cannot stay, show me what can't stay, what cannot stay as it is, what does it break, what would it break, what breaks, show me what breaks, what does not fit, what doesn't fit, show me what does not fit, show me what doesn't fit, what does not go together, what doesn't go together,
      التعارضات, اريني التعارضات, اعرضي التعارضات, ما الذي يتعارض, مع ماذا يتعارض, مع ماذا تتعارض, ما الذي لا يمكن ان يبقى, لا يمكن ان يبقى كما هو, ما الذي لا يتوافق
    `),
  ],
  [
    "changes",
    phrases(`
      what has to change, what must change, what needs to change, what would have to change, show me what has to change, show me what must change, show me what needs to change, what has to be redone, what do we have to redo, what has to be made anew, show me what has to be redone, what needs work, show me what needs work, has to change,
      ما الذي يجب ان يتغير, ماذا يجب ان يتغير, اريني ما يجب ان يتغير, اعرضي ما يجب ان يتغير, يجب ان يتغير
    `),
  ],
  [
    "again",
    phrases(`
      what do i have to look at, what do i have to look at again, what do i need to look at, what do i need to look at again, what has to be looked at, what has to be looked at again, what needs a look, what needs another look, show me what needs a look, show me what needs another look, show me what to look at again, what should i check, what do i have to check, what might still hold, look at it again,
      ما الذي يحتاج الى مراجعة, ماذا علي ان اراجع, اريني ما علي ان اراجعه, اريني ما يحتاج الى مراجعة, راجعه مرة اخرى
    `),
  ],
  [
    "helps",
    phrases(`
      what gets better, what would get better, show me what gets better, show me what would get better, what does it help, what would it help, what does it make better, what would it make better, what does it improve, what would it improve, what gets cheaper, show me what it helps, what is better with it, gets better,
      ما الذي يتحسن, ماذا يتحسن, ما الذي يصبح افضل, اريني ما يتحسن, اريني ما يصبح افضل, يصبح افضل
    `),
  ],
  [
    "new",
    phrases(`
      what is new, what's new, show me what is new, show me what's new, what would be new, show me what would be new, what does it add, what would it add, show me what it adds, show me what it would add, the new places, show me the new places, show the new places, show me the new thing, show the new thing, the new thing, new,
      ما الجديد, اريني الجديد, اعرضي الجديد, ماذا يضيف, ماذا تضيف, جديد
    `),
  ],
];
const LEFT_OUT = phrases(`
  leave this out, leave that out, leave it out, leave this one out, leave that one out, leave out this one, leave out that one, take this out of it, without this, without that, without this one, without that one, without it, not this one, not that one,
  استبعديه, استبعديها, استبعدي هذا, استبعدي هذه, بدون هذا, بدون هذه, بدونه, بدونها, ليس هذا, ليس هذه, اتركي هذا خارجا
`);
const PUT_BACK = phrases(`
  put it back, put it back in, put this back, put this back in, put that back, put that back in, put this one back, put that one back, keep this one in, keep it in, keep that one in, with this one, with that one,
  اعيديه, اعيديها, ارجعيه, ارجعيها, اعيدي هذا, اعيدي هذه, مع هذا, مع هذه
`);
const TAKE = phrases(`
  take it, take it in, take it in like this, take it like this, take it like that, take all of it, take all of it in, take it all, take it all in, take the rest, take the rest in, i take it, i'll take it, i will take it, we take it, we'll take it, bring it in, bring it into the design, put it into the design, put it in the design, take it into the design,
  خذيها, خذيه, خذيها كلها, خذيه كله, اقبلها, اقبله, ادخليها في التصميم, ادخليه في التصميم, اضيفيها الى التصميم, اضيفيه الى التصميم, خذي الباقي
`);
const LEAVE = phrases(`
  leave it, leave all of it, leave it all, drop it, drop all of it, forget it, don't take it, do not take it, we leave it, we don't take it, i don't take it, throw it out, throw it away,
  اتركيها, اتركيه, لا تاخذيها, لا تاخذيه, انسي الامر, دعيها, دعيه
`);
const WHOLE = phrases(`
  the whole map, whole map, show the whole map, show me the whole map, see the whole map, the entire map, show me the entire map, show the entire map, the full map, show me the full map, show the full map, all of the map, show me all of the map, the map, show me the map, show the map,
  back to the overview, go back to the overview, back to the map, go back to the map, back to the whole map, go back to the whole map, go to the whole map, the whole thing, show me the whole thing, show the whole thing, see the whole thing, the full design, show me the full design, show the full design, the whole design, show me the whole design, show the whole design, see the whole design, the whole picture, whole picture, show me the whole picture, show the whole picture, see the whole picture, the full picture, show me the full picture, the big picture, show me the big picture, show the big picture, see the big picture, the full view, full view, give me the full view, show me the full view, show the full view, the whole view, give me the whole view,
  the overview, overview, show me the overview, an overview, show me an overview, give me an overview, zoom all the way out, zoom right out, all the way out, zoom out all the way, zoom out completely, fit the map, fit it all, fit everything, see it all, show me it all, show it all, show me all of it, show all of it, all of it,
  المشهد كله, اريني المشهد كله, العرض الكامل, اعطيني العرض الكامل, الخريطة كلها, كل الخريطة, الخريطة كاملة, الخريطة, اعرضي الخريطة, اعرضي الخريطة كلها, اعرضي كل الخريطة, اعرضي الخريطة كاملة, اريني الخريطة, اريني الخريطة كلها, اريني كل الخريطة, اريني الخريطة كاملة, التصميم كله, اريني التصميم كله, اعرضي التصميم كله, الصورة الكاملة, الصورة كلها, اريني الصورة كلها, كل الصورة, اريني الصورة الكاملة, نظرة عامة, اعطيني نظرة عامة, عودي الى الخريطة, ارجعي الى الخريطة
`);
const BACK = phrases(`
  back, go back, go back a step, go back one step, back a step, back one step, get back, take me back, bring me back, back to where i was, go back to where i was, take me back to where i was, where i was, where was i, where i was before, back to where we were, go back to where we were, the previous view, previous view, back to the previous view, go back to the previous view, the last view, return to the last view, return to the previous view, back to the last view, back to before,
  ارجعي, ارجع, رجوع, الرجوع, عودي, عد, عودة, ارجعيني, ارجعي بي, اعيديني, ارجعي الى حيث كنت, عودي الى حيث كنت, اعيديني الى حيث كنت, ارجعيني الى حيث كنت, حيث كنت, اين كنت, عودي خطوة, عد خطوة
`);
const DEPTH: readonly (readonly [Depth, Phrases])[] = [
  [
    1,
    phrases(`
      what carries it, show what carries it, show me what carries it, only what carries it, just what carries it, the areas, only the areas, just the areas, show the areas, show me the areas, show only the areas, show me only the areas, show just the areas, show me just the areas, areas only, all areas, all the areas, show me all the areas, show all areas,
      fold everything, fold it all, fold it all up, fold it up, fold everything up, fold all of it, collapse everything, collapse all, collapse it all, close everything, hide the details, hide the small stuff, less detail, fewer details,
      ما تقوم عليه, اريني ما تقوم عليه, اعرضي ما تقوم عليه, المجالات, المجالات فقط, اريني المجالات, اعرضي المجالات, اريني المجالات فقط, اعرضي المجالات فقط, كل المجالات, اطوي كل شيء, اطوي الكل, اغلقي كل شيء
    `),
  ],
  [
    2,
    phrases(`
      main decisions, the main decisions, give me the main decisions, show main decisions, show the main decisions, show me the main decisions, see the main decisions, only the main decisions, just the main decisions, show only the main decisions, show just the main decisions, show me only the main decisions, show me just the main decisions, only main decisions, main decisions only, only the main ones, just the main ones, show me the main ones,
      the main points, show me the main points, show the main points, just the main points, the important decisions, show me the important decisions, the biggest decisions, show me the biggest decisions, the big decisions, show me the big decisions,
      القرارات الرئيسية, القرارات الرئيسية فقط, اريني القرارات الرئيسية, اعرضي القرارات الرئيسية, اظهري القرارات الرئيسية, اريني القرارات الرئيسية فقط, اعرضي القرارات الرئيسية فقط, اهم القرارات, اريني اهم القرارات, اعرضي اهم القرارات, القرارات المهمة, اريني القرارات المهمة
    `),
  ],
  [
    3,
    phrases(`
      everything, show everything, show me everything, see everything, unfold everything, unfold it all, unfold all of it, open everything, open it all, open all of it, open everything up, expand everything, expand all, expand it all, all decisions, all the decisions, all of the decisions, every decision, show all decisions, show all the decisions, show me all decisions, show me all the decisions, show me every decision, show me every single decision, every single decision, see all the decisions, all the details, show me all the details, show all the details, more detail, more details, show more detail, show me more detail,
      كل شيء, كل شي, اريني كل شيء, اعرضي كل شيء, اظهري كل شيء, افتحي كل شيء, كل القرارات, اريني كل القرارات, اعرضي كل القرارات, جميع القرارات, اريني جميع القرارات, اعرضي جميع القرارات, كل التفاصيل, اريني كل التفاصيل
    `),
  ],
];
const CLOSE = phrases(`
  close, shut that, shut this, close it, close that, close this, close it up, close it again, shut it, close the text, close the note, close the decision, close this decision, close this one, close that one, put it away, i have read it, i've read it, done reading, i'm done reading,
  اغلقي, اغلق, اغلقيه, اغلقيها, اغلقه, اغلقها, اغلقي هذا, اغلقي هذه, اغلقي النص, اغلقي القرار, سكريه, سكريها, انتهيت من القراءة
`);
const READ_IT = phrases(`
  read, read it, read that, read this, read it to me, read that to me, read this to me, read it out, read it aloud, read it out loud, read that out, read that aloud, read that out loud, read this out loud, read it again, read this one, read that one, read this one to me, read that one to me, read me that, read me this, open it, open that, open this, open this one, open that one, what does it say, what does that say, what does this say, see the text, show me the text, show the text, open the text,
  اقرئي, اقرئيه, اقرئيها, اقرئي هذا, اقرئي هذه, اقرئيه لي, اقرئيها لي, اقرئي لي هذا, افتحيه, افتحيها, افتحي هذا, افتحي هذه, ماذا يقول, ماذا تقول, اريني النص, اعرضي النص
`);
const WAITS = phrases(`
  what waits, what waits for me, what waits here, show me what waits, show me what waits for me, show what waits for me, show what waits, what's waiting, what's waiting for me, what's waiting for me here, show me what's waiting, show me what's waiting for me, show what's waiting for me, what's still waiting for me, what's still waiting, what else is waiting, what else waits, what else is waiting for me, what else waits for me, do you need anything from me, do you need something from me, is anything waiting for me, is there anything waiting for me, is there something waiting for me, is something waiting for me, anything waiting for me, does anything wait for me,
  what do you need from me, what do you still need from me, what do you want from me, show me what you need from me, what needs me, show me what needs me, what do i have to decide, what do i need to decide, what do i still have to decide, what's left to decide, what's left for me to decide, what's left for me, show me what i have to decide, show me what's left to decide, show me what i still have to decide, what's still open, show me what's still open, what's my turn,
  ماذا ينتظرني, ما الذي ينتظرني, ما ينتظرني, اريني ما ينتظرني, اريني ماذا ينتظرني, اعرضي ما ينتظرني, هل هناك ما ينتظرني, هل ينتظرني شيء, ماذا تحتاجين مني, ماذا تريدين مني, ماذا علي ان اقرر, ما الذي علي ان اقرره, ماذا بقي لي, ماذا بقي علي ان اقرر, ما الذي ما زال مفتوحا
`);
const UNDO = phrases(`
  undo, undo it, undo that, undo this, undo the last one, undo the last step, undo the last change, undo my last step, undo my last change, undo last step, undo last change, undo what i did, undo what you did, i didn't mean that take it back, i didn't mean that undo it, that was wrong undo it, that was a mistake undo it, that was wrong take it back, take it back, take that back, take this back, i take it back, i take that back, take the last step back, take back the last step, take back the last change, take the last change back, take one step back, revert, revert it, revert that, revert the last change, reverse that, reverse it,
  تراجع, تراجعي, تراجع عن ذلك, تراجعي عن ذلك, تراجعي عن هذا, تراجعي عنه, تراجعي عنها, تراجعي عن اخر خطوة, تراجعي عن الخطوة الاخيرة, تراجعي عن اخر تغيير, تراجعي عن التغيير الاخير, الغي اخر خطوة, الغي الخطوة الاخيرة, الغي اخر تغيير, الغي التغيير الاخير
`);
/** Said alone it is where to look: her question. */
const NEXT = phrases(`
  next question, the next question, your next question, what's the next question, what's your next question, on to the next question, go to the next question, next question please, your question, السؤال التالي, سؤالك التالي, الى السؤال التالي, ما السؤال التالي, ما هو السؤال التالي, سؤالك
`);
/** What came of the question answered last; where none was, the view before. */
const PREVIOUS = phrases(`
  previous question, the previous question, show me the previous question, go to the previous question, back to the previous question, go back to the previous question, the last question, show me the last question, السؤال السابق, اريني السؤال السابق, عودي الى السؤال السابق
`);
const HERS = phrases(`
  the next question, next question, your next question, السؤال التالي, سؤالك التالي,
  your question, the question, the open question, my question, this question, what you ask, what you are asking, what you asked, سؤالك, السؤال, السؤال المفتوح, ما تسالين عنه
`);

// ---------- the words around a wish ----------

const any = (list: string): string =>
  list
    .split(",")
    .map(plain)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .join("|");
/** What gets her attention or makes a wish polite. "I want to", "we could" and "maybe" are not here: "we could open the station"
 *  is a thought, so they count only before a word of looking. */
const LEAD = new RegExp(
  `^ (?:${any(`
    please, athena, hey, hi, hello, okay, alright, well, so, now, and, then, just, yes, yeah, no, oh, oops, sorry, wait, um, uh, uhm, er, hm, hmm, ah, actually, can you, could you, would you, will you, can you just, could you just, let's, quickly, i said, i meant,
    من فضلك, لو سمحت, لو سمحتي, رجاء, ارجوك, اثينا, يا اثينا, طيب, حسنا, الان, ثم, نعم, لا, عفوا, اه, هل يمكنك, هل يمكنك ان, ممكن, هل تستطيعين, هل تستطيعين ان, هيا
  `)}) `,
);
const TAIL = new RegExp(
  ` (?:${any(`
    please, thanks, thank you, athena, now, again, once more, then, for me, right now, for a moment, for a second, quickly, will you, would you, can you, could you, on the map, on the screen, in the map, um, uh, okay, sir,
    من فضلك, لو سمحت, لو سمحتي, رجاء, شكرا, الان, اثينا, يا اثينا, مرة اخرى, من جديد, على الخريطة, في الخريطة
  `)}) $`,
);
/** What is left of the words before "now" when they were only for her attention. */
const PASSED = new Set(plain("please athena hey hi hello okay alright well so now and just yes yeah oh um uh طيب حسنا نعم اثينا يا").split(" "));
/** How much is one step, however it is put. */
const SOME = new RegExp(` (?:${any("a bit, a little, a little bit, a bit more, a little more, much, some more, more, even, slightly, one step, a step, still, way, a lot, قليلا, اكثر, شوي, شوية, خطوة, كثيرا, جدا")})(?= )`, "g");
const LOOKS = new RegExp(`^ (?:${any("i want to, i'd like to, i would like to, let me, can i, could i, may i, can we, let us, i need to, you can, you may")}) (?=(?:see|look|go|read|zoom|get|take a look|close (?:it|that|this)) )`);
/** Sounds between the words of whoever thinks while they talk. */
const SOUNDS = / (?:u+m+|u+h+m*|e+r+m*|h+m+|اه|امم)(?= )/g;

const strip = (t: string, what: RegExp): string => {
  for (let now = t; ; ) {
    const next = now.replace(what, " ");
    if (next === now || !next.trim()) return now;
    now = next;
  }
};

const SHOWS = any(`
  show me, show us, show, let me see, see, bring up, pull up, display, take me to, take us to, take me back to, bring me to, bring me back to, go to, go over to, go back to, back to, jump to, fly to, zoom to, zoom in on, go closer to, swing over to, focus on, focus in on, concentrate on, look at, have a look at, take a look at, get to, find, find me, where's, where are, where do i find, where can i find, where do i see,
  اريني, ارني, ارينا, اعرضي, اعرض, اعرضي لي, اعرض لي, اظهري, اظهر, اظهري لي, خذيني الى, خذني الى, اذهبي الى, اذهب الى, انتقلي الى, انتقل الى, ارجعي الى, عودي الى, انظري الى, دعيني ارى, اريد ان ارى, اين, وين, جدي, ابحثي عن, تريني, تعرضي, تعرضي لي, تاخذيني الى, ان تريني, ان تعرضي, قربي على, كبري على, ركزي على, ركز على, لنركز على
`);
const OPENS = any("open, open up, open me, pop open, unfold, expand, افتحي, افتح, افتحي لي, تفتحي, ان تفتحي");
const READS = any("read, read me, read out, read aloud, read to me, اقرئي, اقرا, اقرئي لي, تقرئي, تقرئي لي, ان تقرئي");
const NAMING = new RegExp(`^ (?:(?<show>${SHOWS})|(?<open>${OPENS})|(?<read>${READS})) (?<name>.+) $`);
/** "Okay, now the vote": a name after a word that goes on is a wish, when it is an area or a whole name. */
const ONWARD = new RegExp(` (?:${any("now, and now, next, on to, over to, now for, now on to, now to, next up, والان, الان, ثم الى, ننتقل الى, لننتقل الى")}) (?<name>.+) $`);
/** "Go into the kitchen": it stands in the middle then. */
const INTO = new RegExp(`^ (?:${any("go into, step into, get into, move into, go inside, step inside, get inside, dive into, take me into, take us into, bring me into, enter, into, inside, ادخلي الى, ادخل الى, ادخلي في, ادخل في, ادخلي, ادخل, خذيني الى داخل, الى داخل, داخل")}) (?<name>.+) $`);
/** Everything of one: "the rest of care". */
const REST = new RegExp(`^(?:${any("the rest of, rest of, all of, everything in, everything about, everything on, everything under, more of, the whole of, all about, all that hangs on, باقي, بقيه, كل ما في, كل ما يخص, كل")}) (?<name>.+)$`);
const READ_TAIL = new RegExp(` (?:${any("to me, aloud, out loud, out, لي, بصوت عال")}) $`);

// ---------- names ----------

/** Words by which a name is not told from another. Asking and refusing words are not here: with one of them it is no name. */
const SMALL = new Set(plain("the of to my our your his her their this that these those me us it on in at for with about and by from is are it's that's called named هذا هذه ذلك تلك من الى في على عن مع هو هي").split(" "));
/** With one of these it is a sentence and no name, unless it is the whole name: "show the desk which clinic is cut off". */
const SENTENCE = new Set(plain("which who whom whose what how when where why if whether only just because should must can not don't never always first then a an each every no ماذا كيف متى لماذا اذا لو فقط يجب لا ليس").split(" "));
/** "A second shop" is something new, "the second shop" is there. */
const UNKNOWN = /^ (?:a|an|another|more|some|any|no|every|each|new) /;
type Kind = "area" | "point" | "idea";
const KINDS: Readonly<Record<string, Kind>> = Object.fromEntries(
  (
    [
      ["area", "area areas part section branch topic corner مجال المجال قسم القسم جزء الجزء فرع الفرع"],
      ["point", "decision decisions point points one قرار القرار قرارات القرارات نقطه النقطه"],
      ["idea", "idea ideas فكره الفكره افكار الافكار"],
    ] as const
  ).flatMap(([kind, words]) => plain(words).split(" ").map((w) => [w, kind] as const)),
);

/** One spelling for what belongs together: "doctors" and "doctor", "المال" and "للمال". */
function stem(w: string): string {
  if (/[\u0600-\u06ff]/.test(w)) return w.replace(/^(?:وال|بال|كال|فال|لل|ال)(?=..)/, "");
  const own = w.replace(/'s$/, "");
  if (own.length > 4 && own.endsWith("ies")) return `${own.slice(0, -3)}y`;
  return own.length > 3 && /[^s]s$/.test(own) ? own.slice(0, -1) : own;
}
const keyOf = (words: string): string[] => plain(words).split(" ").filter((w) => w && !SMALL.has(w)).map(stem);

interface Named {
  id: string;
  kind: Kind;
  key: readonly string[];
}
const known = new WeakMap<Design["points"], { of: Design; all: readonly Named[] }>();
function namesIn(lab: Design): readonly Named[] {
  const had = known.get(lab.points);
  if (had && had.of.areas === lab.areas && had.of.ideas === lab.ideas) return had.all;
  const all: Named[] = [
    ...lab.areas.filter((a) => a.state !== "out").map((a) => ({ id: a.id, kind: "area" as const, key: keyOf(a.name) })),
    ...lab.points.filter((p) => p.state !== "out").map((p) => ({ id: p.id, kind: "point" as const, key: keyOf(p.name) })),
    ...lab.ideas.filter((i) => i.state === "open").map((i) => ({ id: i.id, kind: "idea" as const, key: keyOf(i.name) })),
  ];
  known.set(lab.points, { of: lab, all });
  return all;
}

const ORDER: readonly Kind[] = ["area", "point", "idea"];
/** What these words name: a whole name before a part of one, an area before a decision. All that fit equally. */
function find(among: readonly Named[], words: string): string[] {
  const key = keyOf(words);
  // "this one", "the two": a number alone tells nothing apart
  if (key.every((w) => /^(?:one|two|three)$/.test(w))) return [];
  const whole = among.filter((n) => n.key.join(" ") === key.join(" "));
  const fit = whole.length ? whole : UNKNOWN.test(` ${words} `) || words.split(" ").some((w) => SENTENCE.has(w)) ? [] : among.filter((n) => key.every((w) => n.key.includes(w)));
  for (const kind of ORDER) {
    const ids = fit.filter((n) => n.kind === kind).map((n) => n.id);
    if (ids.length) return ids;
  }
  return [];
}

/** "The area money", "the decision about the oven", "the money part": the kind narrows what is looked for. */
function named(lab: Design, words: string): string[] {
  const all = namesIn(lab);
  const straight = find(all, words);
  if (straight.length) return straight;
  const list = words.split(" ").filter((w) => !/^(?:the|this|that|my|our|your)$/.test(w));
  for (const at of [0, list.length - 1]) {
    // "the one about instalments", and never "one shop"
    if (at === 0 && list[0] === "one" && !SMALL.has(list[1] ?? "")) continue;
    const kind = KINDS[list[at] ?? ""];
    const rest = list.filter((_, i) => i !== at).join(" ");
    if (!kind || !rest) continue;
    const found = find(all.filter((n) => n.kind === kind), rest);
    if (found.length) return found;
  }
  return [];
}

/** How near: one decision by itself, what lies in one area as that area, all else from afar. */
export function nearOf(lab: Design, ids: readonly string[]): Near {
  const areas = new Set(ids.map((id) => lab.points.find((p) => p.id === id)?.area ?? id));
  if (areas.size !== 1) return "whole";
  return ids.length === 1 && !lab.areas.some((a) => a.id === ids[0]) ? "near" : "area";
}

/** So many that wait are still told apart on the whole map; more are gone through one by one. */
const AT_A_GLANCE = 40;

/** What waits for the person: her question, what does not fit together, and what is a draft still. */
export function waitingIn(lab: Design, ask: string | null | undefined): string[] {
  const drafts = [...lab.areas, ...lab.points].filter((x) => x.state === "draft").map((x) => x.id);
  return [...new Set([...(ask ? [askTwig({ id: ask })] : []), ...lab.clashes.flatMap((c) => [c.a, c.b]), ...drafts])];
}

const both = (words: string): string[] => words.split(/ (?:and|و) | و(?=ال)/).map((w) => w.trim()).filter(Boolean);

type Verb = "show" | "open" | "read";
function to(lab: Design, ids: readonly string[], verb: Verb): Wish {
  if (ids.length > 1) return { as: "which", ids, near: nearOf(lab, ids), read: verb !== "show" };
  const id = ids[0]!;
  const reads = verb === "read" || (verb === "open" && lab.points.some((p) => p.id === id));
  return reads ? { as: "read", id } : { as: "show", ids, near: nearOf(lab, ids) };
}

const NTH = [phrases("the first, the first one, first, first one, number one, الاول, الاولى"), phrases("the second, the second one, second, second one, number two, الثاني, الثانية"), phrases("the third, the third one, third, third one, number three, الثالث, الثالثة")];
const LAST = phrases("the last, the last one, last, last one, الاخير, الاخيرة");

/** What the person wishes of the map, or null: it is said to Athena. */
export function wishOf(text: string, lab: Design, around: Around = {}): Wish | null {
  const said = sentence(text);
  if (!said.words.length) return null;
  const whole = strip(said.t.replace(SOUNDS, ""), LEAD).replace(LOOKS, " ");
  const t = strip(whole, TAIL);
  const bare = t.trim();
  // "for me" may be said to be polite, or belong to the wish
  const is = (list: Phrases, words = bare) => list.has(words) || list.has(whole.trim());

  const { which } = around;
  if (which) {
    const nth = is(LAST) ? which.ids.length - 1 : NTH.findIndex((list) => is(list));
    const one = nth >= 0 ? which.ids.slice(nth, nth + 1) : find(namesIn(lab).filter((n) => which.ids.includes(n.id)), bare);
    if (one.length === 1) return to(lab, one, which.read ? "read" : "show");
  }

  const step = t.replace(SOME, "").trim();
  if (is(ABOVE)) return { as: "view", view: "above" };
  if (around.above && is(MAP)) return { as: "view", view: "canvas" };
  if (around.impact) {
    if (is(TOUR)) return { as: "tour" };
    for (const [kind, list] of TOUCHES) if (is(list)) return { as: "touches", ...(kind ? { kind } : {}) };
    // these change something: only while the person has all of it before them
    if (around.above) {
      if (is(LEFT_OUT)) return { as: "out", out: true };
      if (is(PUT_BACK)) return { as: "out", out: false };
      if (is(TAKE)) return { as: "take", take: true };
      if (is(LEAVE)) return { as: "take", take: false };
    }
  } else if (lab.clashes.length && is(TOUCHES[1]![1])) return { as: "decide", which: "clash" };
  if (around.goes) {
    if (is(ONWARDS)) return { as: "next", by: 1 };
    if (is(BEFORE)) return { as: "next", by: -1 };
  }
  if (is(UP)) return { as: "into", id: null };
  for (const [x, y, list] of MOVES) if (is(list) || is(list, step)) return { as: "move", x, y };
  if (is(WHOLE)) return { as: "whole" };
  if (is(IN) || is(IN, step)) return { as: "zoom", by: 1 };
  if (is(OUT) || is(OUT, step)) return { as: "zoom", by: -1 };
  if (is(BACK)) return { as: "back" };
  if (is(UNDO)) return { as: "undo" };
  if (is(CLOSE)) return { as: "close" };
  if (around.ask && is(NEXT)) return { as: "show", ids: [askTwig({ id: around.ask })], near: "near" };
  if (is(PREVIOUS)) return around.answered?.length ? to(lab, around.answered, "show") : { as: "back" };
  if (is(READ_IT)) return { as: "read", id: null };
  for (const [depth, list] of DEPTH) if (is(list)) return { as: "depth", depth };
  if (is(WAITS)) {
    const ids = waitingIn(lab, around.ask);
    const open = lab.points.some((p) => p.open);
    // all at once so many are only dots on a map seen from afar
    if ((open && !around.ask) || ids.length > AT_A_GLANCE) return { as: "decide", which: open ? "open" : "drafts" };
    return { as: "waits", ids, near: ids.length === 1 ? "near" : "whole" };
  }

  // a name may end in "now" or "again" itself
  return byName(whole, lab, around) ?? (whole === t ? null : byName(t, lab, around)) ?? onward(said.t.replace(SOUNDS, ""), lab);
}

function onward(t: string, lab: Design): Wish | null {
  // only what gets her attention may stand before it
  const m = ONWARD.exec(t);
  const words = m?.groups!.name && strip(` ${m.groups!.name} `, TAIL).trim();
  if (!m || !words || strip(` ${t.slice(0, m.index).trim()} `, LEAD).trim().split(" ").some((w) => w && !PASSED.has(w))) return null;
  const ids = named(lab, words);
  const whole = ids.length === 1 && namesIn(lab).some((n) => n.id === ids[0] && (n.kind === "area" || n.key.join(" ") === keyOf(words).join(" ")));
  return whole ? to(lab, ids, "show") : null;
}

/** The lab as a tree, for what hangs on one. */
function under(lab: Design, id: string): string[] {
  const { twigs } = treeOf(lab as Lab);
  const out: string[] = [];
  const go = (at: string): void => {
    out.push(at);
    twigs.get(at)?.kids.forEach(go);
  };
  go(id);
  return out;
}

function byName(t: string, lab: Design, around: Around): Wish | null {
  const into = INTO.exec(t)?.groups?.name;
  if (into) {
    const ids = named(lab, into);
    if (ids.length) return ids.length === 1 ? { as: "into", id: ids[0]! } : to(lab, ids, "show");
  }
  const m = NAMING.exec(t)?.groups;
  if (!m) return null;
  const verb: Verb = m.show ? "show" : m.open ? "open" : "read";
  const name = verb === "read" ? strip(` ${m.name} `, READ_TAIL).trim() : m.name!;
  if (around.ask && HERS.has(name)) return { as: "show", ids: [askTwig({ id: around.ask })], near: "near" };
  const ids = named(lab, name);
  if (ids.length) return to(lab, ids, verb);
  const rest = verb === "read" ? undefined : REST.exec(name)?.groups?.name;
  const of = rest ? named(lab, rest) : [];
  if (of.length === 1) return { as: "rest", id: of[0]!, ids: under(lab, of[0]!) };
  // "where the money is"
  const where = verb === "show" ? /^where (.+) (?:is|are)$/.exec(name)?.[1] : undefined;
  const there = where ? named(lab, where) : [];
  if (there.length) return to(lab, there, verb);
  // "the money and the loss": each has to be one thing
  const parts = both(name).map((w) => named(lab, w));
  if (verb === "read" || parts.length < 2 || parts.some((p) => p.length !== 1)) return null;
  const all = [...new Set(parts.flat())];
  return { as: "show", ids: all, near: nearOf(lab, all) };
}
