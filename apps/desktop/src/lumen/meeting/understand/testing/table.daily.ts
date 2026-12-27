// What people say to the questions about every day: how many questions, how she disagrees, how they talk with each other,
// and the twin. The notation is explained in asked.ts.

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
  twin: `
    gmail: gmail | g mail | my gmail | from my gmail | take gmail | only gmail | yes, from gmail
    gmail 0.7: copy, no, google | gmail because that's where I write
    no 0.7: not now, because I'm in a hurry
    outlook: outlook
    outlook 0.7: not gmail, outlook
    paste: paste | I'll paste a few | I'll paste some | I paste something | the first one | I could paste something | yes, I'll paste some
    slack: slack please | no, slack
    show gmail: my emails | read my emails | will you read all my emails? | I have a gmail account | mail | my mails | you can read my mails
    show outlook: I use outlook at work
    decide: you choose
    no: no | no thanks | not now | the last one | none of these | never | don't
    yes: okay | yes | sure | sure, why not | sounds good | good idea | great, do it
    later: another day | maybe later | later | not today | some other day | tomorrow maybe | I'll do it later
    skip: skip | skip it | next
    ask: do you send emails? | what does it learn from? | can you learn from my book? | can I just write something? | paste what?
    ask safe: are my emails sent to claude? | is it safe? | does it leave my computer? | is gmail safe? | will google see it?
    ask see: which emails do you read? | do you read all of them?
    ask trust: that's a bit creepy | that's creepy | I don't trust that
    ask twin: what's a twin | what is a twin?
    ask safe: what do you do with it?
    ask paste: what should I paste?
    ask why: why do you need a twin? | why would I do that?
    said: I don't have gmail | go on | continue | I get too many emails | I have gmail but I don't want you to read it | don't read my emails | I have a twin | from whatsapp | female
    said: my texts | my website | I never write emails | I have an account | anything but gmail | sent mails | I'll write something now | I can't copy it
    said: I don't want you to write like me | write like yourself | cut me some slack
    said praise: cool
  `,
  twinAlone: `
    account: my mailbox | mailbox | gmail | email | my account
    paste: paste
    no: not now
  `,
  pasting: `
    yes: ok
    back: back
    later: I have nothing | later
    skip: skip
    ask: what do you want?
    ask paste: how much do you need?
    said: Hello, my name is Tom Novak and I would like to ask you about the flat in Prague, please call me tomorrow. | done
    said: Hi Tom, thanks for the numbers. I will look at them on Monday. Cheers, R. | dear mr novak, please find attached the invoice
    nothing: here you go | that's all
  `,
  habits: `
    h1: the first one is wrong | the first one isn't me | the first one is not me | I don't write short sentences | short sentences | only the first one is wrong
    h1: the first one is wrong, because I write long sentences
    h2: the second one is wrong | not the second one | no greeting is wrong | delete the second one | the second one | the second one isn't true | no, the second one
    h2: that's me, except the second one | the second is wrong, the rest is right
    h3: the last one
    right: that's me | that's right
    show h1: short sentences?
    many light=night: make it dark
    many manner=10: keep it short
    many twin=h1 light=night: short sentences and make it dark
    no: that's not me | no | that's wrong | none of them | not at all
    yes: yes | go on
    repeat: all of them
    skip: next
    ask: how do you know?
    said: the first one is right | the first one is me | yes, the first one | only the first one | keep the first one | I like the first one | the first and the third are right
    said: I do greet people | I never say cheers | almost | just the first one | only the first one is right | Let's take short sentences | keep the short sentences
    said: I like short sentences | I talk in short sentences | short sentences please | the second one, please | in short sentences
    said praise: funny
  `,
  draft: `
    short: shorter | make it shorter | a bit shorter | too long | keep it short
    short 0.7: shorter, because I'm lazy
    warm: warmer | a little warmer | too formal | less formal | too cold | be warmer
    keep: I like it
    next: another one
    no: that's not me | I'd never write that | I don't write like that | no | not at all | don't send it | no, because I'm never that polite
    yes: that's me | yes | yes that's me | sounds like me | perfect | the first one | it's fine
    back: back
    later: later
    repeat: again | try again
    skip: skip
    ask safe: will you send it?
    said: I would never say cheers | almost | send it | shorter and warmer | say hello instead of hi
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
