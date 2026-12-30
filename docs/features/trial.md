# A free trial - Athena thinks on our key, for whoever was invited

Built 2026-12-30: the side of the app. The service it calls is built beside it and has no address yet, so in this version
**nothing of a trial is shown**. Design: [the concept](../concepts/trial/README.md). Decision:
[ADR 0205](../adr/0205-a-free-trial-on-our-key.md).

## What it does

- **A fifth answer in [the first meeting](first-meeting.md).** "I have an invitation" opens a page in the browser. She waits, says
  so, and notices when it is done. A code typed from that page is the second way. Each thing that can go wrong is said in words.
  Then it goes on as with any other: the person signs their first message, and the paper says that it goes to our service and
  from there to Anthropic, and that our service keeps amounts and never words.
- **What is left stands on [Home](home.md#what-the-bar-says)** as one of the ways she can think, in the same row: her sign, "$3.20
  left" and its line. The panel under it says what was given, how much is used and until when, what an answer and a page took so
  far (est.), and how to go on. A computer paired with this one sees it too.
- **Told twice, quietly:** once when a fifth is left (the setting `trial_low_pct`), once when nothing is, by the
  [notices](usage.md) there are.
- **Used up is a calm place,** in the talk where it happened, in the panel and in Settings: everything stays, and the ways on stand side
  by side, all alike. *Something of your own* leads to the steps there are for a plan, a key or a local model. *A monthly plan with
  us* is there only where one can be taken, and opens a page in the browser; no price stands in the app. *Later* puts it away.
  What was stopped can be asked again once she can think. After a plan was taken from there she looks when the person is back, and goes on by
  herself.
- **In Settings,** with the engines: take an invitation, what is left, think with it, look after the plan, give it back. Whoever has a plan that renews is told that taking it off this computer does not end it.

## How it works

| Route | What it does |
| --- | --- |
| `GET /trial` | how it stands; reads rows only |
| `POST`, `DELETE /trial/ask` | listens for the browser for ten minutes and answers the page to open; stops listening |
| `POST /trial/code` | a code typed by hand |
| `POST /trial/refresh` | asks our service what is left, now |
| `POST /trial/plan` | the page for a monthly plan, to take one or to look after it |
| `DELETE /trial` | gives the pass back; what is left stays with the invitation |

All but the plan's answer a `TrialView` (`contracts/trial.py`); the event `trial` says that it moved. Refusals have a code of their own
(`codes/trial.py`), in English and Arabic.

- **Where our service is** stands in `trial/address.py`, in two lines: the gateway, and the page a person signs in on. Without the first
  there is no trial; without the second only a typed code works. `ATHENA_TRIAL_URL` and `ATHENA_TRIAL_PAGE` name a stand-in for
  development, on this computer only.
- **Taking it.** The listener is the one connected accounts use (`connectors/oauth.py`): PKCE, a signed `state`, a port of this
  computer's. The page is opened with the parameters of an OAuth authorize request, and comes back with `code` and `state`, or `error`.
- **The pass** and its key pair are one sealed value beside the model keys (`trial/custody.py`). A folder that came from another
  computer says to take the invitation again; what is left goes on.
- **The engine** (`engine/athena_trial.py`) is the Claude API's with another way in and other refusals. Each request is signed as it leaves. `busy`
  and `paused` are tried again as a rate limit is; every other refusal is final.
- **How it stands** (`trial/part.py`) is our service's figure, kept with its time. It is read again after each answer that used it, at most once in 4 s: many
  answers at once are one look, and one more after the last. Otherwise it is read every 15 minutes and when somebody asks. A look that
  fails keeps the figures and says why.
- **What is counted together** is what still has something: a package used up before a month was paid is no part of that month.
- **Money.** `gift` is a way of being billed of its own ([Spend limits](spend.md)): on the ledger at list prices, held to no limit of the
  person's, and `gift_calls` and `gift_usd` beside the money in every sum.
- **Used up is no `blocked`,** so the first meeting does not open again. Routines that can wait are held.
- **In the window:** `lumen/trial/` (the store, the words, the ways on, Settings), `lumen/around/` for the bar, `meeting/steps/engine.ts` for
  the meeting. Its five lines are recorded in all five voices.

## Verified

On 2026-12-30, on one Windows computer (ARM64), against a stand-in for the gateway that follows the service's own contract
(`tests/trial_app_kit.py`): it checks each signature, time and number used once, and refuses with the contract's words.

- `tests/test_trial_wire.py`: the names, the signed text and the refusals held to `services/trial/athena_trial/contract.py`; hostile answers;
  a variable that names another computer is not read.
- `tests/test_trial_taking.py`: both ways to a pass over real loopback, every failure, a page left open, giving it back; and that the pass and
  its key are in no answer, row, export, log, environment or unsealed file.
- `tests/test_trial_engine.py`: a turn, a repeated call signed anew, each refusal, the three models, what the first message says; and
  that without an address nothing of a trial is in any list.
- `tests/test_trial_standing.py`: what is left after an answer, one look for many, used up and going on, told once, the gift apart from money.
- `tests/test_trial_whole_way.py`: the daemon and the gateway of `services/trial` as they are, over loopback: the invitation over the page, answers, a
  package used up, a page left without paying, a plan taken, and on. Only Google, Anthropic and Stripe are played.
- The same way once in the window itself, from the fifth card to the paid month: she notices the browser, and after the payment answers by
  herself what was stopped.
- In the window: `lumen/trial/trial.test.tsx`, and the bar, the talk, a project's bubble and the meeting in their own tests.
- Looked at by night, dusk and day at 1440 x 900 and 1280 x 800, and in Arabic: the fifth card, the invitation, the bar, its panel, and the
  place when it is used up.

To look at it, start the gateway on this computer, then an app that is told of it:

```bash
cd services/trial && uv run python -m athena_trial.local --port 8900 --gift 0.12
ATHENA_TRIAL_URL=http://127.0.0.1:8900 ATHENA_TRIAL_PAGE=http://127.0.0.1:8900/stand-in/try pnpm -C apps/desktop app:empty:browser
```

`--gift 0.12` is used up after about twenty short answers. `tests/trial_app_kit.py --port 8790 --spent 1.8` serves a plainer stand-in that starts with some of
it gone.

## Open

The steps to a real trial, in their order: [NEXT.md](../concepts/trial/NEXT.md).

- **The real service, and Anthropic behind it,** were never called. The addresses are to be filled in when they exist.
- **The page a person signs in on** is not built: `contract.py` of the service says how it is asked and where it may send a code.
- **A real person**: nobody has taken an invitation with their own hands; no native speaker has read the Arabic.
- **The installed app**, macOS, and two paired computers that both see one trial.
