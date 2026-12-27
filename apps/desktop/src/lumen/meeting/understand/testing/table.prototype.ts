// The sentences the prototype of this meeting was checked with, and what they still mean.

import type { Table } from "./asked";

export const PROTOTYPE: Table = {
  between: `
    shorter: Hold on, can you say that in a shorter way?
    wait: Wait, stop. | Hold on a second.
    nothing: Go on. | Okay, go on. | Mm-hm. | Yeah. | Okay. | Right.
  `,
  name: `
    name Anna-Marie: my name is anna-marie
    name Jana: hi, i'm jana | Hi, I am Jana, nice to meet you
    name Jiří: Jiří.
    name Jirka: it's jirka
    name Jo: jo
    name JT: Call me JT
    name Kateřina: Kateřina.
    name Marek: My name is Marek. | Call me Marek.
    name May: May
    name O'neil: i am o'neil
    name Ondřej: Ondřej
    name Petra: you can call me petra please
    name Radek: I'm Radek.
    name Tom: good evening, my name is tom and you?
    name Tomáš: You can call me Tomáš.
    name Vojtěch: Vojtěch
    name Will: Will
    name Zdeněk: Zdeněk
    name Žofie: Žofie
    no: No.
    later: later | i do not want to tell you
    ask safe: is my data safe?
    ask trust: i don't trust you
    ask who: who are you?
    said: i am really not a fan of all these questions
    said hello: hello | hi | athena
    nothing: um | my name | my name is | i'm | call me | you can call me | people call me | the name
  `,
  nameRight: `
    fix name Marek: It's Marek with a k
    fix name Radim: No, it's Radim. | No, Radim | Radim
    no: No. | not quite | with a k
    yes: Yes. | Yes, that's right.
  `,
  wish: `
    flat: the second one
    japan: the japan one | two weeks in japan
    wish [flat] Selling my house: sell my house
    wish [flat] Selling the flat: I want to sell the flat, and then we can talk about the wedding.
    wish [japan] Booking a flight to Japan: book a flight to Japan
    wish [japan] Two weeks in Japan in April: I'd like to plan two weeks in Japan in April.
    wish [wedding] My sister is getting married in June: So the thing is, my sister is getting married in June, and I'm supposed to help her with everything, and I have no idea where to begin, so maybe you could help me with that.
    wish [wedding] Speech for my sister's wedding: a speech for my sister's wedding
    wish Big birthday for my mother in June: I'm organizing a big birthday for my mother in June.
    wish Moving to Berlin this summer: can we move to Berlin this summer?
    wish Renovating the bathroom: renovate the bathroom before my parents visit
    wish? [flat] Selling my house: How do I sell my house?
    decide: you choose
    later: not sure | i don't know
    ask cost: How much does this cost?
    ask long: How long does this take?
    ask safe: Is it safe?
    ask trust: I don't trust you
    ask what: what can you do?
  `,
  engine: `
    chatgpt: chatgpt please | No, I meant ChatGPT.
    claude: Claude. | Let's start with Claude.
    many engine=claude manner=00 light=night: Use Claude, keep it short and plain, and make it dark | Use Claude with my plan, keep it short and plain, and make it dark.
    no: no | I don't have any of these | i have no subscription
    ask key: what is a key?
    ask which: which one is better?
  `,
  cap: `
    20: twenty
    35: $35
  `,
  paper: `
    no: don't send it | no, don't
    yes: yes, send it | Yes.
    ask: what colour is the sky?
    ask access: do you have my password?
  `,
  pace: `
    auto: you choose
    ask: Ask me.
  `,
  voice: `
    show bf_emma: Let me hear Emma.
    later: Later.
  `,
  voiceOfEmma: `
    af_bella: I'd like the second voice better.
    keep: This one.
  `,
  light: `
    dusk: dusk | Make it dusk, please.
    deaf: Stop listening.
    go voice: Can we go back to the voice?
    quiet: please be quiet
    repeat: Say that again.
    shorter: Can you make that shorter?
    ask: what is the meaning of life? | What do you think about that? | Is it going to rain tomorrow? | What should we not miss in Kyoto?
    ask candid: Will you argue with me when I'm wrong?
    ask cost: how much does it cost?
    ask listen: are you listening to me all the time?
    ask safe: Is it safe for my data?
    ask trust: Why should I trust you with my mail?
    ask why: why
    said: I usually work late at night. | qwerty asdf
    said hello: hello
  `,
  form: `
    flock: the flocks
    stone: I'll take the stone
    show breath: the smoke | and the smoking | And the smoke?
    show first: the last one
    show glass: number two
    show narrator: let's see the hooded one | the narrators
    show starlight 0.7: I think starlight could be nice
    show stone: show me the statue | can I see the stones | Can I see the one made of stone?
    all: show me all of them
    decide: you choose
    keep: i like this one | this one
    next: next | i don't like this one | not the birds
    later: later
    ask: is the stone heavy?
    ask why: why?
  `,
  formOfStone: `
    show flock: back to the birds
  `,
  manner: `
    show 21: kinder | A little kinder, please.
    keep: That sounds right.
  `,
  candour: `
    once: Say it straight. | the second one
    many candour=once form=starlight: say it once, and I want you to look like starlight
    decide: you choose
    back: back
  `,
  hear: `
    text: i will type
    later: later
  `,
  twin: `
    gmail: Gmail.
    slack: slack
    no: Not now.
    skip: Skip the twin for now.
  `,
};
