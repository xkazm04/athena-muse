# The trial's gateway

The service through which an invited person's Athena thinks on the owner's account, with a strict balance for each
person. The design, and why it is so: [docs/concepts/trial](../../docs/concepts/trial/README.md). The names the app,
the website and this service share: [`contract.py`](athena_trial/contract.py).

Status: the gateway and the monthly plan are built and green against stand-ins for Anthropic and Stripe. Nothing of it
has run in Google Cloud, called the real Anthropic or asked the real Stripe. The plan is switched off until the owner
opens it.

## Try it on one computer

```bash
cd services/trial
uv run python -m athena_trial.local --port 8900
```

Nothing leaves the computer and nothing is paid: the answers come from [`standin.py`](athena_trial/standin.py) and say
that they are simulated. It prints a one-time code for one invited person, whose Google sign-in is the header
`authorization: Bearer fake:you@example.com`. Then start Athena against it, in another terminal, at the root:

```bash
ATHENA_TRIAL_URL=http://127.0.0.1:8900 ATHENA_TRIAL_PAGE=http://127.0.0.1:8900/stand-in/try pnpm -C apps/desktop app:empty:browser
```

"I have an invitation" opens a page that plays the website's: `contract.py` says how the app asks it and where alone it may
send a code. Opened without the app it shows a code to type. `tests/test_trial_whole_way.py` goes this way with both sides as
they are: the invitation, an answer, a package used up, a plan, and on.

While it runs it takes commands on its input: `code` for a new code, and every one of the owner's below. So each state
the app has to show can be made: `--gift 0.05` is soon used up, `pause` and `resume`, `stop you@example.com`,
`stop-account trial`, `settings at_once=1`. All is forgotten when it ends.

The monthly plan can be tried the whole way: used up, take a plan, pay, come back, go on. The page to pay on has two
buttons, "pay" and "cancel"; the page to look after a plan can end it, begin the next month, let its payment fail and
give the money back. Behind both is [`stripe_standin.py`](athena_trial/stripe_standin.py), whose signed messages take
the same way as Stripe's.

## What is where

| File | What it does |
|---|---|
| `app.py`, `gate.py` | the routes, what they share, and putting it together from the environment |
| `proxy.py`, `meter.py` | one call to Claude: set aside, pass on, read what it cost, settle |
| `allowed.py` | the list of what a call may ask, and the most its input can count |
| `balance.py`, `money.py` | grants, holds, costs; prices equal to `athena.engine.prices` (a test) |
| `accounts.py` | the pool: who belongs where, dry, stopped, how many more can come |
| `people.py`, `passes.py`, `google.py` | the list, codes, passes, signatures, the sign-in, an entry erased |
| `grants.py`, `plans.py`, `payments.py` | gifts and paid months; what a message about a payment does; Stripe behind a small interface |
| `settings.py` | the numbers the owner can change without a deploy |
| `store.py`, `firestore.py` | transactions, in memory and in the cloud |
| `secret.py` | secrets by name; a secret shows itself to nobody |
| `admin.py`, `local.py`, `standin.py`, `stripe_standin.py` | the owner's command, and the try on one computer |

## What a call costs

Before a call goes out, the most it can cost is set aside: every byte of its text as a token, 4,784 tokens for each
picture, 1,000 for what Anthropic adds, and the longest answer it allows. A token is several bytes, so this is far more
than the real input (est. three to four times); the rest comes back when the answer ends. **An answer of 16,000 tokens
from Opus sets aside $0.32 before its input is counted, and 60 kB of input another $0.24.** So near the end of a package
a large call may not fit though its real cost would. Then, and only then, the gateway asks Anthropic to count the input
before it refuses. That is free. By [its page](https://platform.claude.com/docs/en/build-with-claude/token-counting)
(read 30 December 2026) the count takes the same system prompts, tools, images sent along and thinking as a call, and
"is an **estimate**. In some cases, the actual number of input tokens used when creating a message might differ by a small
amount." So 2% are added, and at least 200 tokens (`count_extra_percent`, `count_extra_least`). Should it still be too
low, the person pays up to their ceiling, the owner the rest, and a line of the log says so.

What it costs in the end stands at the top of [`proxy.py`](athena_trial/proxy.py). Two numbers for answers cut short are
estimates and settings: `cut_bytes_per_token` and `hidden_tokens_s`. A cache write is priced at the dearer of
Anthropic's two rates, as in the app.

## The owner's command

```bash
cd services/trial
uv run --no-project --with-requirements requirements.txt python -m athena_trial.admin --project NAME list
```

On Windows on ARM add `--python cpython-3.12-windows-x86_64 --no-build-package grpcio` after `--no-project`: Firestore's
library has no build for it (30 December 2026).

`list`, `invite`, `stop`, `start` (a person, by address); `accounts`, `add`, `stop-account`, `start-account`; `spend`;
`pause`, `resume`; `settings [name=value ...]`; for the monthly plan `open-plan`, `close-plan`, `plans`, `income`,
`owed`, `letters`, `credit`. What each does stands at the top of [`admin.py`](athena_trial/admin.py).
It needs `gcloud auth application-default login` once. An account is added by the **name** of its secret; the command
refuses what looks like a key.

## The monthly plan

A month is granted when a signed message says that an invoice was paid, for exactly the time its line names, and for
nothing else: not for coming back from the page, not for a plan that runs. Messages may come late, twice and in any order.
A month's allowance ends with the month. A full refund or a lost dispute ends it at once; a partial refund changes nothing
and the owner is told. Whoever has a month runs on bought credit alone, also for the rest of their gift, so a new plan is
offered only while the bought credit covers both.

**Kept of a payment:** Stripe's ids of the customer, the subscription and the invoice, its dates, amount and currency. No
name, address or card. At Stripe a person is a random number of ours; their e-mail address they give to Stripe themselves.

**Erasing an entry** ends the plan first: the open page is closed, every subscription is cancelled at Stripe at once, also one
paid a moment ago, and only when Stripe has confirmed it the entry goes. When Stripe cannot be reached nothing is erased and the
person is told to try again. Refusing until they cancel themselves would keep data somebody asked to have erased; erasing without
cancelling would leave them paying for nothing. The rest of the paid month is lost with it, which the site has to say
before, and the owner is told, to give money back.

**Somebody stopped who has paid** is served nowhere, as everybody of a stopped account. The owner is told at once what is owed,
and `owed` lists it. They can still open the page that ends their plan.

### What the owner does at Stripe

First all of it in a sandbox, with the test card 4242 4242 4242 4242, then again for real.

1. **Managed Payments:** activate it in the Dashboard under Settings, Managed Payments. Stripe reviews who may use it.
   Look at two choices there: refund requests are approved without asking you unless you change it, and Stripe gives money back
   when you do not answer it within 48 hours. Each full refund ends a month here.
2. **Product and price:** one product with the tax code `txcd_10105003` (AI from the cloud with a part on a personal
   computer), one price for each month, with **tax included**: without that Stripe adds the tax on top.
3. **Billing settings:** when all tries of a failed payment are used up, cancel the subscription.
4. **Customer portal:** let people cancel at the end of the period and change how they pay. Switch off changing plans
   and quantities: this service knows one plan.
5. **Webhook:** one endpoint, `https://<the gateway>/v1/paid`, **snapshot** events, API version `2026-12-16.endive`,
   with these events: `invoice.paid`, `invoice.payment_failed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded`, `refund.failed`,
   `charge.dispute.created`, `charge.dispute.closed`. Put its signing secret (`whsec_...`) into the secret store by command.
6. **Key:** a restricted key that may write Checkout Sessions, customer portal sessions and subscriptions, and read
   invoices and charges, and nothing else. Into the secret store by command.
7. **Our pages:** the site needs two, `<TRIAL_PLAN_PAGES>/thanks` and `<TRIAL_PLAN_PAGES>/back`. They say "go back to
   Athena" and do nothing.
8. **Anthropic credit** that was bought, in an account of its own with automatic top-up off:
   `add NAME --secret SECRET --credit 100 --kind paid`. When more is bought, `credit NAME 200` names the whole of it.
9. `settings plan_price=price_...`, then `open-plan`. What has to be in order before the first sale stands in the
   [design](../../docs/concepts/trial/README.md#the-monthly-plan).

### What this rests on

Read on 30 December 2026:

- [Set up](https://docs.stripe.com/payments/managed-payments/set-up): `managed_payments[enabled]=true` and `mode=subscription` on
  a Checkout Session; API version `2025-03-31.basil` or later. If a price does not say how tax goes, "Managed Payments adds tax
  on top of the price you set, by default."
- [How it works](https://docs.stripe.com/payments/managed-payments/how-it-works): people look after their plan on Link's website, and "you can also
  offer additional subscription management from your own website using the Customer Portal". So `POST /v1/plan` opens the
  portal.
- [Eligibility](https://docs.stripe.com/payments/managed-payments/eligibility): sellers in Czechia; the tax code above is on the list.
- [Webhooks](https://docs.stripe.com/webhooks): the signature is HMAC-SHA256 over `t`, a dot and the raw body; several `v1` while a
  secret is exchanged, "verify that at least one `v1` entry is valid"; five minutes of tolerance; every new try is signed anew.
  "Stripe doesn't guarantee the delivery of events in the order that they're generated" and "don't use `created` to determine
  event order", so a plan is asked for as it stands now.
- [Subscriptions](https://docs.stripe.com/billing/subscriptions/webhooks): how to get from a refund to its invoice (`invoice_payments`), because
  a charge no longer names it.
- [Invoice](https://docs.stripe.com/api/invoices/object): the paid time is the period of the line and not of the invoice.

**Not confirmed, look at it in the sandbox:**

- **The hour of a renewal.** Stripe collects a renewal about an hour after it made the invoice, and only then says it was paid. So what is
  left of a month still holds three hours past its end (`month_grace_s`). Nothing is lent: whoever has used everything waits that hour.
- In which currency an invoice names its amount when the buyer paid in another one. `income` adds up by currency.
- The exact names of a restricted key's permissions, and whether Managed Payments takes one.
- Whether a cancellation in the portal sets `cancel_at_period_end` or `cancel_at`; both are understood.
- Somebody late with a payment cannot cancel in the newer portal before they pay. They can on Link.

## In the cloud

Not done yet; the owner sets the project up. What the service expects:

| | |
|---|---|
| `TRIAL_PROJECT` | the Google Cloud project, which is also the Firebase project of the sign-in |
| `TRIAL_FINGERPRINT_SECRET` | the name of a secret with at least 32 random characters. When it is lost or changed nobody is known any more: passes end, and a person could begin a second trial |
| `TRIAL_SITE` | the addresses of the website, with commas |
| `TRIAL_PROXIES` | 1 on Cloud Run: how many entries at the end of `x-forwarded-for` are Google's own |
| `TRIAL_STRIPE_KEY_SECRET`, `TRIAL_STRIPE_SIGNING_SECRET` | the names of Stripe's two secrets. Without these and the next there is no monthly plan |
| `TRIAL_PLAN_PAGES` | the address under which our pages `thanks` and `back` stand |

- **Cloud Run**, from the `Dockerfile` here: a request may take 15 minutes (`--timeout 900`), **one instance at most**
  (`--max-instances 1`) with many calls at once (`--concurrency 200`). Every call writes the documents of its day and its
  account, so calls wait for each other inside one gateway; two gateways would meet in Firestore, which stays right and
  gets slow. Its service account may read those secrets and use Firestore, and nothing else.
- **Firestore** in native mode, with rules that refuse every client. A time-to-live policy on the field `expires` of
  `once`, `codes`, `doors` and `messages`. No index of its own is needed.
- **Messages to the owner** are log lines with `owner: true`: an account stopped or dry, a person restricted by
  Anthropic, a call that could not be settled, and all about payments that needs a person. An alert of Cloud Logging on that field mails them.
- **Google's own request log** names the address of every caller. This service logs none; leave that log out, or name it
  in the privacy text.
- **At Anthropic**, for each account: a workspace of the trial with a spend limit, a key of that workspace alone,
  automatic top-up off. A key needs the developer role for the profiles; without it calls run without one.

## What stays in the code

Every number of the design is a setting. These are not, each for its reason:

| Where | What | Why |
|---|---|---|
| `contract.py` | clock skew, code letters and length, paths, statuses | the app has the same ones |
| `money.py` | models and prices | a model comes with its price, in one change with the app's |
| `allowed.py` | what may be asked; 4,784 tokens a picture; 1,000 added; efforts | they go with Anthropic's API and the bound rests on them |
| `proxy.py` | API version, headers passed on, waits (10 s to connect, 120 s of silence, 8 s for a profile), tries to settle, sizes of what is read whole | they are about the wire and not about the trial |
| `meter.py` | refusals that are not billed; the longest line read | Anthropic's rule, the same as in the app |
| `google.py` | the address of the keys, a minute of leeway, a minute between questions | Google's rules |
| `passes.py` | 32 bytes of a pass, 16 of `athena-once` | the design; safe sizes |
| `accounts.py` | 40 days, 14 months and 64 tool calls kept | how much a document holds |
| `gate.py`, `app.py` | 8 kB for a small body, connections | no person meets them |
| `store.py`, `firestore.py`, `secret.py` | how often a transaction begins again, 5 minutes a secret is kept | the machinery's own |
| `payments.py` | API version, five minutes of tolerance, 15 s to wait, which states of a subscription mean what | Stripe's rules |
| `plans.py` | 60 days a message is remembered, 10 minutes an erasing may take | longer than Stripe sends one again (30 days) |
| `app.py` | 2 minutes a page to pay on must still be open, 1 MB for a message | nobody should meet a page that closes |

## Tests

```bash
uv run pytest -q -k trial                                              # all of it
TRIAL_GAMES=2000 uv run pytest -q -s -k played_at_random               # trials played at random, longer
```

Firestore is tested here over a copy of the few names used of it. The real library was tried by hand against Google's
emulator on 30 December 2026 (2.34.3, emulator 1.22.0): twenty calls at one moment on the last dollar, settled together,
an entry erased, and two gateways side by side.

Messages of Stripe's are tested in the shape of its published fixtures (`tests/stripe_fixtures.json`, from
[stripe/openapi](https://github.com/stripe/openapi), 15 December 2026), and the stand-in is held against them. The check of Google's
signature is held against OpenSSL (`tests/trial_rsa.json`).
