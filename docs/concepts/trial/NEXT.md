# The free trial: where it stands and what comes next

State of 30 December 2026. Paused on purpose, before anything is set up in Google Cloud. Read this first when it is picked up again; the
design is in [README.md](README.md), the service in [`services/trial`](../../../services/trial/README.md), the app's side in [the feature page](../../features/trial.md).

## What there is

- **The gateway and the monthly plan** in `services/trial/`, with the owner's command and a way to run it all on one computer.
- **The app's side:** the fifth card of the first meeting, what is left on Home, the three ways on when it is used up, Settings.
- Both were walked together in the window on one Windows computer, from the invitation to a paid month. Google, Anthropic and Stripe were played.
- **Nobody sees any of it.** The two addresses in `src/athena/trial/address.py` are empty, and while they are, the app shows nothing of a trial. The plan is
  closed as well (`plan_open` is false).

To see it, follow [Try it on one computer](../../../services/trial/README.md#try-it-on-one-computer). With `--gift 0.12` a package is used up after about twenty short answers.

## What was never tried

The real Anthropic, Google's sign-in, Stripe's sandbox, Cloud Run and its image, Secret Manager; the installed app, macOS, two computers with one trial; a person
who does not know it; a native reader of the Arabic.

## Next, in this order

| | Step | Who | Done when |
|---|---|---|---|
| 1 | A Google Cloud project with billing, Firebase added to it, Google sign-in switched on | owner | its name is known |
| 2 | In each Claude account: a workspace for the trial with a spend limit, automatic top-up off, one key of that workspace alone (developer role) | owner | the keys are in Secret Manager, put there by command. Never in a chat, a file or this repository |
| 3 | Ask Anthropic whether it wants notice of a trial like this | owner | there is an answer, before the first stranger is invited |
| 4 | The gateway in the cloud: Firestore and its rules, Cloud Run with one instance, the alert for `owner: true`. What it expects: [In the cloud](../../../services/trial/README.md#in-the-cloud) | build | the image runs, one real answer has come through, and its cost agrees with Anthropic's own figure |
| 5 | The page where one signs in for an invitation, on the [website](../website/NEXT.md), with the privacy text | build | an invited account gets a pass, a stranger's gets a place on the list |
| 6 | Fill in the two addresses in `address.py` | build | the card shows in the app |
| 7 | A trial of the trial: the owner and two or three people for a week, the switch that stops everything tried once | both | no surprise in Anthropic's own figures; what a first meeting, a question and a page cost is measured instead of estimated |
| 8 | The monthly plan, only if it is wanted: Stripe first in a sandbox, then for real ([steps](../../../services/trial/README.md#what-the-owner-does-at-stripe)) | both | price and allowance are the owner's word, terms and privacy text are read by a lawyer, a test month was paid, cancelled and refunded |

Steps 1 to 3 need nothing from the build and can be done at any time. Step 4 can begin with one account.

## Before building on it again

- **Prices and models move.** `money.py` and `allowed.py` of the service hold the models of 30 December 2026, and a test holds the prices to the app's.
- **Read again what outside facts it rests on:** Anthropic's terms for plan credits and user profiles, Stripe's Managed Payments, Cloud Run's limits. Each is linked where it is used, with its day.
- **The contract is one file,** `services/trial/athena_trial/contract.py`. The daemon keeps a copy of the few names it says, and a test compares the two.
- **Walk the window against the real gateway after any change on either side.** Three faults were in neither side's own tests and showed only there: a used-up package counted into a paid month, a paid plan
  named "Free trial", an answer to a press that stood out of sight.

## Open

- What hosting costs is not priced.
- The price of a monthly plan and its allowance are first values and nobody's decision yet.
- Erasing an entry loses the rest of a paid month. The site has to say so before.
- An installer that Windows trusts is not needed for invited people and is for everybody else ([packaging](../../features/packaging.md)).
