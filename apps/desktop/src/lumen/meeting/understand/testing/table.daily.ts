// What people say to the questions about every day: how many questions, how she disagrees, and how they talk
// with each other. The notation is explained in asked.ts.

import type { Table } from "./asked";

export const DAILY: Table = {
  pace: `
    auto: whatever | just do it | surprise me | you do it | you decide | I don't care | quick
    auto 0.7: you choose, because I have no time
    decide: choose something nice
    no: no
    yes: go ahead | yes | ok | let's go | start | begin | ok begin
    later: later | not now | I choose later
    repeat: both | I want to see everything
    shorter: I have no time | I'm in a hurry | the short version
    skip: skip | skip the questions | next
    wait: one minute
    ask: a few questions are fine | myself | I'll do it myself | ask me | ask your questions
    ask change: can I change it later?
    ask long: how many questions? | how long does it take?
    ask trust: I don't trust you
    ask which: which one is faster? | which is quicker? | what would you choose? | what do you choose?
    ask why: what questions? | what will you ask me?
    said: you choose the form and I choose the voice | I'll choose the voice, you choose the rest | you choose the form | don't ask me too much | ask me only the important ones
    said: only the important ones | one question at a time | I have a question | you ask, I answer | you ask too much | too many questions | choose for me but let me see it
    said: let's do it together | let's go through it | as quick as possible | I have five minutes | whatever is faster | the faster way | I don't like surprises | start with the voice
    nothing: I have time | go | ok go
  `,
  candour: `
    along: never push back | go along | just do it | don't push me | nothing | I'm the boss | do what I say
    along 0.7: go along, because I know what I'm doing
    once: say it once | just tell me | the second | tell me once and then do it | once is enough | I'd like the truth | tell me I'm wrong
    once 0.7: say it once, because I'm busy
    push: do it, or no, argue | push back | push me | argue with me | please argue | fight me | convince me
    push 0.7: push back, because I'm often wrong | push back, not too hard
    show push: will you argue with me? | can you push back? | try to convince me
    many candour=along manner=21: go along, and be nice
    many candour=once engine=claude: say it once, and use claude
    many candour=once manner=10: say it once, briefly
    many candour=once manner=21: be honest but kind | tell me, but be kind
    many candour=push light=night: push back and make it dark
    many candour=push manner=10: push back, and keep it short | push back, keep it short
    many candour=push manner=21: push back but kindly
    many hear=text: only text from now on
    many manner=10: keep it short
    many manner=21: be gentle
    decide: you decide | you tell me | I trust you | do it for me
    no: no | wrong
    yes: do it | yes | okay | right | that's right | ok do it | let's do it
    go voice: I'd like the second voice better
    hush: stop
    later: I don't know | later | honestly, I don't know | nothing at all
    quiet: be quiet | shut up
    repeat: both | say it again | say it once more | once more
    ask: why would you disagree? | what does push back mean? | tell me what you think | explain why | tell me why I'm wrong
    ask which: what do most people choose? | which is the best for me? | Claude or ChatGPT?
    said: you're never wrong | a bit of both | I'm always right | don't argue too much | argue a little | I decide | we talk about it | then we talk | push back a little | fight for it
    said: my wife always disagrees with me | tell me a story | say it politely | you're wrong | a little pushback is fine | leave it to me | we discuss it | give me a hint
    said: I want your opinion | come along
    nothing: a bit | go
  `,
  hear: `
    half: I type and you talk | you talk, I type | the second | read it to me | half | half and half | Please, I type, you talk
    here: I prefer talking | I'd rather talk | no, voice | voice only | I'd like both | we talk | the one where we both talk
    here 0.7: we talk, because typing is slow
    openai: through openai | via chatgpt | through chatgpt | chatgpt | with chatgpt | through OpenAI | use OpenAI
    text: I'm deaf | I prefer writing | I'd rather type | the one with text | voice, no, text | I type | the last one
    text 0.7: only text, because I work in an office | text because my colleagues would hear me
    show openai: can I use chatgpt? | chatgpt is better | at work I use chatgpt | OpenAI is better at this
    show openai 0.7: I have ChatGPT Plus
    many hear=here manner=10: we talk, and keep it short
    many hear=text light=night: only text, and make it dark
    decide: you decide | both are fine
    keep: the same as now | like this | keep it like this
    no: no
    yes: yes | okay
    deaf: don't listen | microphone off
    later: I don't know
    listen: listen
    quiet: no sound | mute | be quiet
    shorter: you talk too much
    ask: can we talk about it? | how good are your ears? | what type of voice? | is it private to talk? | what did you say about chatgpt
    ask cost: does through chatgpt cost anything?
    ask download: how big is the download?
    ask listen: can you hear me? | do you hear me?
    ask safe: does my voice go to openai? | does it all stay here? | is it private? | does it leave my computer? | what does chatgpt hear?
    ask which: what's the difference? | is chatgpt better? | what do you recommend?
    said: I talk too much | not chatgpt | I can't talk at work | my colleagues would hear me | I'd rather not talk | I live here | I type slowly | I type all day long
    said: the text is too small | half an hour | openai is evil | whatever is private | write me an email | I speak, you type | I read faster than you talk | mostly text
    said: when I'm alone we can talk | I have headphones | as we do now | I have an accent
    said praise: I like your voice
    nothing: I hear you | here you go | I'm here | come here | both of us
  `,
  wake: `
    no 0.7: not today, because I'm tired
    no: later | not now | لاحقا | let her sleep | not today | no | let it sleep
    yes: send it | yes send it | wake up | okay | now | yes | um, yes, send it
    ask: who sleeps?
    ask safe: what goes out?
    said: sleep well
    said hello: good morning | good night
    yes 0.7: will you send it?
  `,
  open: `
    now: now | let's do it now | the first one
    no: no
    yes: yes | okay | go on | let's do it
    hush: enough
    later: another day | later | not now | tomorrow | some other time | another time | not today
    repeat: all of them
    ask: which ones are open? | how many?
    ask which: which ones?
    said: I'm tired | that's enough for today
  `,
};
