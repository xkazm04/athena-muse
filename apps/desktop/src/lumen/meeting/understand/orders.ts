// What can be said at any time, whatever is being asked: wait, stop, say that again, shorter, be quiet, stop
// listening. Each of these is a whole answer once the polite words around it are gone. "You don't listen" and
// "wait, the second one" are not orders, and are left to the others.

import { phrases, says } from "./phrases";
import type { Sentence } from "./sentence";
import type { Asked, Meaning } from "./types";

/** The microphone closes. */
const DEAF = phrases(`
  stop listening, stop listening to me, stop listening to us, stop listening in, quit listening, no more listening, don't listen, don't listen to me, do not listen, do not listen to me, you can stop listening,
  microphone off, mic off, the microphone off, turn off the microphone, turn the microphone off, turn off my microphone, turn my microphone off, turn off your microphone, turn your microphone off,
  switch off the microphone, switch the microphone off, turn off the mic, turn the mic off, close the microphone, close the mic, mute the microphone, mute the mic, mute my microphone, mute me,
  no microphone, i'll type, i'd rather type, i would rather type, i'd prefer to type, i prefer to type, i prefer typing, i want to type, let me type, i'll write, i'd rather write, i'd prefer to write, i prefer to write, i prefer writing, close your ears, cover your ears, turn off your ears, stop recording, stop recording me, don't record, don't record me, do not record me,
  لا تستمعي, لا تسمعي, توقفي عن الاستماع, توقف عن الاستماع, اغلقي الميكروفون, اوقفي الميكروفون, اطفئي الميكروفون
`);

const LISTEN = phrases(`
  listen, listen to me, listen again, start listening, start listening again, you can listen, you can listen again, you may listen, hear me out, microphone on, mic on, turn on the microphone, turn the microphone on,
  turn my microphone on, turn on my microphone, switch on the microphone, switch the microphone on, turn on the mic, turn the mic on, open the microphone, open the mic, open your ears, use the microphone, unmute me,
  let me talk, let me speak, let me say it, i want to talk, i want to talk to you, i'd like to talk, i'd like to talk to you, i'd rather talk, i want to speak, i'd rather speak, i'll talk, let's talk, can i talk, can we talk,
  استمعي, اسمعيني, استمعي الي, شغلي الميكروفون, افتحي الميكروفون
`);

/** Her sound goes off. */
const QUIET = phrases(`
  be quiet, quiet, quiet please, please be quiet, keep quiet, stay quiet, silence, silent, be silent, stay silent, stop talking, stop talking to me, stop speaking, quit talking, don't talk, don't speak, do not talk, do not speak,
  no talking, shut up, shut your mouth, zip it, mute, mute yourself, mute it, mute the sound, no sound, no more sound, sound off, the sound off, turn off the sound, turn the sound off, switch off the sound, switch the sound off,
  turn off your voice, turn your voice off, voice off, no voice, without sound, without voice, stop the voice, stop the sound,
  اسكتي, اسكت, اصمتي, اصمت, بدون صوت, كتم الصوت, اوقفي الصوت, اطفئي الصوت, توقفي عن الكلام
`);

const SPEAK = phrases(`
  unmute, unmute yourself, sound on, turn on the sound, turn the sound on, switch on the sound, switch the sound on, turn your voice on, turn on your voice, voice on, with sound, talk, talk to me, talk to me again, talk again,
  speak, speak to me, speak again, start talking, start talking again, you can talk, you can talk again, you can speak, you can speak again, you may talk, you may speak, say something,
  شغلي الصوت, افتحي الصوت, تكلمي, تحدثي, تكلمي معي
`);

const MOMENT = "(?:just )?(?:a|an|one|another) (?:moment|second|sec|minute|mo|tick)";
const SOME_TIME = `${MOMENT}|a bit|some time|time|a little time`;
const MINUTES = "(?:just )?(?:a few|a couple of|some|two|three|five|ten|\\d{1,2}) (?:more )?(?:moments|seconds|minutes)";
/** They need a moment. "One second" is a pause, and never the second one. */
const WAIT = new RegExp(
  `^ (?:(?:no|oh|okay|yes|well|um|uh|please|sorry|athena|now) )*(?:(?:wait|wait up|hold on|hang on|hold it|hold up|pause|${MOMENT}|not so fast|slow down|slower|don't rush me|let me think|let me see|i'm thinking|i am thinking|still thinking|i'm still thinking|give me (?:${SOME_TIME}|${MINUTES})|(?:i )?need (?:${SOME_TIME})|(?:i'll )?be right back|brb|back in ${MOMENT}|انتظري|انتظر|لحظه|دقيقه|ثانيه|مهلا|دعيني افكر))(?: (?:please|stop|wait|for|there|now|then|here|right|athena|let me think|i'm thinking|${MOMENT}|a bit|a little|من فضلك|واحده))* $`,
);

/** "Hold on, I'm looking for my password": they say why, and it is still a pause. */
const STARTS_WAITING = new RegExp(`^ (?:(?:no|oh|okay|well|um|uh|sorry|athena) )*(?:wait|hold on|hang on|${MOMENT}|give me (?:${MOMENT}|some time)|let me (?:check|look for|look it up|find|get|fetch|ask|read)) `);
export const waits = (s: Sentence): boolean => !s.asks && STARTS_WAITING.test(s.t);

/** Enough of this sentence. */
const HUSH = phrases(`
  stop, stop it, stop that, stop there, stop now, stop please, just stop, stop right there, please stop, hush, shush, sh, shh, shhh, psst, enough, that's enough, that is enough, enough of that, okay enough, enough now, cut it out, cut,
  توقفي, توقف, قف, قفي, كفى, يكفي, اششش
`);

/** What was just said, once more. */
const AGAIN = phrases(`
  repeat, repeat that, repeat it, repeat this, repeat please, say that again, say it again, say again, say this again, say that once more, say it once more, again, once again, once more, one more time, try again, try it again, try that again,
  tell me again, let me hear that again, let me hear it again, hear it again, hear that again, play it again, play that again, play again, play it, play this one, play that one, show me again, show it again, show me that again, show me that one again, from the beginning,
  say dead again, say dat again, say there again, i want to hear it again, i want to hear that again,
  read it to me, read that to me, read this to me, read it out, read it out loud, read it aloud, read it again, read that again,
  اعيدي, اعد, كرري, كرر, مره اخرى, اعيديها, من جديد
`);
/** They did not hear, or forgot, the question. */
const PARDON = phrases(`
  what, what's that, what was that, what did you say, what did you just say, what do you say, pardon, pardon me, sorry, excuse me, come again, i beg your pardon, say what, you what,
  i didn't hear you, i didn't hear that, i didn't hear it, i didn't hear, i couldn't hear you, i couldn't hear that, i didn't catch that, i didn't catch it, i didn't get that, i missed that, i missed it, i missed the question,
  i wasn't listening, i didn't hear the question, what was the question, what's the question, what was your question, what's your question, what did you ask, what did you ask me, what was that again, what was it again,
  repeat the question, repeat your question, ask again, ask me again, ask me that again, say the question again, the question again, the question please, where were we, where are we, what were you saying,
  ماذا, ماذا قلت, عفوا, نعم ماذا, لم اسمع, لم اسمعك, ما سمعت, ما السؤال, ما هو السؤال, كرري السؤال, اعيدي السؤال
`);

/** "Uh huh" is a nod, and "huh?" is none. */
const HUH = /^ (?:huh|eh|hm huh) $/;

/** Say less from now on. */
const SHORTER = phrases(`
  shorter, shorter please, a bit shorter, a little shorter, much shorter, make it shorter, make that shorter, make this shorter, say it shorter, say that shorter, say it in a shorter way, say that in a shorter way, say this in a shorter way,
  in a shorter way, get to the point, come to the point, just get to the point, to the point, cut to the chase, too long, that's too long, it's too long, that was too long, it was too long, this is too long, this takes too long, it takes too long, this is taking too long, it's taking too long,
  too many words, too much text, too much talk, too much talking, so many words, fewer words, less words, less talk, less talking, less text, say less, talk less, speak less, don't talk so much, be quick, briefly, in short, brief,
  i'm in a hurry, i have no time, i've no time, i don't have time, i don't have much time, i have little time, i haven't got time, no time, time is short, i don't have all day,
  make it quick, keep it quick, quickly, the short version, short version, give me the short version, just the short version, tl dr, tldr, short answer, faster, a bit faster, speed up, hurry, hurry up,
  sorter please, sorter, sorta please, chat earth please,
  باختصار, اختصري, اختصر, اقصر, اقصر من فضلك, اسرع, بسرعه
`);
/** The same in a longer sentence, when it is said of her. */
const TALKS_TOO_MUCH = / (?:you|you're|she) (?:\S+ ){0,2}?(?:talk|talking|speak|speaking|say|saying|use|using|chatter) (?:\S+ ){0,2}?too (?:much|long|many)(?= )| get to the point /;

/** Her sound is not right: there is an answer to that, and nothing to choose. */
const LOUDNESS = phrases(`
  louder, louder please, a bit louder, a little louder, much louder, speak up, speak louder, talk louder, turn it up, turn up the volume, volume up, too quiet, you're too quiet, it's too quiet, your voice is too quiet, your voice is too soft, raise your voice,
  quieter, a bit quieter, not so loud, too loud, you're too loud, it's too loud, that's too loud, turn it down, turn down the volume, volume down, your voice is too loud, lower your voice,
  speak quietly, speak more quietly, speak softly, speak more softly, talk quietly, talk more quietly, talk softly,
  i can't hear you, i can't hear anything, i can't hear a thing, i don't hear you, i don't hear anything, i hear nothing, i hear no sound, there's no sound, there is no sound, nothing to hear,
  لا اسمعك, لا اسمع شيئا, بصوت اعلى, ارفعي الصوت
`);

/** "I don't trust you", "I'm afraid of this": doubt gets an answer, whatever was asked. */
const DOUBT =
  / (?:(?:don't|do not|can't|not|never|no|won't|wouldn't|hardly) (?:\S+ ){0,2}?(?:trust|believe) (?:you|this|it|that|her|ai|any|anything|athena|computers|machines|robots|claude|chatgpt|openai|anthropic|in)|(?:scared|afraid|worried|nervous|suspicious|frightened) (?:\S+ ){0,3}?(?:you|this|ai|data|privacy|it|that|computers|robots)|scares me|frightens me|creeps me out|worries me|(?:this|that|it|this is|that's|it's) (?:\S+ ){0,2}?(?:creepy|scary|a scam)|لا اثق (?:بك|بهذا|فيك)|خائف|خائفه) /;
/** At these steps "creepy" is about the one that is shown. */
const ON_SHOW = new Set(["voice", "form"]);

export const doubts = (s: Sentence, asked: Asked): boolean => DOUBT.test(s.t) && !(ON_SHOW.has(asked.step) && / (?:creepy|scary) /.test(s.t));

/** At the first question, whether she may listen, the same words are the answer; "can we talk?" is only a question there. */
function ears(s: Sentence, asked: Asked, id: "yes" | "no", otherwise: Meaning): Meaning | null {
  if (asked.step !== "ears" || !asked.choices.some((c) => c.id === id)) return otherwise;
  return s.asks ? null : { kind: "pick", id, sure: 1 };
}

/** What is asked of her at any time, or null. */
export function ordered(s: Sentence, asked: Asked): Meaning | null {
  if (says(s, DEAF)) return ears(s, asked, "no", { kind: "deaf" });
  if (says(s, LISTEN)) return ears(s, asked, "yes", { kind: "listen" });
  if (says(s, QUIET)) return { kind: "quiet" };
  if (says(s, SPEAK)) return { kind: "speak" };
  if (WAIT.test(s.t)) return { kind: "wait" };
  if (says(s, HUSH)) return { kind: "hush" };
  // what is heard or shown as a trial is heard or shown again
  if (says(s, AGAIN)) return asked.tried === undefined ? { kind: "repeat" } : { kind: "pick", id: asked.tried, sure: 1, first: true };
  if (says(s, PARDON) || HUH.test(s.t)) return { kind: "repeat" };
  if (says(s, LOUDNESS)) return { kind: "ask", about: "loud" };
  if (says(s, SHORTER) || TALKS_TOO_MUCH.test(s.t)) return { kind: "shorter" };
  return null;
}
