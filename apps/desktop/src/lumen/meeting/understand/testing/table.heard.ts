// What her ears write down for the names on the cards, and for the small phrases. Whatever is only found by its sound is
// shown, or spoken of, and never taken ("show", 0.5). The notation is explained in asked.ts.

import type { Table } from "./asked";

/** Really written on 27 Dec 2026, from 2260 clips of made-up voices, plain and with an accent, in a quiet and a noisy room. */
export const HEARD: Table = {
  formOfStone: `
    all: Show me all of dem
    keep: Disvan | Debt van
    previous: No weight, the other one
    show breath 0.5: Brett
    show first: Deleste van
    show first 0.5: The sian one | first attina
    show flock: flock, flock, f | the flock police
    show frost: Frosty
    show battoulah: The eight van
    show frost 0.5: The I. C. one
    show ink 0.5: Inc | Think
    show stone: Say dat again
    skip: Skip in
  `,
  light: `
    show dusk 0.5: Dask | Task
  `,
  voice: `
    show bf_emma 0.5: Am I?
  `,
  engine: `
    chatgpt: Chat G. P. T.
    show chatgpt 0.5: Jack GPT
    show claude 0.5: Cloud
    show key 0.5: A king
    show local 0.5: Discomputer
  `,
  candour: `
    show once 0.5: Say it, Vance | Say it's straighter, | Say it's straight
  `,
  pace: `
    auto: You choose.
  `,
  manner: `
    shorter: Sorter please
  `,
};

/** Made up in the same manner. No clip was written down like this so far. */
export const NEARLY: Table = {
  formOfStone: `
    said: flogged | Debret | stoned | Starbright | clocked it | clause | a glass
    show breath: breaths
    show breath 0.5: breadth | bread
    show constellation 0.5: consolation
    show eclipse: the eclipse one
    show eclipse 0.5: eye clips | e clips
    show first 0.5: fast attina | fair stettina
    show flock 0.5: flog
    show frost: frosts
    show frost 0.5: Defrost | ic1
    show glass 0.5: class | glas
    show ink 0.5: in k
    show paper 0.5: pepper
    show ridge 0.5: bridge
    show narrator: narrator's | the narrator one
    show narrator 0.5: narrow tour
    show sky 0.5: Skye | Disci
    show stone 0.5: Distone
  `,
  form: `
    said: the plan | a plant
    show flock 0.5: flog
  `,
  light: `
    day: the day
    night: nights
    said: die
    show dusk 0.5: desk | duck
    show night 0.5: Knight
  `,
  voice: `
    said: Jorge
    show af_bella 0.5: Bela
    show af_heart: hearts | the voice of heart
    show af_heart 0.5: hard
    show am_michael 0.5: Micheal | Mikael
    show bf_emma 0.5: Ema
  `,
  engine: `
    chatgpt: chat gbt
    said: jet gpt
    show claude 0.5: Claud
  `,
  candour: `
    push: pushback
    said: say it wants | push pack
    show along 0.5: go a long
  `,
  hear: `
    said: we talked | I type, you talked
    text: only texts
  `,
  twin: `
    gmail: g-mail
    said: jimmy
  `,
  pace: `
    auto: you chose
  `,
  manner: `
    show 21 0.7: kind and shot
  `,
  wish: `
    wish Our weeding: plan our weeding
  `,
};
