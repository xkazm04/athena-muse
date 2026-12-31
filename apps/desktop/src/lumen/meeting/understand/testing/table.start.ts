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
};
