// Other ways to say what stands on a card, by step and by the id of the choice. What stands on the card itself comes
// from the page, in the page's language; these are added to it. A word belongs here only when, at that step, it can
// mean nothing else: "dark" is no form (two of them are). A word may belong to several choices ("British" is two of
// the voices, "mail" two of the accounts); together with another one it can still name a single one ("a British man").
//
// "=" in front: only as the whole answer. "Do it" goes along with somebody, and stands in many other sentences, too.

import type { StepId } from "../kept";
import { plain } from "./sentence";

/** One way to say it, word by word. */
export interface Way {
  words: readonly string[];
  /** It counts only when nothing else was said. */
  alone: boolean;
}
type Ways = ReadonlyMap<string, readonly Way[]>;

const ways = (list: string): readonly Way[] =>
  list
    .split(",")
    .map((w) => ({ words: plain(w).split(" "), alone: w.trim().startsWith("=") }))
    .filter((w) => w.words[0]);
const table = (of: Record<string, string>): Ways => new Map(Object.entries(of).map(([id, list]) => [id, ways(list)]));

/** She may hear the person. The same words open the microphone at any other step (orders.ts). */
const EARS = table({
  yes: "=yes listen, =listen, =listen to me, =you can listen, =you may listen, =you may hear me, use the microphone, =the microphone, =microphone, i'll talk, i'll speak, =i want to talk, i'd rather talk, =let's talk, =talk, =talking, =speak, =by voice, =voice, =with my voice, =out loud, =turn it on, =turn on the microphone, استمعي, اسمعيني, بالصوت, الميكروفون, =اسمعي, =ساتحدث, =لنتحدث, =اريد ان اتحدث",
  no: "i'll type, =i type, =type, =typing, i'll write, =write, =writing, i'd rather type, i'd rather write, i prefer typing, i prefer to type, =in writing, =keyboard, =the keyboard, no microphone, without a microphone, no mic, i don't have a microphone, i have no microphone, my microphone is broken, my microphone doesn't work, =not now, =not yet, =later, =maybe later, don't listen, do not listen, you may not listen, =you may not, =you can't, =text only, =only text, =text, i can't talk, i can't speak, =silently, =no voice, =لاحقا, =ليس الان, =فيما بعد, ساكتب, اكتب, الكتابه, لوحه المفاتيح, لا تسمعي, لا تستمعي, لا تسمعيني, لا اريد ان تستمعي, لا اريد ان تسمعيني, لا اريد ان اتحدث, لا اريد التحدث, ليس لدي ميكروفون, لا ميكروفون لدي, بدون ميكروفون, =بدون صوت",
});

/** A name that was read back. */
const NAME = table({
  yes: "that's me, that's my name, =you did, =that's how it's spelled, =that's how you spell it",
  no: "=that's not my name, =that isn't my name, =not my name, =wrong name, =not quite, =almost, =you didn't, =not exactly, =close, =try again, =once more",
});

const WISH = table({
  wedding: "=wedding, =the wedding, =our wedding, =my wedding, =the wedding one, =plan a wedding, =plan the wedding, =plan my wedding, =زفاف, =الزفاف, =حفل الزفاف, =زفافنا",
  flat: "=flat, =the flat, =the flat one, =sell my flat, =sell our flat, =selling the flat, =selling a flat, =sell a flat, =sell the apartment, =sell my apartment, =the apartment, =الشقه, =بيع الشقه",
  japan: "=japan, =a trip to japan, =trip to japan, =the trip to japan, =the japan trip, =the japan one, =اليابان, =رحله الى اليابان",
  yes: "=that, =that's it, =that one, =exactly that",
  no: "=not that, =almost, =not quite, =not exactly, =close, let me say it again, i'll say it again, let me try again",
});

const ENGINE = table({
  claude: "claude, anthropic, claude code, claude plan, كلود",
  chatgpt: "chatgpt, gpt, openai, codex, تشات جي بي تي, شات جي بي تي",
  key: "a key, my key, api key, an api key, my own key, own key, anthropic key, claude key, openai key, chatgpt key, key from anthropic, key from claude, key from openai, key from chatgpt, =key, =api, =the key, =pay as you go, =pay per use, =pay by use, مفتاح, المفتاح",
  local: "this computer, my computer, my own computer, this machine, my machine, my laptop, this laptop, my mac, this mac, my pc, this pc, my own machine, my own laptop, my own pc, =the private one, =the most private, =the most private one, =the one that stays here, local, locally, local model, the local model, offline, =here, =right here, no cloud, without the internet, without internet, ollama, هذا الحاسوب, هذا الكمبيوتر, جهازي, محلي",
  invite: "an invitation, my invitation, the invitation, invitation, an invite, my invite, i was invited, i am invited, i'm invited, i've been invited, i got invited, =invited, =invite, invitation code, i have a code, =a code, =the code, =my code, free trial, the trial, a trial, =trial, دعوه, دعوتي, الدعوه, انا مدعو, التجربه المجانيه, رمز الدعوه",
  // whose key it is
  anthropic: "anthropic, claude, كلود",
  openai: "openai, chatgpt, gpt",
  // something was missing, and is there now
  there: "=look again, =look, =look now, =check, =check again, =check now, =check it, =try again, =try it again, =try now, =refresh, =reload, =done, =did it, =i did, =i have, =i have it, =i already have it, =i have it already, =i've got it, =i did that, i'm done, =ready, i'm ready, =it's ready, signed in, i'm signed in, i am signed in, logged in, i'm logged in, i am logged in, =i'm in, =i am in, installed, downloaded, running, =it runs, =it works, =it works now, =it worked, =that worked, =there it is, =it's there, =it's here, =already there, =it's already there, =it's already here, =finished, =all set, i did it, =that's done",
});

const PACE = table({
  ask: "ask me, =ask, =questions, =the questions, =ask away, =you ask, ask the questions, ask your questions, one at a time, one by one, i'll choose, i choose, i want to choose, let me choose, i'd like to choose, i'll decide, =i decide, i want to decide, let me decide, i'll answer, choose myself, decide myself, =myself, =by myself, =i do it, =i'll do it, i'll do it myself, i want to do it myself, let me do it myself, =a few questions, =some questions, =a few questions are fine, =questions are fine, اساليني, اسالي, الاسئله",
  auto: "you choose, you decide, you pick, =choose, =decide, =choose for me, =decide for me, =fast, =quick, =quickly, =the quick one, =the fast way, no questions, don't ask, =you chose, =don't ask me anything, =ask me nothing, =no more questions, =please no more questions, =just start, =just do it, =do it yourself, =do it for me, =you do it, اختاري, قرري, بدون اسئله",
});

const SHE = "woman, women, female, lady, girl, a woman's voice, امراه, انثوي, نسائي";
const HE = "man, men, male, guy, gentleman, a man's voice, رجل, ذكوري, رجالي";
const FROM_US = "american, american english, امريكي, امريكيه";
const FROM_UK = "british, british english, بريطاني, بريطانيه";
const VOICE = table({
  af_heart: `heart, ${SHE}, ${FROM_US}, warm, warmer, warmest`,
  af_bella: `bella, بيلا, ${SHE}, ${FROM_US}, bright, brighter, brightest, higher`,
  bf_emma: `emma, ايما, ${SHE}, ${FROM_UK}, english`,
  am_michael: `michael, مايكل, ${HE}, ${FROM_US}`,
  bm_george: `george, جورج, ${HE}, ${FROM_UK}, english, deep, deeper, deepest, low, lower, lowest`,
});

const SUN =
  "clock, my clock, by my clock, by the clock, the clock, =sun, the sun, follow the sun, with the sun, change with the day, with the day, =auto, =automatic, automatically, depends on the time, by the time of day, the time of day, =like outside, =as outside, =as it is outside, =the same as outside, =it depends, =day and night, =night and day, الساعه, حسب الساعه, تلقائي";
const LIGHT = table({
  night: "night, dark, darker, darkest, as dark as possible, as dark as it gets, =darkness, black, dark mode, dark theme, night mode, =lights off, =lights out, =turn off the light, =turn the light off, =turn off the lights, =less light, =no light, =blue, =the blue one, =cool light, ليل, الليل, داكن, مظلم, غامق",
  dusk: "dusk, evening, sunset, twilight, =warm, =the warm one, =brown, =the brown one, =in between, =the one in between, =something in between, =in the middle, =the middle, =the middle one, =something in the middle, =medium, =half dark, =sunrise, =dawn, =dark and warm, غسق, الغسق, مساء, الغروب, دافئ",
  day: "day, daylight, daytime, day mode, light mode, light theme, light colours, =light, =the light one, it light, lighter, light than dark, light rather than dark, light instead of dark, light not dark, from dark to light, dark to light, =lights on, =turn on the light, =turn the light on, =turn on the lights, more light, =give me light, =some light, bright, brighter, brightest, lightest, as bright as possible, white, =paper, =like paper, =ink on paper, on paper, =morning, =the morning, نهار, النهار, فاتح, مضيء, ابيض",
  sun: SUN,
});

const FORM = table({
  flock: "flock, bird, birds, birdie, birdies, flocking, swallow, swallows, starlings, =feathers, =wings, سرب, السرب, طيور, الطيور, العصافير",
  breath: "breath, breathing, breaths, smoke, smoky, smoking, vapour, vapor, mist, misty, fog, foggy, steam, haze, نفس, النفس, دخان, الدخان, ضباب, الضباب",
  narrator: "narrator, storyteller, story teller, hood, hooded, hoodie, cloak, monk, =the painted one, راويه, الراويه, الراوي, الحكواتي",
  stone: "stone, statue, marble, sculpture, granite, =the rock, =rock, حجر, الحجر, تمثال, التمثال, رخام",
  sky: "sky, skies, cloud, clouds, cloudy, northern lights, aurora, polar lights, سماء, السماء, غيوم, الشفق",
  glass: "glass, crystal, crystals, splinters, shards, glassy, crystalline, زجاج, الزجاج, كريستال, بلور",
  eclipse: "eclipse, moon, sun, corona, ring of light, كسوف, الكسوف, خسوف, القمر, الشمس",
  frost: "frost, frosty, frosted, hoarfrost, ice, icy, snow, snowy, frozen, snowflake, snowflakes, صقيع, الصقيع, ثلج, الثلج, جليد",
  ink: "ink, inky, brush, brush stroke, brush strokes, drawing, calligraphy, حبر, الحبر, فرشاه, الفرشاه, رسم",
  battoulah: "battoulah, batoola, battula, batula, burqa, burka, mask, golden mask, gold mask, indigo, البرقع, برقع, بطوله, قناع, القناع, نيله",
  paper: "paper, papers, papercut, paper cut, cut paper, origami, lantern, sheets of paper, ورق, الورق, فانوس, الفانوس",
  constellation: "constellation, constellations, stars, starry, star map, star chart, zodiac, كوكبه, الكوكبه, نجوم, النجوم, الابراج",
  ridge: "ridge, mountain, mountains, hill, hills, landscape, valley, تلال, التلال, جبل, الجبل, جبال, الجبال",
  first: "first athena, the original, =original, original athena, cyan, turquoise, the classic, the old athena, the real athena, =the classic one, =how you started, =how you began, =the way you began, =the one you started as, =the one you began as, =the one from the beginning, =the beginning, اثينا الاولى, الاصليه, النسخه الاولى",
});

const CANDOUR = table({
  push: "push back, pushback, push me, =push, =argue, argue with me, fight me, fight back, challenge me, challenge my plans, =challenge, test my plans, =test me, be tough, be strict, disagree with me, =disagree, contradict me, stop me, =insist, convince me, where they're weak, where it's weak, where i'm weak, weak spots, devil's advocate, don't hold back, be blunt, be brutal, عارضيني, ناقشيني, تحديني, اعترضي",
  once: "say it once, tell me once, say so once, mention it once, warn me once, just once, =once, =once is enough, =one time, =mention it, =tell me, =just tell me, =say it, =say so, =just say so, =just say it, say it straight, tell me straight, =straight, be honest, =honest, =honesty, be straight, be frank, tell me the truth, =the truth, =truth, =speak up, =tell me why, with the reason, =let me know, warn me, then i decide, tell me when i'm wrong, tell me if i'm wrong, tell me that i'm wrong, tell me i'm wrong, say when i'm wrong, say if i'm wrong, say that i'm wrong, قوليها مره, مره واحده, اخبريني, قولي لي, كوني صريحه, بصراحه",
  along: "go along, do it my way, =my way, do it anyway, do as i say, do what i say, =just do it, =follow me, follow my lead, don't argue, don't argue with me, don't push me, don't push back, don't challenge me, don't fight me, don't fight back, don't stop me, don't contradict me, don't disagree, don't disagree with me, never argue, never push back, never push me, never contradict me, never stop me, never disagree, no arguing, agree with me, =say nothing, =nothing, stay quiet, keep quiet, keep it to yourself, =let me be, let me do it, =let me, =trust me, i'm the boss, only when it does harm, only if it does harm, only when it would do harm, only if it would do harm, only if it's dangerous, only when it's dangerous, =when it's dangerous, =when it does harm, =support me, وافقيني, على طريقتي, كما اقول, لا تجادلي, نفذي",
});

const HEAR = table({
  here: "we talk, we both talk, we both speak, i prefer talking, i prefer to talk, i prefer speaking, i'd rather talk, i'd rather speak, i'd prefer to talk, i want to talk, i'd like to talk, i'll talk, let me talk, voice only, only voice, only talking, no typing, without typing, =talk, =talking, =let's talk, i talk and you talk, =speak, =by voice, =voice, =out loud, =both, on this computer, =this computer, on my computer, =here, =right here, locally, =offline, =private, privately, نتحدث, نتكلم, على هذا الحاسوب, على هذا الكمبيوتر",
  half: "i type you talk, i type and you talk, i'll type you talk, i write you talk, i write and you talk, i write you speak, i type you speak, i type and you speak, you talk i type, you talk and i type, you talk i write, you talk and i write, you speak i type, you speak and i type, =you talk, =you speak, =only you talk, =only you, =you only, =half, =half and half, =read it to me, =read aloud, =read to me, انا اكتب وانت تتكلمين, اكتب وتتكلمين",
  openai: "through chatgpt, chatgpt, openai, gpt, تشات جي بي تي",
  text: "only text, text only, just text, =text, =i'll type, =i type, =type, =typing, =only type, =just type, =type only, =i'd rather type, i prefer typing, i prefer to type, i prefer writing, i prefer to write, i'd rather write, i'd prefer to type, i'd prefer to write, i'm deaf, i can't hear, i'm hard of hearing, the text one, one with text, we type, we both type, we write, =i write, =writing, =write, =in writing, =keyboard, no microphone, without a microphone, no talking, =no voice, =silent, =silence, =silently, ساكتب, الكتابه, نص فقط, كتابه فقط, =لا اريد ان اتحدث, =لا اريد التحدث, =بدون صوت, =لا صوت",
});

const MAIL = "mail, email, mails, emails, mailbox, inbox, بريدي, البريد";
const TWIN = table({
  paste: "paste, i'll paste, copy and paste, =copy, =copied, my own text, something i wrote, a text i wrote, a letter i wrote, =a few messages, =some messages, لصق, سالصق",
  gmail: `gmail, google mail, =google, جيميل, ${MAIL}`,
  outlook: `outlook, =microsoft, hotmail, اوتلوك, ${MAIL}`,
  slack: "slack, =chat, سلاك",
  account: `account, gmail, outlook, slack, ${MAIL}`,
  no: "=nothing, =none, =none of them, =none of these, =neither, no twin, without a twin, i don't want a twin, i don't need a twin, i don't need one, i don't want one, =no thanks, =no thank you, ليس الان, بدون توام",
  // what she found, and a draft in the person's words
  right: "=that's me, =that is me, =yes that's me, =that's how i write, =sounds like me, =that sounds like me, =that's right, =you got me, =you got me right",
  yes: "=that's me, =that is me, =yes that's me, =sounds like me, =that sounds like me, =that's how i'd say it, =i'd say that, =i would say that, =i'd write that, =that could be me",
  short: "shorter, =short, =make it shorter, =make it short, =keep it short, =a little shorter, =a bit shorter, =too long, =it's too long, =that's too long, =less, =less words, =fewer words",
  warm: "warmer, friendlier, kinder, nicer, =warm, =make it warmer, =a little warmer, =a bit warmer, =too cold, =it's too cold, =that's too cold, =too dry, =too formal, less formal",
});

const SUMMARY = table({
  now: "=now, settle them, settle it, =let's settle them, =right now, =let's do it now, =let's do them now, =do it now, =the rest now, الان",
  later: "=another day, =some other day, =some other time",
  yes: "=send it, wake up, wake her, =yes wake up, =now",
  no: "=not today, =not now, =not right now, =not yet, =later, =maybe later, =tomorrow, =some other time, stay asleep, =sleep, =keep sleeping, let her sleep, let it sleep, keep her asleep, =لاحقا, =ليس الان, =ليس اليوم, =غدا",
});

const SIGN = table({
  again: "try again, retry, =again, =once more, =one more time, =try it again, =try once more",
  other: "another one, a different one, something else, another engine, a different engine",
  later: "go on without, continue without, without it, =without",
});

const OTHER: Partial<Record<StepId, Ways>> = {
  ears: EARS,
  name: NAME,
  wish: WISH,
  engine: ENGINE,
  sign: SIGN,
  pace: PACE,
  voice: VOICE,
  light: LIGHT,
  form: FORM,
  candour: CANDOUR,
  hear: HEAR,
  twin: TWIN,
  summary: SUMMARY,
};

export const otherWays = (step: StepId, id: string): readonly Way[] => OTHER[step]?.get(id) ?? [];

/**
 * What the ears write instead, where it is another word. Two thirds of these stood in what they wrote on 27 Dec 2026
 * (2260 clips of five made-up voices, plain and with a Slavic accent, in a quiet and in a noisy room); the rest are near
 * spellings of the same kind. What only sounds alike is found by its sound (sound.ts). Here "=" is stricter: the
 * sentence is this and nothing else, because people say it for its own sake, too.
 */
const MISHEARD: Partial<Record<StepId, Ways>> = {
  engine: table({ claude: "cloud, clod, clawed, claud, klaus, clot, clots", chatgpt: "=chat, jack gpt, jpt", key: "=a king, a kee", local: "discomputer, dis computer" }),
  form: table({
    ink: "in, inc, =think, link, in k, ing, anchor, inkhoo",
    sky: "skye, ski, disci, disciple",
    frost: "forest, frost it, vast, frogs, for austin, i c one, ic one, ic1, i c van, ic van, dic van",
    glass: "class, glasses",
    breath: "breadth, brett, bread, breads, the mess",
    flock: "slack, flop, flog, flogging",
    eclipse: "eye clips, a clips, clips",
    stone: "stuff, stature, start you, marvel, marvin, mobbles, mables",
    narrator: "narrow tour, the rater",
    battoulah: "but tula, but tulla, the tula, spatula, burger, burglar",
    paper: "piper, pepper, papa",
    constellation: "consolation, cancellation, consultation",
    ridge: "bridge, fridge, rich",
    first: "the sign one, the sion one, the sian one, fierce to tina, fast attina",
  }),
  light: table({ dusk: "desk, dust, task, dask, bask, duck, tusk", night: "knight, nigh", sun: "by michael, bye michael" }),
  voice: table({ af_heart: "=hard, hart, =hot, =art", af_bella: "ella", bf_emma: "=am i, ember, sema", am_michael: "mike, michelle", bm_george: "georgie, =judge" }),
  candour: table({ once: "say it vance, say it vans, see it once, say it straighter, say it's straighter, say it's straight, say it is straight, say it strait, =straighter", push: "who's back", along: "=go a long" }),
  twin: table({ gmail: "jamail, jamailed, demale, =jamal, gym ale", outlook: "out look, outlookie, =outwork", slack: "slacking, =slug, =slugging" }),
};

export const misheardWays = (step: StepId, id: string): readonly Way[] => MISHEARD[step]?.get(id) ?? [];

/** What a step is called when somebody wants to go back to it. */
export const STEP_NAMES: ReadonlyMap<StepId, readonly Way[]> = new Map([
  ["name", ways("name, my name, اسمي")],
  ["wish", ways("wish, my wish, project, my project, what i said")],
  ["engine", ways("engine, mind, model, brain, provider, المحرك")],
  ["voice", ways("voice, voices, accent, الصوت, صوتك")],
  ["light", ways("light, lights, colours, colour, theme, background, brightness, الاضاءه, الالوان, الضوء")],
  ["form", ways("form, shape, look, looks, appearance, face, figure, body, الشكل, شكلك, مظهرك")],
  ["manner", ways("tone, manner, manners, style, how you talk, how you put things, الاسلوب, النبره, اسلوبك")],
  ["candour", ways("candour, honesty, disagreement, disagreeing, when you disagree, when i disagree, الصراحه")],
  ["hear", ways("hearing, microphone, how we talk, السمع, الميكروفون")],
  ["twin", ways("twin, my twin, habits, التوام, توامي")],
]);
