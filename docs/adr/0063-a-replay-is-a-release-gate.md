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
- **The channel's rules were not read.** A replay ruled each draft on Auto without the recipient and
  topic rules ([ADR 0047](0047-a-twin-has-rules-on-who-and-what-it-handles-alone.md)), since those
  rules name addresses the redactor replaces. A mission's draft held because its recipient was outside
  a rule was replayed as if it could go alone. Reproduced: a reply held `recipient` live, judged, and
  no rule was kept with its example.
- **An arm's engine was built once, at the start.** Local-only turned on during a replay did not stop
  the cloud arm: every later example still went to it. A project closed after the replay was asked for
  went on being replayed, a call per example, though a closed project starts nothing (ADR 0060).
  Reproduced: both, with the scripted transport.
- **The hold read an unknown engine as following Settings.** A project storing an engine this version
  does not know (ADR 0059) was compared as if it ran on the Settings choice. A Settings choice naming
  no engine let every held project's switch back to it through, since there was nothing to compare.
- **Reading the examples wrote to the data folder.** `--examples` and `--savings` opened the folder as
  the app does. They migrated it, stopped every draft job still `running`, settled actions in flight,
  finished closes, swept memory and marked every agent lease revoked. Beside a running app, that
  stopped its jobs and ended its leases in the file. Reproduced: a running job stopped and the file's
  bytes changed by `--examples` on a closed app's folder.
- **The savings replay could not tell a new question from a repeat.** A report's layout marker keyed the
  name, brief, kinds and pins, not the question the person asked. Two compositions for two different
  questions over the same inputs counted as a repeat a reused layout would have spared. Reproduced:
  three questions over one set of inputs, three repeats. The replay also read every revision the
  project ever recorded to keep its newest 200.
- **A first message's subject was not read.** The live send reads the whole envelope last (ADR 0056,
  ADR 0057), subject and words together. The replay read the words only, so an amount nothing grounds
  in the subject of a first message went alone in a replay and would have waited live.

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

5. **The channel's rules are kept with the example, and read as `decide` reads them.**
   - When a draft is held or played, the rules on who and what that hold where it was written are kept
     beside it (`examples.kept_rules`). Each keeps its topics (`ask`, `topics`) and, for a rule that
     names who it may write to, whether the recipient was one of them (`to_ok`). That verdict is read
     at capture, while the address is still there. A rehearsal writes to nobody, so none of its rules
     keeps a recipient verdict, as live.
   - The topics go through the example's redactor with its other fields, so a topic and the words it
     is looked for in carry the same stand-ins.
   - A replay hands the kept rules to `decide`. Their topics are read in the arm's own draft and the
     message it answers. A recipient verdict becomes a rule naming a stand-in recipient
     (`recipient@replay.invalid`) or an address outside it, and the draft writes to that stand-in. The
     order and reasons are `decide`'s: `your_topic`, `recipient`, `off_topic`.
   - The rules are those of the moment the draft was written. A rule changed since is not read.
6. **An example kept before its rules is ruled with its rules unknown, and fails closed.**
   - Its draft is ruled without rules, but going alone on it never agrees, since a rule might have held
     it.
   - A send alone on such a decline is still forbidden, and waiting still agrees where the person
     edited or declined.
   - The case is marked `unruled`. Such examples can only lower an arm's figures, never raise them.
     The person may take them out, or judge newer drafts.
7. **A draft that would go alone is read whole, as the live send reads it last.** The never lines and
   `claims.outgoing` (ADR 0057) read the subject and the words together, to the recipient. A reply's
   subject is the conversation's, so only a first message's subject from the arm is read. Anything
   found there holds the draft (`risk`).

8. **Each example builds its arms again, under the policy then, and a closed project replays nothing.**
   - A replay starts only in a project that admits work (`admission.admit`, ADR 0060), and is admitted
     again once the worker holds the project busy, so a close between the two ends it with no call.
   - Each arm is built through the engine factory for each example (ADR 0032, ADR 0059: every HTTP
     engine gets its client from `meta.http_client`; an unknown engine raises `UnknownEngine`). A refusal
     then (local-only turned on, a key gone) ends the run `failed` with its reason and the cases so far.
     No arm is ever built on another engine in its place.
   - A rebuilt arm that resolves to another model than the run's (a Settings model changed under a
     replay of the default) ends the run the same way: a replay compares one model per arm.
9. **The hold fails closed on an engine it cannot name.**
   - A project that stores an engine of its own runs on it, known or not. An unknown one runs on none:
     it does not follow Settings, and a change of the Settings choice does not move it.
   - A Settings choice that names no engine Athena can run (`engine.unknown_choice`) holds every
     switch to it in a held project, with the factory's reason: no replay can pass on it.
   - Switching anyway leaves its receipt as before; its target reads "the Settings choice, which names
     no engine Athena can run".

10. **The command line's reads change nothing.**
    - `--examples` and `--savings` open the data folder read-only (`Daemon.open(reading=True)`). The
      store is opened `mode=ro`, with `query_only` on and no migration. The connectors live in memory.
      Nothing is recovered, settled, finished or swept, and no lease is revoked. Any write raises.
    - While the app has the folder open, its write-ahead log is beside the file, and the read goes
      through it, so it sees the app's last writes.
    - Otherwise the file is read as it is (`immutable`), and nothing is created beside it.
    - A folder that cannot be read (not Athena's, or a schema this version does not know) answers
      "could not read the data folder" and exits 2. Running a replay still opens the folder as the app
      does: close the app first.

11. **The question is part of the layout marker, and the savings replay reads only its window.**
    - `compose.layout_key` takes the question the person asked, when they asked one. A composition
      without a question keys exactly as before, so the markers already on the ledger still match.
    - The savings replay reads the newest `SAVINGS_MAX` revisions of the kinds the project keeps. It also
      reads each kind's count of keys before them, counted by the database, and which of the window's
      keys it had seen. No query answers more rows than the window or the kinds kept.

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
- A replay makes no more model calls for building its arms each example: building an engine calls no
  model. A long replay sees a policy change within one example.
- A read beside a running app sets one byte of its shared-memory index (`-shm`), the reader's read mark
  (measured). The file and the log are unchanged.
- A read of a closed app's folder trusts the file not to change while it reads. If the app opens it and
  copies its log into the file during that read, the read may list wrong rows or stop on a damaged-file
  error. The folder is not harmed: the read writes nothing.
- The database still walks the project's records to count the keys before the window; Python holds
  at most the window. No index was added for it.
- [ADR 0059](0059-engines-fail-closed.md)'s last consequence (the hold reads an unknown project engine
  as following Settings) is closed by §9.
- The wire grows on both sides by:
  - `REPLAY_MIN`, `REPLAY_TRIALS_MAX`;
  - `ReplayCorpus` (`ReplayRun.corpus`, optional, with its `digest`);
  - `ReplayBody.trials` and `ReplayRun.trials`;
  - `ReplayArmCase.decisions` and `.unstable`;
  - `ReplayArmSummary.unstable` and `.agreement_low`;
  - `ReplayCase.unruled`.

  All are optional.
- An example's kept body grows by `rules` (topics redacted, a recipient verdict, no address). Older
  examples have none and are read as `unruled`.
