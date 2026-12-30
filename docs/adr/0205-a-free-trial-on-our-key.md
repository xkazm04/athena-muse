# 0205 - A free trial on our key, chosen and never given

Status: accepted
Date: 2026-12-30

## Context

Somebody without a plan at Anthropic or OpenAI, a key or a model on their computer cannot get past the one step of the first
meeting that nobody can skip: what she thinks with. The [specification](../concepts/personal-agent/index.html) puts hosted
services off and has the person pay the provider directly, so there was nothing to offer them. The owner decided on 30 December
2026 that an invited person may try her at our expense: a package of real cost, through a small service of ours that holds our
key ([the design](../concepts/trial/README.md)).

That is the first engine whose bill is not the person's, and the first whose words pass through something of ours. Both could
bend rules that hold for every other engine: that none is picked for the person ([0032](0032-a-chosen-engine-that-cannot-run-stops-and-asks.md)),
that each says where the words go ([0034](0034-every-engine-declares-a-manifest-and-calls-only-its-hosts.md)), and that a figure of money means the
person's own.

## Decision

**An exception, and a small one.** The hosted service stays deferred; this is a gift beside it. Nothing in Athena needs it, and it
can be left out by leaving one address empty. While `trial/address.py` names no service, no list, setting, card or route offers a
trial. For development a variable names a stand-in on this computer, and one that names another computer is not read.

**Chosen, never given.**
1. The trial is an engine, `athena_trial`. It is run when the person chose it, and is never the default, a fallback or the other
   engine a reason names. Taking an invitation chooses nothing: the choice is made with the first signed message, or in Settings.
2. Its manifest names both who receives the words: our service, and Anthropic. Local-only refuses it as every cloud engine.
3. It runs on three models, each for its own work, and on no other: a page on the larger one, small reading on the smaller one.

**What stands between us and a person's words.** Anthropic's own format goes through unchanged, by the engine that speaks it on a
key. Before the first message is signed, the paper says where it goes and what is kept: what each call cost and when, never a
word of it.

**The pass** is worth nothing alone. It is sealed with a key pair made for it and nothing else, every call is signed with that
pair, and neither is in a table, an export, a log or the environment of a program Athena starts. The key people share projects
with is another one, so our service cannot tell that two things belong to one person.

**What it costs is told apart.** Its billing is `gift`: priced and on the ledger, held to no limit of the person's, and never in a
sum of their money. What is left is our service's figure and never a sum of ours.

**When it is used up** the call stops with a reason of its own. It is not tried again, no other engine takes over, and the engine
is not `blocked`, which would open the first meeting again to somebody who only wants to read. The app shows, where it happened
and in the panel under the bar, that everything stays and three ways side by side: something of the person's own, a monthly
plan with us where there is one, later. None is suggested. It is told once when little is left and once when nothing is.

**No price of ours stands in the app.** A monthly plan opens a page in the browser; price, terms and payment stand there. What the
app says in dollars is what is left of what was given.

## Consequences

- A person with nothing on their computer gets from the first start to an answer.
- The daemon keeps its own copy of the few names it says to the service, because the service does not ship with the app. A test
  holds the copy to the service's contract.
- Words of a trial pass through our service on their way. That is said before the first one goes, and is the reason to choose
  something of one's own sooner than the money is.
- Somebody can use their pass for other things than Athena. That is not prevented; the package is small.
- A trial taken on a second computer ends on the first, which then says so.
