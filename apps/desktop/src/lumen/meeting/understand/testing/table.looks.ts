// What people say about how she sounds and looks: her voice, the light, her forms, and how she puts things. The notation
// is explained in asked.ts.

import type { Table } from "./asked";

export const LOOKS: Table = {
  voice: `
    af_heart: I choose heart | heart please | heart, please
    am_michael: michael please
    bf_emma: Emma please | I want emma | I'll take emma | I'll take the british woman
    bm_george: I'll take the deep one
    show af_bella: higher please | the second one | play the second one | the second voice
    show af_heart: something warmer | american english | Heart | a female voice | the women | I need a woman | take the woman
    show af_heart 0.7: the first voice was better
    show am_michael: who is michael? | I'd like a man | a man | a male voice | american man | I want to talk to a man | I'll take the man | I want the voice of a man
    show am_michael 0.7: michael, but slower
    show bf_emma: british english please | I'd like someone english | Emma | someone british | can I hear emma? | the british lady | I want an english voice
    show bf_emma 0.7: Emma because she sounds calm | Emma, because she's british
    show bm_george: low voice please | lower please | I want a deep voice | the last one | a man with a british accent | something deeper | george!
    show bm_george 0.7: what does george sound like?
    many voice=bf_emma manner=10: emma, and keep it short
    all: let's hear them | play them all | all | I'd like to hear all of them | could you play all of them?
    keep: keep your voice | this voice is fine | the one you have now | stay as you are | don't change | the same as now
    next: play one | next | play
    no: none of them
    yes: sounds good
    speak: say something
    ask: do you have a czech voice? | is heart a woman? | do you have more? | can you sing?
    ask language: can we do this in english? | can you speak czech? | do you speak arabic?
    ask listen: can you hear me? | do you listen all the time? | can you hear everything?
    ask loud: louder | I can't hear anything | lower your voice
    ask which: who has the nicest voice? | which one is the prettiest?
    said: no, it's Emma | I want to hear it in english | not a man | no men please | you sound british | my son George is asleep | not a woman | calm | I know a George
    said: they all sound the same | robot voice | I want my mother | I'm looking for a man | I choose with my heart | I don't speak english well | not american | I want a real voice
    said: I'd rather have no voice | george clooney | play the first two
    said hello: hello
    said praise: I like your voice | your voice is nice | nice voice | I love the voice | wow
  `,
  voiceOfEmma: `
    bf_emma: Emma, please | Emma | emma | I take emma | that one, emma
    bf_emma 0.7: I like Emma best | Emma is perfect | emma is fine | emma was the best
    show af_heart: the american one | american | go back to the first | play heart again | heart again
    show af_heart 0.7: the first was better | I liked heart better | I liked the first one more | not emma, heart
    show bf_emma: again | play it again | say that again | one more time | wait, play that again
    show bm_george: british
    show bm_george 0.7: I like George
    keep: I like this voice | she can stay | yes | I like this one | okay | it's okay | yes that one please
    next: too deep | no | not this one | not her | no, next | hm, next one | next, next, next
    previous: the last one was better | the previous one was better | the other one | the previous one | the one before was nicer
    back: go back
    hush: stop
    later: hmm, not sure
    ask: what's her name? | is that george? | heart or this one? | is that the only one?
    ask who: who is this? | who's that?
    said: I'm not sure about this one | this one or the first | she sounds friendly | this one or heart | yes but slower | too fast | too slow | too high | could be worse | meh
    said: that's my voice | that sounds like you | she sounds like a robot | say something else | say more | read something
    said hello: hello Emma | Hello, Emma! | nice to meet you, Emma
    said praise: maybe this one | I like your voice | not bad | that's better | I like Emma | Emma sounds nice | that's nice
    said thanks: thank you, Emma
    nothing: hmm | so so
  `,
  light: `
    day: something light | no, light | I'd like light | change from night to day | light | brighter | give me light | الثالث | more light please | rather light than dark
    day 0.7: dark, or no, light | dark. No. Light. | no wait, day | dusk, no, day | night? no, day
    dusk: الغروب من فضلك | something warm | warm | no, dusk | maybe dusk | probably dusk | something in between | sunset | رقم ٢ | the evening one
    dusk 0.7: how about dusk?
    night: the darkest | it's the dark one | change day to night | Night | the dark one | lights off | ليل | yes, dark | dark mode is the best | dark! dark! dark!
    night 0.7: dark now, light later | what about dark | how about something darker? | could you make it darker? | dark because of my eyes | dark, because my eyes hurt
    night 0.7: dark, my eyes are bad | dark since I work at night
    sun: day and night | by my clock | the clock | it depends on the time | as it is outside | with the sun | the last one | yes, by the clock | sun | let the sun decide
    sun 0.7: dark at night and light during the day | light during the day, dark in the evening | it should be bright by day and dark at night
    sun 0.7: in the morning light, in the evening dark
    show day: let me see the day
    show dusk: show me dusk | can I see dusk? | dusk? | show me the evening
    show dusk 0.5: desk | dust | task | duck
    show dusk 0.7: what does dusk look like? | dusk is nice | I like dusk
    show night: night? hmm | let me see night | I'd like to see the dark one first | show me the first one
    show night 0.5: knight
    show night 0.7: what does night look like | I like it dark | I like dark colours | black is beautiful | I love dark mode | I don't mind the dark | I don't mind it dark
    many light=night manner=10: dark, and keep it short | dark and keep it short
    decide: dark or light, I don't mind | dark or whatever you think | pick something nice | you choose | لا يهم
    keep: keep it | keep it as it is | this one | like this | leave it like this
    next: what else
    no: dark? no | too dark | not so dark | I don't like the dark | it's too dark here | anything but the dark one | neither dark nor light | I hate dark mode | this is too dark for me
    no: change the dark
    yes: yes | okay | go on | continue
    back: back
    go voice: the second voice
    later: I don't know | later
    repeat: let me see them all | all of them | show me the others | both
    skip: next
    ask: is dark better for the eyes? | which is better for my eyes? | does it use a lot of power? | can you do pink? | isn't it too dark? | what the computer does
    ask: should it follow the sun? | how dark is dark? | could it be a little less bright? | is there a purple one? | is it dark? | is this night? | is this the dark one?
    ask change: can I change it later?
    ask loud: speak louder
    ask see: can you see in the dark?
    ask which: what's the difference? | dusk or day? | isn't dark better?
    said: it's bright here | the sun is too bright | it's light | it's light outside | tonight | day? no thanks | it's too bright | whatever my computer uses | it's night here
    said: anything but bright | every day | it's dark outside | pink | dark is easier on the eyes | I sleep badly when it's light | the light is broken | by day I'm in the office
    said: mostly in the evening | my day is almost over | the lights are off here | I have light sensitive eyes | half and half | the background is white | I hate white
    said: make it light but not too light | dark blue | switch from dark to light | show me what you've got | with sunlight | candle light | whatever is good for my eyes
    said: day, but dusk in the evening | it should change by itself | noon | I can't see anything, it's dark | light, I work in the garden
    said hello: good evening | good night | good night then
    said praise: that's nice | beautiful | have a nice day
    nothing: show me | it should change
  `,
  form: `
    ask see: can you see everything? | do you watch me all the time?
    eclipse: I want the moon
    flock: change to the birds | keep the birds | I want a bird | I want birds in the sky | start with the birds | no, a bird | the first one | first | that bird one
    flock: I prefer the birds to the statue
    flock 0.7: the statue is nice but I prefer the birds | the statue is nice, but I'll take the birds | the birds because they move | the birds, because they're alive
    flock 0.7: the birds are fine, I don't mind
    frost: I'll take the snow | I'd go with frost I think | let's take frost | frost please, if that's possible | I was told to take frost | please, frost | I think I'd like the ice
    frost: let's go for ice | give me the ice
    glass: I'd go with the second one | I'll take two
    ink: I want something with ink
    narrator: the third one please | I want a story teller
    stone: switch to the statue | choose the stone if you like | I'd choose the statue any day | I want you as a statue | keep the stone
    stone 0.7: I'll take the statue because it's calm
    show breath: what's that smoky one? | what is the smoky one called? | can you be the smoke?
    show breath: number seven | number 7 | 7 | seven | the seventh
    show eclipse: what about the moon? | number six | the sixth
    show first: First Athena | the first Athena | the original | the cyan one | back to the original | the one on the far right
    show flock: I keep hearing birds | the birds again | I want the birds back | I see a bird | why not the birds
    show flock 0.7: show me the birds and the statue
    show frost: I'd like some ice | what if I take frost? | frost, let's do that | frost and that's it | I had frost before | how about ice? | let's do ice | go ice
    show frost: definitely the ice one | Ice!
    show frost 0.7: frost would be fine | the ice, because I like winter | what does ice look like? | I think I like the ice | I like the ice best | I love the ice one
    show frost 0.7: the ice is beautiful | the ice is my favourite | the ice looks great
    show glass: the second from the left | the second
    show ink: the second from the right | second to last
    show battoulah: the one with the mask | Battoulah | the golden mask | number eight
    show narrator: no. 3 | number three | the third form | the one with the hood | who's the one with the hood? | third
    show sky: I'd like to look at the sky
    show constellation: do you have something with stars? | something with stars | Constellation | the star map | number ten
    show paper: Paper | the paper one | the one made of paper | number nine
    show ridge: Ridge | the mountains | the hills | the one with the mountain | number twelve
    show sky 0.7: I like the third one but the fourth is better
    show stone: I take back the stone | could you turn into a statue? | be a statue | rather the stone than the ice | no, the stone | no the stone | the stone for now
    show stone: go back to the stone | show me the stone again
    show stone 0.7: not the ice but the stone | the stone was better | I wouldn't mind the statue | the statue, since it doesn't move | I like the statue but it's a bit cold
    show stone 0.7: the stone, not the ice | no wait, the stone | the ice, no wait, the stone | the ice. Actually, the stone. | stone, but later I want to change it
    many engine=chatgpt: use ChatGPT
    many hear=half: I type and you talk
    many hear=text: only text please
    many light=day: make it lighter
    many light=night: make it dark
    many manner=21: I want you to be human | be kinder
    all: show them again | all of them | all | show all | what are my options | I want to see all the forms | can you show me the others? | can I see all of them?
    decide: the birds or the statue, whatever you like | I don't mind | whatever | whatever you like | surprise me | you pick one | I don't care
    keep: that one | this one, yes | yes this one | yes | yes, that's you | yes, keep it | okay | ok | fine | why not
    next: I want to change the bird | change the bird | get rid of the birds | I'm tired of the birds | please no birds | please don't be a bird
    next: not the birds because I'm afraid of them | anything but the birds | the next one | next one please | another one | something else | nice, next | nice but no | hmm, no | no
    next: nope | not this | not that one | I don't like it | it's creepy | that's scary | you scare me | I hate birds | I'm afraid of birds | I don't want a bird | no birds
    next: without birds | none of them | none of these | none | go on | continue | another form | a different shape
    previous: the previous one | the one before | the other one
    back: go back | back
    deaf: I'd rather type
    go voice: the second voice | change the voice | another voice
    hush: stop | stop there
    later: I don't know | not sure | ask me later | nothing
    skip: skip this
    wait: wait a bit | give me a bit | a second | just a second | one second please | give me a second to look | wait
    ask: I want to know what the birds mean | how do you feel about frost? | is frost cold? | is that smoke? | is that you? | do the birds move?
    ask: which one is the lightest on my battery? | does it matter? | will it slow down my computer? | what are they | how many are there | who are they? | what's the voice called
    ask: tell me about the narrator
    ask change: can I change it later? | can I change this any time? | is this final?
    ask cost: does it cost more?
    ask which: which one do you like? | which one is the fastest? | what's your favourite?
    ask why: why is there a bird? | why are you a bird? | why birds?
    said: I can't decide between ice and stone | the dark one | you rock | I'll take the two on the left | the two in the middle | I keep birds | I need glasses
    said: I want both birds and stars | I need to feed my birds | frost? please no | I want the birds and the stars | not like this | I need ice for my drink
    said: take the stone from the garden | keep the birds for later | a bird in the sky | turn the birds off | I want the birds gone | set the stone aside | I'm happy with frost
    said: my daughter would take frost | I can't choose because they're all nice | since yesterday I like birds | because of the birds | anything but Ink | you look like smoke
    said: I prefer birds over smoke | the ice or the stone | both the ice and the stone | ice cream | let me catch my breath | once in a blue moon | my son likes stars
    said: when I get older, the statue | the stone was nicer than this | not the third one
    said praise: I don't mind the birds | the birds don't bother me | perfect | beautiful | wow | oh that's nice
    nothing: a bit more | hmm
  `,
  formOfStone: `
    decide: idc
    keep: yesss | loooove it
    stone: I'll take the statue
    stone 0.7: the statue is perfect
    next: the statue? no | nooo
    said: the birds? no
    said hello: hi there, statue
    said praise: I love the statue | the statue is cool
  `,
  manner: `
    00: I'll take plain and short
    show 00: plain and short
    show 01: don't sugarcoat it | plain, please | kind, no, plain | plain | too kind | you're too nice | I think plain
    show 02: Plain and full
    show 10: I don't like long answers | no long texts | I hate long emails | as short as possible | super short | in short sentences | I want short answers | I prefer short
    show 11: friendly but professional | even | in the middle | normal | the middle one | say that again | again
    show 12: I like long answers | longer | more | a bit more | not too short | too short | with more details
    show 20: short and kind | kind but short | shorter and warmer
    show 21: kinder but not longer | kind | much kinder | be nice | friendly | can you be kinder? | extremely kind
    show 22: I'd like it kind and full | kind and full
    many light=night: make it dark
    decide: whatever | you choose
    keep: in short, yes | like this | this is right | that's right | okay | keep it | leave it
    next: next | go on
    no: no | I don't like it
    back: back
    go voice: go back to the voice
    later: I don't know | later
    ask: how kind can you be? | what does plain mean? | is it always like this? | what kind of question is that? | what kind of answers do you mean?
    ask which: what's the difference?
    ask why: give me an example
    said: to the left | be funny | my emails are short | I talk too much | I'm too direct | I'm very direct | I write short emails | top left | the one in the corner | down
    said: further up | tell me everything | more humour | be yourself | not like this | life is short | straight | tell it straight
    said praise: that's nice | nice | perfect
    said thanks: that's very kind of you | thank you
    nothing: the first one | up | show me
  `,
};
