// What people say when she asks what she should think with, while a program or a key is still missing, about the limit,
// over the paper that needs their hand, and to her first own question. The notation is explained in asked.ts.

import type { Table } from "./asked";

export const ENGINE: Table = {
  engine: `
    chatgpt: chatgpt instead of claude | change claude to chatgpt | ChatGPT, not Claude | الثاني | option b
    chatgpt 0.7: wait, the second one | I have ChatGPT Plus | claude... no wait... chatgpt | chatgpt, I already pay for it | chatgpt because I have a subscription
    claude: claude of course | no, claude | hello, I'd like claude please | Claude | it's claude then
    claude 0.7: first claude, later chatgpt | claude now, chatgpt later | claude today, maybe chatgpt tomorrow | I'll take claude, it's free | I don't care, claude
    key: I have a key | a key from openai | an anthropic key | openai key | no, a key
    local: run it locally | my computer | the private one | run it on this computer | the one on this computer
    local 0.7: this computer, because it's private | this computer because nothing leaves it
    show chatgpt: can you use chatgpt? | could you use chatgpt please | can we try chatgpt? | what about chatgpt? | maybe chatgpt, I'm not sure
    show chatgpt 0.5: chat
    show chatgpt 0.7: I pay for chatgpt already | I use chatgpt every day | I normally use chatgpt
    show claude: we use claude at work | claude is already on this computer | I already have claude on this computer | can I use claude? | why not claude?
    show claude 0.5: okay | ok | cloud | claud
    show claude 0.7: I already pay for claude | I'm paying for claude already | I like claude | I love claude | I don't mind claude
    show key 0.5: A king.
    show local: how about this computer? | what about something on my own machine | my data should stay on my computer
    show local 0.7: I want nothing to leave this computer | whichever is private | the one that doesn't send anything | everything should stay on this computer
    show local 0.7: nothing should leave this computer | something private
    many engine=claude light=night: claude and make it dark
    many engine=claude manner=10: claude, and keep it short | use claude and keep it short
    many light=night: make it dark
    fix name Claude: my name is claude | call me claude
    fix name Radim: no, it's Radim | my name is Radim | actually my name is Radim | call me Radim | change my name to Radim
    fix name خالد: اسمي خالد
    fix wish a new garden: my wish is a new garden
    fix wish the garden: I meant the garden | no I meant the garden
    decide: whatever is best | the one you suggested | claude or chatgpt, you decide | the best one | you choose
    keep: yes, start with that | that one | that's it
    next: the next one
    no: the first one is wrong | claude? no | claude? no thanks | claude, no thanks | I don't have claude
    yes: yes | sounds good | نعم | why not | do it
    back: go back | back | رجوع | ارجعي
    go name: that's not my name | change my name
    go wish: go back to my wish
    hush: stop
    later: can I do this later? | nothing | I don't know | لا أعرف | I'm not sure because I don't know them
    repeat: both | all of them
    skip: skip | التالي | تخطي | can I skip this? | next
    wait: let me check if I have claude | hold on, I'm looking for my password | give me five minutes | give me two more minutes | wait
    ask: is this computer good enough? | is there something that stays here? | can dogs eat chocolate? | can my computer do that?
    ask local: do you support mistral?
    ask access: does it know my password? | do you know my password? | do I need to log in? | will you have access to my files? | how do I sign in?
    ask change: can I switch later? | can I change it later? | can I change my mind? | what if I change my mind? | is this forever?
    ask chatgpt: tell me more about chatgpt | chatgpt? | aren't you chatgpt? | so you're chatgpt?
    ask claude: tell me about claude | never heard of claude | I'd like to know more about claude | tell me something about claude | tell me a bit more about claude
    ask claude: I've never used claude
    ask cost: is claude free? | I don't want to pay | the cheapest | the free one | do I have to pay? | that's too expensive | nothing that costs money | something free
    ask cost: I can't afford that | I don't want to spend money
    ask download: what gets downloaded? | how many gigabytes? | what do you download? | how big is the download? | do I need to install something?
    ask forget: what do you remember? | will you remember this? | can you forget me? | how do I delete this? | how do I uninstall you?
    ask key: what's a key? | where do I get a key? | how do I get a key? | what's an API key? | where do I find my key?
    ask language: do you speak czech? | can we speak german? | what languages do you speak?
    ask listen: is my voice stored? | do you keep recordings? | do you record me? | when do you listen? | can you hear other people?
    ask long: must I choose? | do I need one? | do I have to? | how many questions are there? | is this going to take long?
    ask loud: can you speak louder?
    ask offline: does it work offline? | is it local? | does it work without internet? | does this work offline? | do I need the internet?
    ask open: are you from google? | are you made by anthropic? | who made you? | who is behind this? | are you open source?
    ask real: are you a person? | are you human? | are you a robot? | am I talking to a real person? | do you have feelings?
    ask safe: can someone hack you? | can openai read this? | does everything stay on this computer? | does it stay here? | does claude read my notes?
    ask see: what can you see? | can you see my screen? | do you see me? | can you read my emails? | can you delete my files?
    ask trust: do you make mistakes? | what if you make a mistake? | why should I trust you? | can I trust you? | is this legit?
    ask twin: what is a twin? | what does a twin do?
    ask what: what can you do? | what can you help me with? | what are you good for? | how do you work? | what happens next?
    ask which: claude or chatgpt? | which one is faster? | compare claude and chatgpt | which would you take? | what do most people take?
    ask who: who are you? | what are you? | what is athena? | what's your name? | who is speaking?
    ask why: why claude? | what do I have to do? | what should I do? | what's a mind? | can't you think by yourself?
    said: I already have one | claude or something | I have claude but it expired | claude no chatgpt | no thanks, claude | my key is on my other computer | a key question
    said: my computer is new | chatgpt, no thanks | I use chatgpt for cooking | I don't use chatgpt | feel free | claude or chatgpt | sing something | I have an api key somewhere
    said: download it | nothing american | both claude and chatgpt | I'm offline | I'm team chatgpt
    said hello: hey claude | hello claude | hi chatgpt | is anybody there?
    said thanks: thanks claude
  `,
  claudeWaits: `
    chatgpt: ChatGPT | use chatgpt instead | chatgpt then | I have chatgpt | not claude, chatgpt | no, chatgpt | chatgpt, not claude
    key: a key | I have a key | I'd rather use a key
    local: this computer | run it on this computer | use this computer instead | then this computer
    there: I'm in | I'm logged in | done | it's done | it's on this computer | I signed in to chatgpt | on this computer
    show chatgpt: what about chatgpt? | can I use chatgpt instead?
    many engine=chatgpt light=night: use chatgpt and make it dark
    many light=night: make it dark
    fix name Radim: my name is Radim
    decide: you choose | whatever
    no: I don't have that | no | I don't have claude | I don't have a claude subscription | I don't have a subscription | I don't have an account | I don't have it
    yes: yes | okay
    back: take another one | another one | go back | anything else | go back to the engines | a different one | I want another engine
    hush: stop
    later: later | I give up | never mind | not now
    repeat: I'm not logged in | claude | Claude | take claude | it's not on this computer | claude is not installed | it isn't installed
    skip: skip | next
    wait: not yet | wait | almost done | nearly there | hold on | give me a minute | still installing
    ask: is it ready? | is it on this computer?
    ask server: what is ollama? | what is a model server
    ask access: why do I need to sign in? | do you need my password? | does it know my password?
    ask claude: is claude ready? | what is claude?
    ask cost: what does it cost? | is it free?
    ask how: I can't find it | it says error | how do I sign in to claude? | what do I do now? | can you do that for me?
    ask long: how long does it take?
    ask safe: is it safe?
    ask which: which one is better?
    ask why: why claude?
    said: the second one | the last one | claude is not on this computer
    nothing: the first one | got it
  `,
  chatgptWaits: `
    claude: claude | use claude | claude instead | I have claude | anthropic
    there: I'm signed in to chatgpt | chatgpt is ready
    no: I don't have chatgpt
    repeat: chatgpt | openai
    ask how: chatgpt doesn't work
  `,
  localWaits: `
    claude: claude
    there: it's running | the server is running | ollama is running | I installed ollama | the model server is running | it's on this computer | on this computer
    no: I don't want a local model
    repeat: this computer | ollama | ollama is not running
    wait: it's downloading
    said: there's no ollama here
  `,
  whoseKey: `
    anthropic: anthropic | claude | from anthropic | the first | the first one | it's a claude key | it's from anthropic
    openai: openai | chatgpt | the second | it's from openai | the one I use for chatgpt | the one from openai
    no: neither
    back: I don't have one | I don't have a key | another one | another engine | I don't have any
    later: I don't know
    repeat: both
    ask claude: what is anthropic?
    ask key: how do I get one? | where do I find it? | what is a key?
    ask which: which one is better?
    said: mine | it's mine | my own | google
  `,
  keyWaits: `
    chatgpt: chatgpt
    claude: claude | no key, just claude | then claude
    local: this computer
    keep: keep it
    no: no | I don't have a key | no key | I have no key
    yes: yes | okay
    back: back | another one | something else
    later: later
    repeat: a key | it's a claude key | the key is from claude | my key is on this computer | I have the key on this computer | it's from claude | from openai
    skip: next
    wait: not yet | let me find it
    ask key: where do I find it? | what is a key? | how do I get a key? | what do I do? | I lost my key
    said: done | ready | use the one that's there | use claude without a key | I pasted it | I'll paste it | paste | it's in my clipboard
    nothing: the first one
  `,
  cap: `
    1: one dollar
    10: the second one | not more than ten | at most ten
    10 0.7: ten because I'm poor
    100: a hundred
    12: twelve | $12
    15: at most fifteen | 15 | 15 euros
    150: one hundred and fifty
    2: two dollars
    20: ten, no, twenty | twenty per month | twenty is fine | twenty is enough | 20 | twenty dollars | twenty please
    20 0.7: twenty, because that's enough for me
    21: twenty one
    30: not more than 30
    35: 35 | thirty five | thirty five dollars
    5: the lowest | as little as possible | I'll take the smallest | five | the cheapest | the least | the smallest
    50: the highest | the biggest
    500: five hundred
    decide: you decide | the recommended one | 5 or 10, I don't mind
    keep: leave it as it is
    no: no
    yes: yes | okay
    later: nothing | later
    wait: give me five minutes
    ask: is 20 enough? | how much is normal? | what happens at ten?
    ask cost: I don't want to pay anything | that's too expensive
    ask which: how much do most people take? | what do you recommend?
    said: twenty is too much | in ten minutes | ten people | five questions | five more minutes | the middle one | twenty a week | ten a day | that's the least of my worries
    said: not the lowest | 20 is too much | I have 20 employees | ten or twenty | no limit | unlimited | I'm 35 years old | what I have now | half of that | I'll take two | two
  `,
  paper: `
    many engine=chatgpt: use chatgpt instead
    many light=night: make it dark | yes and make it dark
    fix wish the garden: no, I meant the garden
    no: don't send | cancel | I don't want to | never | that's not true | no | no, because that's wrong
    yes: do it | I accept | sounds good to me | sign it for me | this one | send send send | sure
    back: I didn't say that | back | go back | can I change it? | I want to change it | that's not what I said
    go wish: change my wish
    hush: stop
    later: don't send it yet | not yet | later | nothing | tomorrow
    repeat: read it to me
    skip: skip it | next
    wait: give me a few minutes | wait
    ask change: can I change the text?
    ask cost: what does it cost?
    ask long: is it long?
    ask safe: who will read this? | who receives this?
    ask sent: what does it say? | is that all? | what goes out? | what exactly do you send? | what are you sending?
    ask sign: how do I sign? | where do I sign?
    ask then: what happens when I sign?
    ask without: do I have to sign?
    ask why: why | why can't you do it? | why must I sign?
    said: I can't sign | I don't have a mouse | my signature is Radim | send it to my mother | send me a copy | remove the last sentence | here is my signature | not like this
    said: change the text | Radek | my signature | with my name | in my name
    said hello: hello
    said thanks: thanks
    nothing: that's all
  `,
  failed: `
    other: another one | take another one | something else | the second one
    no: no
    yes: again | try again | yes | the first one | you decide | try once more | go on
    later: go on without | without | later | forget it | never mind
    ask why: what went wrong? | why did it fail? | what happened?
  `,
  thought: `
    fix name Radim: my name is Radim
    later: not yet | I don't know | later
    skip: skip
    ask cost: how much does it cost?
    ask why: What do you mean? | why do you ask?
    said: I meant the garden | in April, me and my partner | yes | no | the garden | about five thousand euros | the last one | use claude | you choose | because I want to
    said: the garden, because it matters
    said hello: hello
  `,
};
