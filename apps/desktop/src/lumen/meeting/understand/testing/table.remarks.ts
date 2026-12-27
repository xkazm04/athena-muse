// What people say about how things are: praise, complaints, stories, and words that belong to another question. Nearly
// all of it names something that could be chosen, and hardly anything of it chooses. What changes something without being
// asked about again ("many", "go") has to be asked for. The notation is explained in asked.ts.

import type { Table } from "./asked";

export const REMARKS: Table = {
  candour: `
    along: you never argue | don't argue | don't challenge me | just do it
    ask: why is it dark? | is that an American accent?
    ask claude: do you use Claude? | are you using Claude? | is Claude running? | I want to know what Claude is
    ask loud: your voice is too quiet | your voice is too loud
    back: I changed my mind
    decide: do it for me
    go voice: your voice is too warm | your voice is too low | your voice is too deep | your voice is too bright | a female voice | I'd like a man's voice | a male voice please
    go voice: use the female voice | I prefer a British accent | can you have a British accent? | use a British voice | a woman's voice | take the American voice
    go voice: your voice is too American | your voice is too high | another voice please | I don't like the American accent | not a male voice | anything but a male voice
    go voice: talk like a man | I'd like the second voice better
    keep: stay as you are | keep it as it is | keep it like this
    listen: I want to talk | I'd like to talk to you
    many engine=chatgpt: use OpenAI | I'd rather use ChatGPT | let's switch to ChatGPT
    many engine=claude: this time use Claude | I'll use Claude | we can use Claude | I'm going with Claude | I want Claude | give me Claude
    many engine=key: use my key
    many engine=local: use the local one | please use what is on this computer
    many form=flock: be the birds | look like a bird | you should be the birds | you can be the birds | I want you to be the birds
    many hear=half: I type, you talk | you talk and I type
    many light=day: make it bright | make it light
    many light=night: make it dark | use the dark one | it should be dark | it has to be dark | I think it should be dark | I'd like the dark one | the light should be darker
    many light=night: can you make it dark? | could we make it a bit darker?
    many manner=10: your answers are too long | your sentences are too long | I like short answers
    many manner=12: your answers are too short
    many voice=am_michael: I would like you to speak like Michael
    many voice=bf_emma: talk like Emma | the voice of Emma | I'd like Emma's voice
    many voice=bm_george: a man with a British accent | a deeper voice | could you have a deeper voice?
    nothing: stay with me
    once: be honest | tell me the truth | you tell me once | someone should tell me when I'm wrong
    push: everybody should push back | you push back | you should push back | I need someone who pushes back | convince me
    said: it's too dark | it is too dark here | the page is too dark | the screen is too dark | make it less dark | make it not so dark | it's dark outside | I like it dark
    said: I like the dark | it was dark | the screen is dark | don't make it dark | please don't turn it dark | it's too bright | it's too bright for me | your light is too bright
    said: the light is too dark | the background is too dark | I like the light | I like the dark background | I like the dark colours | stop being the birds | you look like a bird
    said: you look like glass | you look like a ghost | you look like the sky | I like you as the birds | you were better as glass | I don't like you as glass | I liked you as the birds
    said: I liked the birds more | your form is too cold | your shape is too much like glass | you look too much like a statue | you sound like Emma | you sound like a robot
    said: you sound like Michael | you sound British | you sound too British | you sound like a man | you sound warm | your voice is warm | your voice is deep | I know an Emma
    said: my wife is Emma | my voice is deep | use Emma's name | my friend uses Claude | everyone uses ChatGPT | I use Claude at work | I used Claude before | I stopped using Claude
    said: I use ChatGPT for work, too | we use Slack at work | I don't use Claude | without Claude | not with Claude | anything but Claude | I like Claude | I like ChatGPT better than you
    said: I think Claude is great | I work with ChatGPT every day | Claude is too expensive | ChatGPT is running | my son wants to use ChatGPT | you talk too fast
    said: be careful | be yourself | be there at eight | keep it a secret | keep it simple | keep it private | that was short | that was too short | your answers are short
    said: I like it short | I write short sentences | I talk a lot | I like to talk | you talk and I listen | you talk to me | only text messages | it's only text | I only write texts
    said: you argue a lot | I argue a lot | I argue with my wife | stop arguing | I tell the truth | I like honesty | honest people are rare | my boss always pushes back
    said: nobody pushes back here | I like the female voice | I like your American accent | your voice sounds American | become an animal | use my subscription | your voice is too fast
    said: your voice is annoying | keep the female voice | my voice is too deep | I have a deep voice | give me the deep one | my wife never pushes back
    said: people never tell me when I'm wrong | I like it when you push back | don't try to convince me | you don't have to convince me | no need to convince me
    said praise: the light is nice | I like your form | I like your voice
    shorter: you talk too much | be quick
    said thanks: you're very kind | you are too kind
    show push 0.7: I like people who push back
    yes: do it | let's do it | ok do it
  `,
  wish: `
    ask claude: do you use Claude? | are you using Claude? | is Claude running? | I want to know what Claude is
    listen: I want to talk
    said: I like it dark | your light is too bright | you look like a bird | you look like glass | you look like a ghost | you look like the sky | I like you as the birds
    said: you were better as glass | I don't like you as glass | your form is too cold | your shape is too much like glass | you look too much like a statue | you sound like Emma
    said: you sound like a robot | you sound like Michael | you sound British | you sound too British | you sound like a man | you sound warm | your voice is warm | your voice is too warm
    said: your voice is too low | your voice is deep | your voice is too deep | your voice is too bright | you talk too fast | your answers are too short | your answers are short
    said: your answers are too long | your sentences are too long | I like it short | you talk and I listen | you talk to me | you argue a lot | you never argue | you know, the garden
    said: your questions are strange
    said praise: I like your form
    said thanks: you are too kind
    shorter: you talk too much
    wish [wedding] Your job is to plan my wedding: your job is to plan my wedding
    wish Anything but Claude: anything but Claude
    wish Background is too dark: the background is too dark
    wish Calling my mother: you should remind me to call my mother
    wish ChatGPT better than you: I like ChatGPT better than you
    wish ChatGPT is running: ChatGPT is running
    wish Claude: I like Claude
    wish Claude is great: I think Claude is great
    wish Claude is too expensive: Claude is too expensive
    wish Dark background: I like the dark background
    wish Dark colours: I like the dark colours
    wish Don't make it dark: don't make it dark
    wish Don't turn it dark: please don't turn it dark
    wish Everyone uses ChatGPT: everyone uses ChatGPT
    wish Honesty: I like honesty
    wish I argue a lot: I argue a lot
    wish I argue with my wife: I argue with my wife
    wish I don't use Claude: I don't use Claude
    wish I know an Emma: I know an Emma
    wish I liked the birds more: I liked the birds more
    wish I liked you as the birds: I liked you as the birds
    wish I only write texts: I only write texts
    wish I stopped using Claude: I stopped using Claude
    wish I talk a lot: I talk a lot
    wish I tell the truth: I tell the truth
    wish I use ChatGPT for work, too: I use ChatGPT for work, too
    wish I use Claude at work: I use Claude at work
    wish I used Claude before: I used Claude before
    wish I work with ChatGPT every day: I work with ChatGPT every day
    wish I write short sentences: I write short sentences
    wish It is too dark here: it is too dark here
    wish It was dark: it was dark
    wish It's dark outside: it's dark outside
    wish It's too bright: it's too bright
    wish It's too bright for me: it's too bright for me
    wish It's too dark: it's too dark
    wish Kitchen is leaking: the kitchen is leaking
    wish Light is too dark: the light is too dark
    wish Making it less dark: make it less dark
    wish Making it not so dark: make it not so dark
    wish Male voice: a male voice
    wish My boss always pushes back: my boss always pushes back
    wish My friend uses Claude: my friend uses Claude
    wish My garden is a mess: my garden is a mess
    wish My mother is ill: my mother is ill
    wish My son wants to use ChatGPT: my son wants to use ChatGPT
    wish My trip: you could plan my trip
    wish My voice is deep: my voice is deep
    wish My wife is Emma: my wife is Emma
    wish Not with Claude: not with Claude
    wish Page is too dark: the page is too dark
    wish Screen is dark: the screen is dark
    wish Screen is too dark: the screen is too dark
    wish Short answers: I like short answers
    wish Talking: I like to talk
    wish The dark: I like the dark
    wish The garden: you can help with the garden
    wish The light: I like the light
    wish Use a male voice: use a male voice
    wish Without Claude: without Claude
    wish You help me with my taxes: you help me with my taxes
    wish? Why is it dark: why is it dark?
  `,
  form: `
    ask: why is it dark?
    ask change: can I change my mind later? | can I change my mind?
    back: I changed my mind
    flock: no, a bird
    go engine: another mind
    go voice: your voice is too warm | your voice is too low | your voice is too deep | your voice is too bright | change to a male voice | speak with a British accent | the second voice
    many manner=21: make it warm
    many voice=bf_emma: use Emma's voice
    said: it's too dark | it is too dark here | the page is too dark | the screen is too dark | make it less dark | make it not so dark | it's dark outside | I like it dark
    said: I like the dark | it was dark | the screen is dark | don't make it dark | please don't turn it dark | your light is too bright | the light is too dark
    said: the background is too dark | I like the light | I like the dark background | I like the dark colours | stop being the birds | you look like a bird | you look like glass
    said: you look like a ghost | you look like the sky | I don't like you as glass | your form is too cold | your shape is too much like glass | you look too much like a statue
    said: you sound like Emma | you sound like a robot | you sound like Michael | you sound British | you sound too British | you sound like a man | you sound warm | your voice is warm
    said: your voice is deep | my voice is deep | I like the British voice | I've changed my mind about the engine | change your mind | keep the female voice | no, three
    said praise: the light is nice | I like you as the birds | I liked you as the birds | I liked the birds more | I like your form
    show glass 0.7: you were better as glass
    show narrator: no. 3 | number three | the third form
  `,
  engine: `
    ask claude: do you use Claude? | are you using Claude? | is Claude running? | I want to know what Claude is
    ask cost: Claude is too expensive
    claude: I think Claude is great
    local: keep it on this computer
    no: I don't use Claude | without Claude | not with Claude | anything but Claude
    said: my friend uses Claude | everyone uses ChatGPT | I used Claude before | I stopped using Claude | we use Slack at work | I like ChatGPT better than you
    said: my son wants to use ChatGPT | I'd prefer a woman's voice | keep my voice on this computer
    show chatgpt: I use ChatGPT for work, too | ChatGPT is running
    show chatgpt 0.7: I work with ChatGPT every day
    show claude: I use Claude at work
    show claude 0.7: I like Claude
  `,
  cap: `
    10: the second one
    2: two dollars
    5: five
    said: I'll take two | the first two | three | two
  `,
  ears: `
    ask why: why not
    no: option b
    nothing: a
    quiet: no, voice
    said: I'm in a library, no one may hear me | b | no one | no one listens to me | no one should listen to me | no problem | no two people are the same | no, a message | no, a phone
    said: no. 1 | not typing
    wait: no, one moment
    yes: no, I'll talk | number one | option a
  `,
  habits: `
    h2: remove the second one please
    said: in short sentences | short sentences please | the second one, please
  `,
  hear: `
    here: on this computer
    openai: ChatGPT | I prefer OpenAI | through OpenAI | use OpenAI
    said: I want to talk through OpenAI | it's already on this computer
    show openai: OpenAI is better at this | at work I use chatgpt
    show openai 0.7: I have ChatGPT Plus
  `,
  light: `
    go voice: the second voice
    many manner=21: make it warm
    said: it gets dark | it's getting dark | it's getting late | make it brown | no one
  `,
  name: `
    name Al: call me Al
    name Art: Art
    name Bill: Bill
    name Chance: Chance
    name Drew: Drew
    name Earnest: Earnest
    name Faith: Faith
    name Frank: Frank
    name Grace: Grace
    name Guy: Guy
    name Hope: Hope
    name Jack: Jack
    name June: June
    name Mark: Mark
    name Pat: Pat
    name Penny: Penny
    name Ray: Ray
    name Rich: Rich
    name Rose: Rose
    name Sky: Sky
    name Sue: Sue
    name Summer: Summer
    name Will: Will
    name Wren: Wren
    nothing: Read | Tell
    said: Talk like Emma | sing
  `,
  pace: `
    said: the first and the third are right
  `,
  twin: `
    ask: is it a female voice?
    go voice: I'd like a man's voice | a female voice
    said: I like the female voice | I'm female | black | female | look out | the black one
    said praise: I like your voice
    show gmail 0.5: jamail
    show slack 0.5: slacking
  `,
  voice: `
    ask loud: could you lower your voice? | lower your voice | raise your voice | speak more quietly
    said: make it brown
    show af_bella: the second voice
    show af_heart 0.7: the first voice was better
    show bm_george: a lower voice | low voice please
  `,
  wake: `
    yes 0.7: will you send it?
  `,
};
