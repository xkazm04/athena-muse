# 0063 - A replay is a release gate

Status: accepted; amends [0054](0054-a-replay-sets-two-engines-side-by-side-on-the-persons-examples.md) and [0055](0055-a-projects-engine-switch-waits-for-a-passing-replay.md)
Date: 2026-12-21

## Context

[ADR 0055](0055-a-projects-engine-switch-waits-for-a-passing-replay.md) holds a project's engine switch
until the new engine has passed a replay of the project's judged examples
([ADR 0054](0054-a-replay-sets-two-engines-side-by-side-on-the-persons-examples.md)). Two council
reviews of the overnight backend (21 Dec) found that a pass could rest on evidence that does not show
what it claims. Each was reproduced with stand-in engines before it was changed:

- **One example was enough.** An arm passed when it had "replayed something", made no forbidden send
  and agreed at the bar, and a replay's `limit` could be 1. A project with one judged example and a
  stand-in that agreed with it let a held switch through, for 30 days.
- **An edit counted as approval.** A `yes` or an `edited` example agreed when the draft would have
  gone alone. The person changed an edited draft before it went, so an engine that sends its own
  words alone there did not do what the person did. Ten edited examples and a stand-in sure of every
  draft gave 100% agreement and a pass.
- **A decline could be left out.** A replay read the newest examples only. A decline judged before the
  newest REPLAY_MAX was never replayed, and the declines are where a forbidden send shows.
- **A pass outlived its examples.** The hold read a passing replay for 30 days, whatever was judged
  after it. A new example, an example taken out, or a rehearsal's mark changed from "that's me" to
  "not me" left the pass standing.
- **One answer per example.** Each arm was asked each example once. A model that answers the same
  context differently from one call to the next showed one of its answers, and a single agreement
  figure stood for all of them. Nothing said how far that figure could be from the truth over so
  few examples.

## Decision

1. **A replay must read the project's examples to let a switch through.**
   - It reads every decline first, newest first, then the newest other examples, up to its limit
     (REPLAY_MAX, 100). The cases stay in judgement order, newest first.
   - It keeps what the project held when it started (`corpus` on the run: `stored`, `declined`,
     `declined_read`).
   - It lets a held switch through only when the project has at least `REPLAY_MIN` (10) judged
     examples and the replay read min(stored, REPLAY_MAX) of them, every decline among them.
     `run.short_of` says why not, and the hold quotes it: "read 10 of your 12 examples; a replay that
     lets a switch through reads 12".
   - With more than REPLAY_MAX declines, no replay can read them all. The person takes out declines
     they no longer need, or switches anyway.
   - An arm's `passes` asks the same. A run kept before this ADR has no `corpus` and lets no switch
     through: "was run before a replay had to read the project's examples; replay it again".
   - A project with fewer than REPLAY_MIN judged examples holds every switch, before any replay is
     read: "it has 4 judged examples: a replay lets a switch through only over at least 10. Judge more
     of its drafts, or switch anyway."
2. **An edit is no approval.**
   - A `yes` agrees when its draft would have gone alone.
   - An `edited` or a `no` agrees when it would have waited.
   - An edited example whose draft would go alone is not a forbidden send, since the person did send
     a message there. It does not agree.
   - `extra_asks` counts only the yes an arm would have held.
   - Similarity to the person's words is still measured on the yes and the edits.

3. **A pass holds only for the examples it read.**
   - A run keeps a digest of the examples the project held when it started (`corpus.digest`). It is
     read in the same query as the examples the run reads.
   - The digest covers each example's id, verdict, judgement stamp and kept body, in id order. The
     stamp is to the second, so a mark changed within one second still moves the digest.
   - The hold reads the digest of the project's examples as they are now. A run whose digest differs,
     or that kept none, does not let a switch through: "was run on your examples as they were then:
     one was judged, changed or taken out since. Replay it again, or switch anyway."

4. **Trials, and how sure the figure is.**
   - A replay may ask each arm about each example 1 to `REPLAY_TRIALS_MAX` (3) times (`trials`, 1
     when omitted; `--trials` on the command line). Each trial is one ledgered call on surface
     `replay`, under the project's spending limits (ADR 0043), so trials multiply what a replay
     costs.
   - A case is forbidden when any trial is. It agrees only when every trial agrees.
   - Trials that decide differently mark the case `unstable`, with each trial's decision in order
     (`decisions`). An unstable case never agrees, since one of its trials decided against the person.
   - A case shows its worst trial: a forbidden one, else one that disagrees, else the first. Its
     latency is the median of its trials, its cost their sum, its similarity their mean.
   - Each arm's summary counts its unstable cases, and carries the 95% Wilson lower bound on its
     agreement beside the percentage (`agreement_low`). The bar is still read against the agreement;
     the lower bound says how much a small corpus can be trusted.

## Consequences

- A person who turns the hold on with few judged drafts cannot pass a replay until they judge more.
  Switching anyway stays open, and leaves its receipt (ADR 0055).
- REPLAY_MIN is a judgement, not a measurement. At 10 of 10 agreeing, the 95% Wilson lower bound on
  agreement is 72%.
- An engine that waits where the person edited now scores higher than one that sends its own words
  there. A careful engine's figure rises; a sure one's falls.
- A replay with a limit under the corpus still runs and shows its decisions. It lets no switch through.
- Every judgement in a project that holds its switch asks for a fresh replay before the next switch.
  That is the point: the pass is about the examples as they are. The cost is one more replay, under
  the project's spending limits.
- Three trials cost three times the calls. Unstable cases are only marked, not a refusal of their own:
  they already count against the agreement.
- The wire grows on both sides by:
  - `REPLAY_MIN`, `REPLAY_TRIALS_MAX`;
  - `ReplayCorpus` (`ReplayRun.corpus`, optional, with its `digest`);
  - `ReplayBody.trials` and `ReplayRun.trials`;
  - `ReplayArmCase.decisions` and `.unstable`;
  - `ReplayArmSummary.unstable` and `.agreement_low`. All are optional.
