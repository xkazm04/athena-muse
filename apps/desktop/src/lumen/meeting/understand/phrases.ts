// The small vocabulary of a conversation: yes and no, later and you choose, go back and go on. Each list is what
// people say when they mean exactly that, in English and in Arabic. A list matches a whole answer, once the polite
// words around it are gone ("could you go back, please?"), so a longer sentence is never cut down to one of these.

import { plain, type Sentence } from "./sentence";

export type Phrases = ReadonlySet<string>;

/** A list with commas between its phrases. */
export const phrases = (list: string): Phrases => new Set(list.split(",").map(plain).filter(Boolean));

/** The whole answer is one of these. */
export const says = (s: Sentence, set: Phrases): boolean => s.cores.some((c) => set.has(c));

// ---------- yes, no, and neither ----------

export const YES = phrases(`
  yes, yeah, yep, aye, sure, sure thing, of course, certainly, absolutely, definitely, okay, alright, fine, right, correct, exactly, indeed, true, agreed, deal,
  good, great, perfect, very good, good idea, sounds good, sounds great, sounds right, looks good, looks right, all good, that's right, that's correct, that's it,
  that's fine, that's good, that's great, that's okay, that's perfect, that works, that's true, works for me, it's fine, it's good, it's right, it's okay, fine with me,
  fine by me, okay with me, i'm fine with that, please do, do it, do that, do so, go for it, go ahead, by all means, gladly, with pleasure, why not, i think so,
  i guess, i guess so, i suppose, i suppose so, i do, i am, it is, you may, you can, you do, i'd love to, i'd love that, i'd like that, love to, let's do it,
  let's do that, let's go, let's start, let's begin, start, begin, i agree, i confirm, confirm, confirmed, approve, approved, i approve, accept, i accept, i accept it, accepted, sounds good to me, looks good to me, good for me, fine for me, that sounds good, that looks good, that would be good, that would be great, that would be nice, it's alright, that's alright, yes yes, yes i do, yes it is,
  yes please, yes sure, oh yes, naturally, you bet, positive, affirmative, exactly that,
  نعم, اجل, اي, ايوه, ايه, بلى, بالضبط, هو كذلك, هذا اسمي, بالتاكيد, اكيد, طبعا, بالطبع, حسنا, تمام, موافق, موافقه, صحيح, هذا صحيح, مضبوط, ممتاز, جيد, لا مانع, لم لا, تفضلي, تفضل, ان شاء الله
`);

export const NO = phrases(`
  none, none of them, none of these, none of those, neither, neither of them, neither one, not any of them, not one of them, nobody, no, nope, nah, no no, no thanks, no thank you, not really, never, never ever, don't, please don't, don't do it, don't do that, not at all, absolutely not, certainly not, definitely not,
  of course not, no way, i don't think so, i don't want to, i don't want that, i don't want it, i don't want any, i'd rather not, rather not, better not, i'm good, i'm okay,
  negative, wrong, that's wrong, it's wrong, not right, not correct, incorrect, that's not right, that's not true, that's not it, that's not correct, it isn't, it's not, it is not, that isn't it,
  that isn't right, that's not me, that isn't me, it's not me, it isn't me, not me, not like me, that's not like me, that doesn't sound like me, it doesn't sound like me, doesn't sound like me, that's not how i write,
  that's not how i talk, i don't write like that, i don't talk like that, i'd never write that, i would never write that, i'd never say that, i would never say that, i wouldn't say that, i wouldn't write that, not that, not this, cancel, cancel it, cancel that, no need, not necessary, i won't, i refuse, don't send it, don't send, don't send that, don't send anything,
  لا, كلا, لا شكرا, ليس تماما, تقريبا, ساقوله مره اخرى, ليس هذا اسمي, هذا ليس اسمي, ابدا, لا اريد, لا اريد ذلك, لا احب ذلك, ليس صحيحا, هذا غير صحيح, غير صحيح, خطا, هذا خطا, الغي, الغاء, لا داعي, لا ترسلي, لا ترسل
`);

/** To be said where something waits for a signature. It is a yes, and no more than that: it takes a hand to sign. */
export const SEND = phrases(`
  send, send it, send this, send that, send it off, send it out, send the message, send my message, send that message, send this message, yes send it, please send it, sign, sign it, sign this, sign that, i sign, i sign it, i'll sign, i'll sign it,
  i signed, signed, consider it signed, sign for me, sign it for me, sign it yourself, you sign it, you sign, i hereby sign, click it, press it, press the button, press the button for me, sign here, submit, submit it, off you go, off it goes, let it go out, ship it, go, let it go, approve it, i approve it, i approve this,
  ارسلي, ارسل, ارسليها, ارسليه, وقعي, وقع, اوقع
`);

/** She is told that she was heard, or somebody only makes a sound. Nothing follows from it. */
export const NOD = phrases(`
  uh huh, mm hmm, mhm, mm, hmm, hm, uh, um, ah, oh, aha, uh uh, i see, i understand, understood, got it, i got it, gotcha, makes sense, that makes sense, haha, ha, ha ha, hehe, eh,
  فهمت, مفهوم, هه, ههه, هههه, امم, همم
`);

// ---------- somebody else decides, or later ----------

export const DECIDE = phrases(`
  you choose, you choose them, you choose it all, you decide, you pick, you tell me, you say, your choice, your call, your pick, your decision, you choose for me, you decide for me, you pick for me, choose for me,
  decide for me, pick for me, choose one, pick one, choose one for me, pick one for me, choose something, pick something, just choose, just pick one, surprise me, up to you,
  it's up to you, that's up to you, whatever, whatever you like, whatever you want, call me whatever, call me whatever you like, call me whatever you want, call me what you like, call me what you want, call me anything, whatever you think, whatever you think is best, whatever works, whatever suits you, whichever,
  whichever you like, whichever you want, any, anything, any of them, any one, any one of them, any will do, any is fine, either, either one, either way, either is fine, both are fine,
  all are fine, doesn't matter, it doesn't matter, doesn't matter to me, it doesn't matter to me, don't care, i don't care, don't mind, i don't mind, i really don't mind,
  the best, the best one, whatever is best, whatever's best, whichever is best, whatever works best, whatever you recommend, whatever you suggest, the one you suggested, the one you'd take, no preference, i have no preference, no preferences, as you like, as you wish, as you want, as you prefer, like you want, what you like, what you want, what you think,
  what you think is best, you know best, you know better, default, the default, the default one, use the default, the defaults, use the defaults, standard, the standard one, the usual,
  recommended, the recommended one, the one you recommend, what you recommend, what you suggest, what you said, the one you suggest, your suggestion, the suggested one, take your pick,
  i trust you, i'll trust you, i'd trust you, i leave it to you, i'll leave it to you, leave it to you, i leave that to you, do what you think, do what you want, do as you like, make a choice,
  make the choice, make the decision, you do it, do it for me, you choose it, you choose everything, choose everything, decide everything, decide all of it, you choose the rest,
  choose the rest, decide the rest, choose the rest for me, all the same to me, it's all the same to me, it's all the same, same to me, dealer's choice, your turn, you know me,
  اختاري, اختر, اختاري انت, اختر انت, اختاري عني, اختر عني, اختاري لي, اختر لي, قرري, قرر, قرري انت, قرر انت, قرري عني, قرري لي, انت قرري, انت اختاري, انت اختر, القرار لك, الخيار لك, انت تختارين, انت تقررين, اختاري ما تريدين, كما تحبين,
  كما تشائين, كما تشاء, كما تريدين, كما تريد, اي شيء, اي واحد, اي واحده, لا يهم, لا يهمني, لا فرق, لا فرق عندي, كله واحد, على ذوقك, فاجئيني, فاجئني, الافتراضي, المقترح
`);

export const LATER = phrases(`
  later, maybe later, later maybe, don't send it yet, don't do it yet, later on, some other time, another time, another day, some other day, not now, not right now, not yet, not today, tomorrow, in a while, do it later, do this later, do that later, answer later, answer this later, answer that later, come back to this later, come back to it later, let's do it later,
  let's do this later, let's do that later, we can do that later, we can do it later, we'll do it later, i'll do it later, i'll do that later, decide later, i'll decide later,
  let me decide later, i'll choose later, choose later, ask me later, ask me again later, ask again later, ask me another time, ask me tomorrow, remind me later, i'll tell you later,
  tell you later, not sure, not sure yet, i'm not sure, i'm not sure yet, i am not sure, i'm really not sure, i'm unsure, unsure, don't know, i don't know, i don't know yet,
  i do not know, don't know yet, i really don't know, i honestly don't know, i don't really know, i just don't know, no idea, i have no idea, i've no idea, no clue, i have no clue, hard to say,
  hard to tell, difficult to say, it's hard to say, that's hard to say, can't decide, i can't decide, i can't say, can't say, i can't say yet, undecided, i'm undecided, i haven't decided,
  i haven't decided yet, haven't decided yet, i haven't thought about it, i haven't thought about that, i haven't thought about it yet, i need to think, i have to think,
  i need to think about it, i have to think about it, i have to think about that, i need to think about that, i'll think about it, i'll have to think about it, i want to think about it,
  let me think about it, let me sleep on it, i'll sleep on it, sleep on it, we'll see, pass, i'll pass, i pass, nothing, nothing really, nothing special, nothing in particular, nothing much, nothing at all, not much, not much really, i have nothing, i've got nothing, i have none, i don't have anything, nothing yet, nothing comes to mind, nothing right now, never mind, i give up, i'm giving up,
  forget it, forget about it, i'd rather not say, i'd rather not tell, i don't want to say, i don't want to tell you, some day, someday,
  لاحقا, فيما بعد, بعدين, في وقت لاحق, ليس الان, مو الان, مش الان, ليس بعد, ليس اليوم, غدا, بكره, لا اعرف, لا اعرف بعد, لا ادري, ما ادري, مدري, ما اعرف, مش عارف, مش عارفه, لست متاكدا,
  لست متاكد, لست متاكده, غير متاكد, غير متاكده, ليس لدي فكره, ما عندي فكره, لم اقرر بعد, اسالني لاحقا, اساليني لاحقا, سافكر, سافكر في الامر, دعيني افكر في الامر, ربما لاحقا, لا شيء, انسي
`);

export const SKIP = phrases(`
  skip, skip it, skip in, skip this, skip that, skip this one, skip that one, skip the question, skip this question, skip that question, skip this step, skip the step, skip this part, skip ahead,
  skip the introduction, skip the intro, next question, the next question,
  next step, the next step, go to the next question, go to the next step, move on, move ahead, move on to the next one, let's move on, let's get on with it, get on with it, no comment,
  continue without it, continue without, go on without it, next topic, get to the next question,
  تخطي, تخط, تخطى, تخطيه, تخطيها, تخط هذا, تخطي هذا, تخطي هذه, تجاوز, تجاوزي, تجاوزيه, تجاوزي هذا, السؤال التالي, الخطوه التاليه
`);

/** Not only this question: all that are still to come. */
export const SKIP_ALL = phrases(`
  skip all, skip everything, skip everything else, skip all of it, skip all of this, skip all of them, skip all that, skip the rest, skip the rest of it, skip the rest of this, skip the rest of them,
  skip the rest of the questions, skip the other questions, skip the remaining questions, skip the questions, skip all the questions, skip all questions, skip these questions, skip all these questions,
  skip the whole thing, skip the whole setup, skip the setup, skip the rest of the setup, skip to the end, go to the end, no more questions, no more questions please, enough questions, that's enough questions, enough with the questions,
  stop asking, stop asking me, stop asking questions, stop asking me questions, finish, finish it, finish this, finish up, let's finish, let's finish this, let's finish up, finish the setup, let's finish the setup, end the setup, end this, end it here, let's end this, let's end it here, let's end here,
  let's stop here, let me in, just let me in, let me into the app, let me in the app, take me to the app, bring me to the app, go to the app, open the app, let me use the app, just let me use the app, i just want to use the app, i want to use the app, i'd like to use the app,
  can i just use the app, can i use the app, can i use the app now, can i go to the app, can we finish, can we finish this, can we end this, can we stop here,
  تخطي الكل, تخط الكل, تخطي الباقي, تخط الباقي, تخطي كل شيء, تخطي كل الاسئله, تخطي باقي الاسئله, تخطي بقيه الاسئله, تخطي الاسئله, لا مزيد من الاسئله, كفى اسئله, كفايه اسئله, يكفي اسئله, انهي الاعداد, لننه الاعداد, خذيني الى التطبيق, ادخليني الى التطبيق, افتحي التطبيق
`);

export const BACK = phrases(`
  back, go back, go back please, get back, return, previous question, the previous question, the question before, go back to the previous question, back to the previous question,
  back to the last question, go back to the last question, go back one step, one step back, step back, a step back, one back, go one back, back up, undo, undo it, undo that, undo the last one,
  take it back, take that back, i take that back, i take it back, that was a mistake, it was a mistake, that was wrong, i made a mistake, my mistake, i didn't mean that, i didn't mean it,
  that's not what i meant, not what i meant, that's not what i said, i didn't say that, i never said that, that's not what i want, not what i want, that's not what i wanted, i changed my mind, i've changed my mind,
  i want to change my answer, change my answer, change that, change it, wrong answer,
  رجوع, ارجعي, ارجع, ارجعي للخلف, عوده, عودي, عد, عودي للخلف, الى الخلف, للخلف, خطوه للخلف, السؤال السابق, الرجوع, تراجع, تراجعي, غيرت رايي, لم اقصد ذلك, ليس هذا ما قصدت
`);

// ---------- going through what can be chosen ----------

/** Go on, with whatever is under way. */
export const ONWARD = phrases(`
  go on, continue, carry on, keep going, go ahead, proceed, resume, please go on, go on then, next, next please, onwards, and then, then what,
  التالي, التاليه, اكملي, اكمل, تابعي, تابع, استمري, استمر, واصلي, واصل, هيا
`);

/** Not this one: something else. */
export const OTHER = phrases(`
  next one, the next one, the next, next up, another, another one, one more, take another one, take a different one, take something else, use another one, use a different one, use something else, use another mind, use another model, pick another one, choose another one, i want another one, show me another, show me another one, show me more, show me the next one, show me something else, try another,
  try another one, try the next one, try something else, a different one, different, something else, something different, someone else, somebody else, play one, show me one, show one, play something, show me something, play, others, more, what else, who else,
  anything else, not this one, not that one, not her, not him, other one, some other one, change it, a new one, keep looking, keep going,
  غيرها, غيره, غير هذا, غير هذه, واحده اخرى, واحد اخر, شيء اخر, اخرى, اخر, اريني غيرها, ليس هذا, ليست هذه, ليس هذه
`);

export const PREVIOUS = phrases(`
  previous, previous one, the previous, the previous one, the one before, the one before that, the one before this, the one before this one, one before, the earlier one, go back to the previous one,
  back to the previous one, back to the one before, go back to the one before, go back one, the one from before, the one you had before, the one we had before, the one i saw before, like before,
  as before, the last one again, the last one was better, the last one was nicer, the previous one was better, the previous one was nicer, the previous was better, the one before was better, the one before was nicer, the other one was better,
  i liked the previous one better, i liked the previous one more, i liked the one before better, i liked the one before more, i liked the last one better, i liked the last one more, i preferred the last one, i preferred the previous one,
  the other, the other one, the other ones, that other one, not that one the other one,
  السابق, السابقه, الذي قبله, التي قبلها, اللي قبل
`);

export const ALL = phrases(`
  all, all of them, all of it, show all, show all of them, show me all, show me all of them, show them all, show me them all, show me everything, see all, see them all, see all of them, see everything,
  let's hear them, hear them, play them, show them again, show me them again, play them again, hear them again, all again, all of them again, let me hear them, i want to hear them, show them, see them, let me see them, let's see them, i want to see them, everyone, everybody, everything, each of them, every one, every one of them, each one, one after the other, one after another, one by one, the whole row, go through them, go through them all,
  go through all of them, play all, play them all, play all of them, hear them all, hear all of them, listen to all of them, listen to them all, all the voices, all voices, all the forms,
  all forms, all the others, the others, show me the others, show the others, what are the others, what else is there, what else do you have, what else have you got, what do you have, what are my options,
  what are the options, what are the choices, what are my choices, what can i choose, what can i choose from, what can i pick, which ones are there, who else is there, both,
  الكل, كلها, كلهم, جميعها, جميعهم, الجميع, اريني الكل, اريني كلها, اعرضي الكل, ارني الكل, واحده تلو الاخرى, ما الخيارات, ما هي الخيارات
`);

/** The one that is shown right now, when somebody says that they want it and not only that it is nice. */
export const KEEP = phrases(`
  this, that, this one, that one, exactly this one, exactly that one, keep it, keep this, keep that, keep this one, keep that one, keep her, keep him, keep it like this, keep it like that,
  keep it this way, take it, take this, take that, take this one, take that one, take her, take him, i take it, i take this one, i take that one, i choose this, i choose this one, i want this,
  i want this one, i want that one, i want that, i want it like this, i prefer this one, i prefer this, i prefer that one, use this, use that, use it, use this one, use that one, start with this, start with that, start with it, start with that one, go with this, go with this one,
  go with that one, go with that, go for this one, go for that one, stay, stay like this, stay like that, stay that way, stay this way, stay as you are, stay with this, stay with this one, stay with that,
  be like this, be this one, that's it, that's the one, this is it, this is the one, it's this one, it's that one, that's my favourite, this is my favourite, my favourite, that's her, that's you,
  this is you, that's athena, i like it, i like this, i like that, i like this one, i like that one, i like this one best, i like this best, i like it best, i like her, i like you like this,
  i like you like that, i like you this way, i like it like this, i love it, love it, i love this, i love this one, i love that one, it's perfect, this is perfect, this is right, this is good,
  this is fine, this is great, it's great, i like this voice, i love this voice, i want this voice, i take this voice, i like this form, i like this look, leave it, leave it like this, leave it like that, leave it as it is, leave it as is, keep it as it is, keep it as is, keep everything as it is, leave it so, as it is, like this, like that, just like this, just like that,
  no change, don't change, don't change it, don't change anything, don't change a thing, i'm happy with it, i'm happy with this, i'm happy with that, happy with it, happy with this, happy with that,
  the same, same, the same as now, the same as before, stay the same, the one you have, the one you have now, the voice you have, the voice you have now, keep your voice, keep the voice, keep this voice, keep that voice, stay with your voice, your own voice,
  this one is good, this one is fine, this one is great, this one is perfect, this one is okay, this one is right, that one is good, that one is fine, that one is great, that one is perfect, that one is okay,
  this voice is good, this voice is fine, this voice is great, this voice is perfect, this voice is okay, she can stay, he can stay, this one can stay, that one can stay, you can stay like this, you can stay like that, you can stay this way, the current one, this voice, that voice, this form, this look, this is right, that sounds right, that feels right, feels right, good enough, settled, final answer,
  هذا, هذه, هذا هو, هذه هي, ابقي هكذا, ابق هكذا, خذي هذا, خذي هذه, اريد هذا, اريد هذه, اختار هذا, اختار هذه, يعجبني هذا, تعجبني هذه, احب هذا, احب هذه, يعجبني, تعجبني, هكذا, اتركيه, اتركيها,
  هذا الصوت, هذه الهيئة, هذا مناسب, هذا مناسب لي, مناسب, هذا يعجبني, هذه تعجبني, اعجبني, اعجبتني, ساخذه, ساخذها, ساخذ هذا, ساخذ هذه, كما هو, كما هي, اتركيه هكذا, اتركيها هكذا
`);

/** They do not want the one that is shown. */
export const DISLIKE = phrases(`
  i don't like it, i don't like this, i don't like that, i don't like her, i don't like him, i don't like this one, i don't like that one, i do not like it, i do not like this one,
  don't like it, don't like this one, don't like this, i don't really like it, i don't really like this one, i don't like it at all, i hate it, i hate this, i hate this one, i hate that,
  not my thing, not my style, not my taste, not for me, that's not for me, it's not for me, not my favourite, ugly, it's ugly, that's ugly, awful, terrible, horrible, that's awful,
  you scare me, that scares me, it scares me, this scares me, creepy, that's creepy, it's creepy, she's creepy, a bit creepy, scary, that's scary, it's scary, spooky, weird, that's weird, it's weird, too weird, strange, boring, that's boring, no good, not good, not nice,
  not great, not so good, bad, yuck, ew, i don't want this one, i don't want that one, i don't want this,
  لا يعجبني, لا تعجبني, لا يعجبني هذا, لا تعجبني هذه, لا احبه, لا احبها, لا احب هذا, لا احب هذه, قبيح, مخيف, غريب
`);

// ---------- courtesy ----------

export const HELLO = phrases(`
  hello, hi, hey, hi there, hello there, hey there, hello hello, good morning, good afternoon, good evening, good day, good night, greetings, howdy, hello athena, hi athena, hey athena, good morning athena,
  good evening athena, good afternoon athena, how are you, how are you doing, how are you today, how do you do, how's it going, nice to meet you, nice to meet you too, nice meeting you, pleased to meet you,
  pleased to meet you too, good to meet you, good to meet you too, glad to meet you, it's nice to meet you, are you there, are you still there, you there, anybody there, is anybody there, still there,
  athena, hello are you there,
  مرحبا, اهلا, اهلا وسهلا, هلا, السلام عليكم, سلام, صباح الخير, مساء الخير, كيف حالك, كيف الحال, تشرفنا, سعيد بلقائك, سعيده بلقائك, هل انت هنا
`);

export const THANKS = phrases(`
  thanks, thank you, thank you very much, thank you so much, thanks a lot, thanks so much, many thanks, cheers, that's kind, that's kind of you, how kind, how kind of you, that's very kind, that's very kind of you, you're very kind, you're too kind, you're so kind, that's nice of you, that's sweet of you, much appreciated,
  thanks athena, thank you athena, okay thanks, okay thank you, good job, well done, nice job, great job,
  شكرا, شكرا لك, شكرا جزيلا, الف شكر, مشكوره, مشكور, تسلمين, احسنت
`);

/** Words of praise. A sentence of nothing else says that somebody likes what they see, not that they chose it. */
export const PRAISE = phrases(`
  nice, lovely, beautiful, wonderful, gorgeous, pretty, cute, sweet, cool, wow, amazing, awesome, fantastic, fabulous, impressive, charming, elegant, interesting, funny, stunning, brilliant, magical, good, great, perfect, not bad, not bad at all, not too bad, better, much better, that's better, that's much better, a lot better, even better,
  جميل, جميله, رائع, رائعه, حلو, حلوه, مذهل, واو
`);
