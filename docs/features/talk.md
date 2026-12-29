# The way she talks

Built 2026-12-28. The first meeting's way of talking (her sentence over a line, what can be chosen hanging from it, the
person's own words by voice or by hand, what was understood said back) for every place in the app. The code is
`apps/desktop/src/lumen/talk/`. Decisions it follows: ADRs 0108 to 0114. [The interview](interview.md)
runs on it, and the first meeting on the same parts.

## What a person can do in it

- **Answer in their own way.** Touch a card, press its number, go there with the arrows, say it, or type it. Every kind of
  question can be answered by keys alone.
- **Be taken at their word.** What was taken from their words stands at the top ("I understood: ...") with "Not what I
  meant" beside it, which opens the question again with their marks still there. When she is not sure she asks "You
  mean ...?", and nothing counts until a yes.
- **Not answer.** "You decide" takes what she suggested, "I don't know yet" and "Later" leave the question open, "Back"
  takes the last answer back. "Why?" says why she asks.
- **Talk while she thinks.** When the next question takes longer, the line keeps moving and says so. What is said then is
  kept, handed to whoever thinks of the question, and offered as an answer if it is one.
- **Lose nothing.** A question that did not come is asked for again at a touch; the answers are still there.

## The questions

| Kind | What hangs there | Understood without a model |
|---|---|---|
| `one` | cards, one of them may be her pick; one that cannot be taken says why | the card's words, its number, "the first" |
| `several` | cards to mark, "That is all" | several names at once, "everything except ...", "that is all"; far more words than the names it holds are read whole and mark nothing |
| `scale` | 2 or more stops between two ends | "more towards ...", "in the middle", a number |
| `compare` | two things, and "no difference" | either one, "no difference" |
| `day` | a month | "next Friday", "in two weeks", a date |
| `amount` | a number with less and more | digits and words for numbers, "about forty" |
| `yes` | yes and no, with a reason where one is wanted | yes and no, and a "because" |
| `words` | a field | everything is the answer |

A wording that no list decides goes to the caller's `read`. Without one she says that she did not get it. The talk itself
asks no model and sends nothing.

## Putting one up

```tsx
import { Talk } from "../talk";

<Suspense fallback={null}>
  <Talk light={light} turns={turns} next={next} onTurns={keep} onOver={done} read={read} voice={voice} />
</Suspense>
```

`next(turns, { signal, said })` gives the step after these answers, or null at the end, now or later. A step is data
(`steps.ts`): `says`, `ask`, `why`, `changes`, the `answer` it wants, `own` where any words will do, and `can` to take
away one of the ways out. `turns` lets a talk go on where it stopped. An answer from outside is held against its step
before it counts.

- **Room.** It fills the place it is put in, which needs a height, and measures that place, never the window: under
  560 px cards lie under each other, under 900 px two lie in a row. What does not fit scrolls under the line.
- **Voice.** There is a microphone only where the caller hands in ears that can hear; the open microphone stays the
  first meeting's (ADR 0114).
- **Loading.** The page is loaded when a talk begins. A test holds that nothing takes it any other way. What
  the window loads at its start grew by 4,883 bytes (measured on the build, before compression): the words, in both
  languages.

## The first meeting on it

The meeting shares how a talk runs and stops, her mouth, how a question is asked and answered, and the line. It keeps its
own steps, stage, cards, recordings and understanding of a sentence. `node scripts/meeting_same.mjs` holds its pictures
against each other.

## Not there

- The build-up's `pick`, `calibrate`, `sort` and `place` show material of a project; no kind here draws that.
- The Arabic words are a draft for a native speaker to review.

## Trying it

`pnpm -C apps/desktop exec vite`, then `/bench/talk.html`: every kind of question in the three rooms, by night, dusk and
day, in both languages, with a scripted voice (`&voice=1`) and a question that comes late (`&late=8000`).
