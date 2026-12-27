// What people say while she introduces herself, when she asks for the microphone and for their name, and what they want
// off their mind. The notation is explained in asked.ts.

import type { Table } from "./asked";

export const START: Table = {
  hello: `
    many light=night: make it dark
    fix name Radim: my name is Radim | I'm Radim
    back: go back | back
    deaf: don't listen
    hush: stop
    listen: listen
    quiet: be quiet | shut up
    repeat: huh? | what? | say that again
    shorter: I'm in a hurry | get to the point | I have no time
    skip: I'm bored | next | skip | skip the intro | I know | yes I know | can I skip this?
    wait: wait | one second
    ask cost: does it cost anything?
    ask listen: is this recorded?
    ask long: how long does this take?
    ask loud: louder | I can't hear you
    ask open: who made you?
    ask real: are you real?
    ask trust: that's creepy | I don't trust you
    ask what: what is this?
    ask who: who are you? | what are you?
    ask why: tell me more
    said: Radim | the second one | I want to sell my house
    said hello: hi | hello
    said praise: wow | nice voice | you're beautiful | that's funny
    nothing: uh huh | yes | no | go on | later
  `,
  between: `
    many engine=chatgpt: use chatgpt instead
    many manner=10: can you be shorter? | keep it short
    fix name Radim: it's Radim, not Radik | no, it's Radim
    fix wish a garden: my wish is a garden
    next: change the voice
    deaf: stop listening
    go name: that's not my name | go back to the name
    repeat: what did you say?
    shorter: too long
    skip: next | what's next? | I'm bored | this is boring | I know, next | got it, next | yeah, I know, move on | sure, skip
    nothing: go on | yes, go on | fine, continue
    ask: is that true?
    ask cost: how much is it?
    ask long: how many more questions?
    ask why: what does that mean? | why?
    said: Emma | the birds | I meant the garden | the first one please | sorry, I was on the phone | I wasn't talking to you | mum, close the door | he's coming at five
    said praise: nice | you're funny
    said thanks: thank you
    nothing: yes | great | hmm | right | why not
  `,
  ears: `
    later: idk
    no 0.7: talk... no wait, type | I'll type because my baby sleeps
    fix name Radek: I'm Radek
    no: I'd rather type | later | I don't have a microphone | you may not | لاحقا | ليس الآن | no | nooo | nah lol | something else
    yes: you can listen | yes | sure, go ahead | listen | I'd like to talk | استمعي | no, I'll talk | yesss | okaaay | yeahhh
    quiet: no, voice
    skip: skip the introduction | skip
    wait: no, one moment
    ask change: can I turn it off later?
    ask download: how big is the download?
    ask listen: can you hear me? | can we talk? | هل تسمعينني طوال الوقت؟ | do you listen all the time? | is this recorded?
    ask safe: who hears me? | does my voice leave this computer?
    ask trust: I don't trust you
    ask what: what is this?
    ask who: hello, who are you?
    ask why: why do you need the microphone? | why | why not
    said: I'm tired | only if it stays here | if you must | yes but not always | no, a message | no, a phone | no one | no one should listen to me | no one listens to me
    said: no two people are the same | not typing | no problem | b | no. 1 | I'm in a library, no one may hear me
    said hello: hi athena
    nothing: maybe | a
  `,
  name: `
    many light=night: make it dark
    name Al: call me Al
    name Alexander the Great: Alexander the Great
    name An Nguyen: An Nguyen
    name Anne Marie: Anne Marie
    name Art: Art
    name Asdfghjkl: asdfghjkl
    name Athena: My name is Athena
    name Batman: I'm Batman
    name Bill: Bill
    name Bob: they call me Bob
    name Chance: Chance
    name Chris: Christopher, but Chris is fine
    name Claude: Claude
    name Jana: Uhm, Jana | ehm Jana
    name Robert: don't call me Bob, call me Robert
    name d'Artagnan: d'Artagnan
    name Doctor Novak: Doctor Novak
    name Dr. Smith: Dr. Smith
    name Drew: Drew
    name Dusk: Dusk
    name Earnest: Earnest
    name Emma: Emma
    name Faith: Faith
    name Frank: Frank
    name Grace: Grace
    name Guy: Guy
    name Heart: Heart
    name Hope: Hope
    name Jack: Jack
    name Jan-Willem: Jan-Willem
    name Jay: you can call me Jay
    name John Smith: John Smith
    name José: me llamo José
    name Joy: Joy
    name JT: Call me JT.
    name June: June
    name Jürgen: ich heiße Jürgen
    name Ludwig van Beethoven: Ludwig van Beethoven
    name Łukasz: Łukasz
    name Maria del Carmen: Maria del Carmen
    name Mario: It's me, Mario
    name Mark: Mark
    name Mary Jane Watson: Mary Jane Watson
    name mister Novak: mister Novak
    name Mr. Novak: Mr. Novak
    name Mrs. Novak: Mrs. Novak
    name Nguyễn Văn An: Nguyễn Văn An
    name O'Brien: O'Brien
    name Page: Page
    name Pat: Pat
    name Penny: Penny
    name R. J.: R. J.
    name Radek: Radim, but everybody calls me Radek
    name Radhik: I am radhik
    name Radim: Radim is fine
    name Radim Novák: hello my name is radim novák
    name Ray: Ray
    name RD: R2D2
    name Red Car: red car
    name Rich: Rich
    name Rose: Rose
    name Sir Lancelot: Sir Lancelot
    name Sky: Sky
    name Stone: Stone
    name Sue: Sue
    name Summer: Summer
    name Test: test
    name van der Berg: van der Berg
    name Will: My name is Will
    name Wren: Wren
    name Zoé: je m'appelle Zoé
    name Δημήτρης: Δημήτρης
    name Анна: меня зовут Анна
    name יוסי: יוסי
    name خالد: اسمي خالد
    name خالد بن الوليد: خالد بن الوليد
    name سارة: أنا سارة
    name عبد الله: عبد الله
    name ليلى: ناديني ليلى
    name محمد: محمد
    name उमा: उमा
    name สมชาย: สมชาย
    name 김민수: 김민수
    name 山田太郎: 山田太郎
    spelled Marek: Marec with a k
    spelled Radek: Radek with a k
    spelled Radim: R, A, D, I, M | R-A-D-I-M | R A D I M | Radim. R-A-D-I-M.
    spelled Sara: Sarah without the h
    decide: call me whatever you like | you choose | you decide | whatever
    no: no
    yes: yes | let's go | go on
    deaf: I'll type
    later: I don't have a name | Not Sure | I'm not sure | none of your business | guess | secret | I have no name | n/a | idk
    repeat: what | pardon? | say that again
    shorter: I'm in a hurry
    skip: skip | next
    ask: what's yours? | is that important?
    ask long: do I have to?
    ask real: are you real?
    ask who: what is your name?
    ask why: why do you want to know? | why? | لماذا؟
    said: I'm sceptical | I'm cautious | The Boss | I'm tired | I'm ready | I'm a teacher | I'm hungry | I'm Czech | I'm curious | I'm joking | nice weather today | the weather is nice
    said: I want to sell my house | john and mary | We are John and Mary | the one and only Radim | mom | long story | user | Talk like Emma | don't call me Bob | nobody calls me Robert
    said hello: Athena | hi athena | nice to meet you | how are you? | hey | مرحبا
    said thanks: thanks
    nothing: I'm fine | well | it's | :) | that's a good question | hmmm
  `,
  nameRight: `
    no: that's not my name | something else | a different one
  `,
  wish: `
    flat: sell the flat | the flat
    japan: Japan | the last one | رحلة إلى اليابان
    wedding: wedding | our wedding | plan our wedding | زفافنا
    many engine=claude: use claude
    many engine=claude manner=10 light=night: use claude, keep it short and make it dark
    many light=night: make it dark
    fix name Radim: no, it's Radim | my name is Radim
    wish [flat] Our flat is for sale: our flat is for sale
    wish [flat] Putting our apartment on the market: put our apartment on the market
    wish [flat] Selling my flat: selling my flat
    wish [flat] Selling my house: I want to sell my house
    wish [flat] Selling my mother's flat: sell my mother's flat
    wish [flat] Selling the house of my parents: sell the house of my parents
    wish [flat] أبيع بيتي: أريد أن أبيع بيتي
    wish [japan] Going to Japan: I want to go to Japan
    wish [japan] Japan in April: Japan in April
    wish [japan] My trip to Japan: my trip to Japan
    wish [japan] Our honeymoon in Japan: our honeymoon in Japan
    wish [japan] Two weeks in Japan in April: two weeks in Japan in April
    wish [japan] Two weeks in Kyoto: two weeks in Kyoto
    wish [japan] السفر الى اليابان: السفر الى اليابان
    wish [wedding] Cancelling the wedding: cancel the wedding
    wish [wedding] Dress for the wedding: a dress for the wedding
    wish [wedding] Getting married: we're getting married
    wish [wedding] Getting married in June: I'm getting married in June
    wish [wedding] Helping my sister plan her wedding: help my sister plan her wedding
    wish [wedding] My brother is getting married in June: My brother is getting married in June
    wish [wedding] My daughter's wedding: plan my daughter's wedding
    wish [wedding] My sister's wedding: my sister's wedding
    wish [wedding] My sister's wedding in May: my sister's wedding in May
    wish [wedding] My sisters wedding in may: my sisters wedding in may
    wish [wedding] Our friends' wedding in Italy: our friends' wedding in Italy
    wish [wedding] Our wedding anniversary: our wedding anniversary
    wish [wedding] Speech for my brother's wedding: I need a speech for my brother's wedding
    wish [wedding] Wedding in September: a wedding in September
    wish [wedding] Wedding of my best friend: the wedding of my best friend
    wish [wedding] Your job is to plan my wedding: your job is to plan my wedding
    wish [wedding] زفاف اختي في مايو: زفاف اختي في مايو
    wish A sandwich: a sandwich
    wish All the emails I get: I'm tired of all the emails I get
    wish Bathroom: bathroom
    wish Birthday party for my son: could you plan a birthday party for my son?
    wish Building an app: build an app
    wish Building an app for my school: I want to build an app for my school
    wish Calling my mother: you should remind me to call my mother
    wish Calling my mum: remind me to call my mum
    wish Calling the dentist: call the dentist
    wish Cleaning the garage: clean the garage
    wish Dentist: dentist
    wish Everything: everything
    wish Finding a new flat: find a new flat
    wish Finding a new job: find a new job
    wish Finding out what the noise in my car is: find out what the noise in my car is
    wish Finishing my thesis by May: I need to finish my thesis by May
    wish Garage needs to be cleaned: the garage needs to be cleaned
    wish Getting the kids to school on time: getting the kids to school on time
    wish I argue with my wife: I argue with my wife
    wish I can't sleep because of my taxes: I can't sleep because of my taxes
    wish I don't want to cook every day: I don't want to cook every day
    wish I have thousands of photos and no order: I have thousands of photos and no order in them
    wish I'm a wedding photographer: I'm a wedding photographer and I need a website
    wish Importing a car from Japan: import a car from Japan
    wish Insurance: insurance
    wish Kitchen is leaking: the kitchen is leaking
    wish Learning Japanese: learn Japanese
    wish Learning Spanish: learning Spanish
    wish Learning to play the piano: learn to play the piano
    wish Looking for a new job: I'm looking for a new job
    wish Losing ten kilos: lose ten kilos
    wish Losing ten kilos before my sister's wedding: lose ten kilos before my sister's wedding
    wish Losing ten kilos before the wedding: lose ten kilos before the wedding
    wish Money: money
    wish My finances: my finances
    wish My garage is a mess: my garage is a mess
    wish My garden: my garden
    wish My garden is a mess: my garden is a mess
    wish My garden, because it's a mess: my garden, because it's a mess
    wish My mother: my mother
    wish My mother is ill: my mother is ill
    wish My startup: my startup
    wish My taxes: my taxes
    wish My thesis: my thesis
    wish My trip: you could plan my trip
    wish My work: my work
    wish New job: a new job
    wish Organising my photos: organise my photos
    wish Quitting smoking: quit smoking
    wish Renovating the bathroom: renovate the bathroom
    wish Renovating the flat: renovate the flat
    wish Saving my marriage: save my marriage
    wish Selling my house plants: sell my house plants
    wish Selling my old furniture: sell my old furniture
    wish Selling my things at home: sell my things at home
    wish Something with music: something with music
    wish Surprise for my wife: a surprise for my wife
    wish Taxes: taxes
    wish The bathroom: the bathroom
    wish The garden: the garden
    wish The kids: the kids
    wish Too much work: too much work
    wish We got engaged: we got engaged
    wish Winning the lottery: win the lottery
    wish Work: work
    wish World peace: world peace
    wish Writing a book: write a book
    wish Writing a book about my grandfather: I'm writing a book about my grandfather and I never find the time for it
    wish Writing shorter emails: write shorter emails
    wish You help me with my taxes: you help me with my taxes
    wish حديقتي: حديقتي
    wish? [flat] Selling my house: how do I sell my house?
    wish? Losing weight: how can I lose weight?
    wish? What should I cook tonight: what should I cook tonight?
    next: something else
    no: no | none of these
    yes: yes | okay
    back: go back | back
    go name: change my name
    later: nothing really | that's personal | none of your business | nothing | I don't know yet | not much really | لا أعرف | idk | nvm
    quiet: shut up
    repeat: say that again
    shorter: this is taking too long | shorter
    skip: skip
    ask cost: how much does it cost?
    ask long: how long does it take?
    ask safe: is it safe to tell you? | does this leave my computer?
    ask what: ماذا يمكنك أن تفعلي؟
    ask who: who are you?
    ask why: what do you mean by off my mind? | for example? | give me an example | what do you mean? | I don't understand
    said: I am really not a fan of all these questions | go away | I'm tired | that's a stupid question | you're annoying | leave me alone | you know, the garden
    said: your questions are strange
    said hello: hello
    said praise: you have a nice voice | you look nice | wow | this is cool
    said thanks: thanks
    nothing: haha | a lot | one of these
  `,
  wishRight: `
    fix wish my sister's wedding: no, I meant my sister's wedding
    fix wish my sister's wedding in May: no, my sister's wedding in May
    fix wish the garden: no, the garden | no, I meant the garden | I meant the garden
    wish [flat] Selling the house: sell the house
    wish [flat] Selling the house, not the flat: selling the house, not the flat
    wish [wedding] My sister's wedding in May: my sister's wedding in May
    no: almost | no | let me say it again | something else | no, something else
    yes: yes | that's it | exactly
  `,
};
