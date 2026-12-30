# A free trial: Athena thinks on our key

Status: **built up to the point where a Google Cloud project is needed, and paused there.** 30 December 2026. [Where it stands and what comes next](NEXT.md). The owner chose: our own gateway, a package of $5 for a person, a pool of keys from
the owner's own Claude plans, Google Cloud, this repository, a public site with a waiting list, and packages only for invited people.

Somebody without a Claude plan, a key or a local model cannot get past the one step of the first meeting that nobody can skip: what she
thinks with. The trial is a fifth answer there. It is chosen, never a default and never a fallback
([ADR 0032](../../adr/0032-a-chosen-engine-that-cannot-run-stops-and-asks.md)).

It is an exception to the [specification](../personal-agent/index.html), which puts hosted services off and has the person pay the
provider directly. It fits beside it because it costs nothing, adds no markup, stores no words and can be left out: nothing in Athena
needs it ([ADR 0205](../../adr/0205-a-free-trial-on-our-key.md)).

## In short

1. The app asks for an invitation, the browser signs the person in with Google, and the app receives a **pass**.
2. With the pass the app calls our **gateway** the way it calls Anthropic today. The gateway checks the balance, adds our key and passes the answer on.
3. Our keys exist in one place, the gateway's secret store. Nothing the app, the site or a person holds can be turned into a key.

```
Athena on the computer ──pass + signature──> gateway (Cloud Run) ──our key──> Anthropic
        │ opens                                  │ balance, holds, accounts
        v                                        v
website (Firebase Hosting) ──Google sign-in──> Firestore, reachable by the gateway alone
```

The app calls the gateway at an address of its own and not through the website: Firebase Hosting ends a request after 60 seconds, Cloud
Run lets it run up to 60 minutes (both from Google's documentation, read 30 December 2026). One answer of Athena's can take minutes.

## What is limited, and where

| Limit | First value (a setting) | Held by |
|---|---|---|
| One person | $5.00 of real cost, never more than $5.35 | the gateway, before each call |
| Time to use it | 30 days from the first use | the gateway |
| At once, for one person | 4 calls; 60 in ten minutes | the gateway |
| One call | 3 named models, 16,000 tokens of answer, 2 MB | the gateway |
| Everybody, in a day | $40 | the gateway |
| One of our accounts, in a month | its plan's credits; automatic top-up off | **Anthropic**, also when our gateway is broken |
| The trial's workspace in each account | a monthly spend limit below that | **Anthropic** |
| Everything | one switch | the owner |

**Why $5.35.** What an answer costs is known only when it ends. So the most a call can cost is set aside first (what goes in, plus the longest
answer allowed), and corrected to the real cost afterwards. The largest call sets aside about $0.35. Without that margin the last 35 cents of a
package could never be used.

**What $5 buys** (est., from few runs, nearly all through Claude Code): a first meeting about $0.12, a question about $0.06 a turn, a page she designs $1.4 to
$1.8. The app's own way to Anthropic was never measured on the real service.

**How many people.** What a plan brings in credits a month is told by [Anthropic](https://support.claude.com/en/articles/17154008). The gateway gives out no
more packages than the credits left can cover.

## A pool of accounts

The credits of each plan go to one Anthropic organization, and may be used only by who holds it. All of them are the owner's.

- **A person belongs to one account.** Claude's kept thinking works only in the account that made it, and what is cached is not shared between accounts. A new person goes to
  the account with the most credit that lapses soonest.
- **Dry:** the account's credit or its limit is used up. Its people move to another at their next call that is not in the middle of a piece of work.
- **Stopped:** Anthropic refuses or restricts the account. Its people are told that the trial is paused, and are **not** moved: getting round a restriction with another
  account is against Anthropic's usage policy. The owner gets a message.
- **Every person has a user profile at Anthropic**, under a random number and without name or address, so that a restriction can fall on one person and not on the account
  ([how profiles work](https://platform.claude.com/docs/en/manage-claude/user-profiles/how-user-profiles-work)).

## From the website to the app

**From the app (the usual way).** The person presses "I have an invitation". The daemon makes a key pair for the trial alone, a secret and its fingerprint, opens a listener on
this computer for ten minutes (as `connectors/oauth.py` does today) and opens the site. After the Google sign-in the browser comes back to the listener with a one-time code.
The daemon exchanges code and secret for the pass.

**With a typed code (when the browser cannot reach her, or one starts on the site).** The site shows eight characters. They work once, for ten minutes, and five wrong tries from
one address close the door for an hour.

**The pass** is 32 random bytes. The gateway keeps only its fingerprint; the app keeps it sealed, as it keeps a key. Every call is also signed with the trial's own key pair, so a
copied pass alone is worth nothing. One person has one pass; asking again on a new computer ends the old one and the balance goes on.

**Invitations.** Anybody can join the waiting list with a Google account. The owner lets people in with a command that lists, invites, stops and shows what is spent. The first
invitations are mailed by the owner; the site sends no mail of its own at first.

## What can go wrong

| What | What it can cost |
|---|---|
| Somebody takes the app apart, or listens to its traffic | nothing: no key is in it |
| Somebody copies a pass | nothing without the computer's key pair; with both, that person's balance |
| Somebody uses their own pass for other things than Athena | their own $5.35. This is not prevented, and it is the reason for a small package |
| Many Google accounts | nothing: each needs an invitation |
| A fault in the gateway lets everything through | the credits left this month, because Anthropic holds that limit |
| Firestore cannot be read | nothing: without a balance there is no call |
| A key leaks from Google Cloud | the credits left in that account, until the key is replaced; each key is separate and belongs to the trial's workspace only |
| Someone asks for forbidden things | their profile is stopped, by us or by Anthropic |

**What is kept:** the Google account's number and address, when they joined, what each call cost and when. Never a word of what was said, also not in error reports. Anthropic
keeps calls for a time by its own terms. Both stand on the site before anybody signs in. A person can have their entry erased.

## When it is used up

She says so once at a fifth left, and again when nothing is left. Everything made stays, and nothing is chosen for the person. Three ways lead on, shown side by side, none of them pushed:

1. **Something of the person's own:** a Claude or ChatGPT plan, a key, or a model on this computer. These are the steps the first meeting already has.
2. **A monthly plan with us:** the same service, with a new allowance each month. The app opens a page in the browser; price, terms and payment stand there and never in the app.
3. **Later.** She can still be opened, read and exported; what needs thinking waits.

A piece of work that is running when the package ends stops at the refused call and says why. It goes on from there after a way on is chosen.

**On Home** the bar shows the trial like any other way she can think: its mark, what is left in dollars and a line. The panel under it has what was given, what was used, until when, and the way on. What is shown
is the gateway's own figure, read again after every answer.

## The monthly plan

| | First value (a setting) | Why |
|---|---|---|
| Price | none yet | the owner's to name before anything is sold; it lives at the payment service and never in the app |
| Allowance | $10 of real cost a month, no more than $10.35 | the owner's to change before anything is sold |
| What is not used | ends three hours after the month | said before one pays; the hours bridge the time until Stripe has collected the next |
| Cancelling | at any time; it runs to the end of the month that is paid | the payment service's own page |

**Stripe, with Stripe as the seller** (Managed Payments). It takes sellers in Czechia, sells to more than 195 countries, and takes over tax, disputes and the buyer's questions about a payment. It has a tax category for this very
case, AI from the cloud with a part installed on a personal computer (`txcd_10105003`).
[Eligibility](https://docs.stripe.com/payments/managed-payments/eligibility), read 30 December 2026.
The service talks to payments through one small interface, so it can be exchanged.

**Two pools.** The credits of the owner's plans may be used only by their holder and not be sold. So they pay for gifts alone. A person with a monthly plan runs on an account whose credit was bought, also for what is left of their gift.

**What the gateway believes.** A month is granted when a payment is told by a signed message, never because a browser came back from paying. A message counts once, in any order. A refund or a lost dispute ends the month it paid for.

**Before the first sale** the law that comes with selling is looked at by a lawyer: what a paid service makes of the free app, a trader's details, terms, a privacy text and the right to withdraw. The plan is built and stays switched off (`plan_offered` is false) until the owner opens it.

## The contract

Names, states, paths, refusals and what is signed stand in one file, [`services/trial/athena_trial/contract.py`](../../../services/trial/athena_trial/contract.py); this page only says what they are for.

| Call | From | Does |
|---|---|---|
| `GET`, `POST /v1/list` | site, with a Google sign-in | says where the person stands; puts them on the waiting list |
| `POST /v1/codes` | site, with a Google sign-in | a one-time code; `not_invited` while waiting. With the app's `challenge`, the code needs its `verifier` |
| `POST /v1/passes` | app | code and public key for a pass; an earlier pass of the same person ends |
| `GET`, `DELETE /v1/pass` | app | what is left; gives the pass back, the balance stays |
| `POST /v1/plan` | app | a page to take a monthly plan, or to look after the one there is |
| `POST /v1/messages` | app | Anthropic's own answer, streamed unchanged |
| `POST /v1/paid` | the payment service | what was paid, cancelled or refunded |
| `DELETE /v1/me` | site, with a Google sign-in | erases the entry; a fingerprint of the account stays, so that one person cannot begin again |

Every app call is signed by the trial's key pair. A time more than five minutes off, or an `athena-once` seen before, is refused. A used-up package is not `429`, which the app tries again, and not `blocked`, which would open the first meeting again.

**One call, step by step.** (1) Check pass, signature, time. (2) Check the call against the list of what is allowed; the app's extra headers are dropped. (3) In one transaction:
read the person, the day and the account; refuse, or write a hold. (4) Call Anthropic with the account's key and the person's profile; pass every byte on as it comes and read
the figures of use as they go by. (5) In one transaction: turn the hold into the real cost.

**Cases to test before anything is given out**

| Case | What has to come out |
|---|---|
| Twenty calls at the same moment on the last dollar | the holds together never pass the ceiling |
| The app goes away in the middle of an answer | what had come is counted; the call to Anthropic ends |
| The gateway stops between hold and cost | after 15 minutes the hold counts as spent |
| The figures of use never come | the hold counts as spent |
| The same signed call twice | the second is refused |
| Two computers redeem one code | one pass |
| An account runs dry in the middle of a piece of work | that piece ends with `paused`; the next call runs in another account |
| An account is restricted | none of its people appears in another account |
| Prices change | a model without a price is not allowed |
| The same payment is told twice, or after its refund | one month, or none |
| A month ends while an answer runs | the hold it began with pays |
| Gift and month hold together | the one that ends first is used first |

## In the app

- A new engine, `athena_trial`: Anthropic's format as in `engine/claude_api.py`, with the gateway's host as the only one allowed, the pass in place of a key, and the provider named as
  "Athena's trial, through our service to Anthropic". "Only this computer" refuses it, as every cloud engine.
- A way of paying of its own, `gift`: shown in what was spent, held to no limit of the person's, never counted as their money.
- Its own row for which model does which work: questions on Sonnet 5.6, a page on Opus 5.6, small reading on Haiku 5.5.
- First meeting: a fifth card, "I have an invitation". Settings and Home's bar: what is left, in dollars and as a line. At a fifth left she says so once.
- When it is used up: the three ways of [When it is used up](#when-it-is-used-up).
- The gateway's address is empty in the app until it exists. While it is empty, nothing of the trial is shown anywhere.

## Building it

| Package | What | Done when |
|---|---|---|
| 1. Gateway, built | `services/trial/` in Python: calls, money, accounts, passes, the way in, the owner's command | the table of cases is green against a stand-in for Anthropic, also with calls in every order |
| 2. Payments, built | the monthly plan behind the same service, against Stripe's own message format | the cases of payment are green; nothing is offered while it is switched off |
| 3. App, built | engine, sealed pass, first meeting, Home, the ways on | a person with nothing on their computer gets from the first launch to an answer against a gateway on the same computer |
| **Pause, here** | the owner sets up Google Cloud, the trial workspaces and keys, and a Stripe account | |
| 4. In the cloud | Firestore, secrets, sign-in for real, the site's try page | an invited account gets a pass, a stranger's gets nothing |
| 5. Trial of the trial | the owner and two or three people, with the switch tried | a week without a surprise in Anthropic's own figures |

The $5 package is settled (owner, 30 December 2026). What a real trial costs is read from the first ones in package 5 instead of a measurement before.

What comes next, step by step, who does it and what is open: [NEXT.md](NEXT.md).
