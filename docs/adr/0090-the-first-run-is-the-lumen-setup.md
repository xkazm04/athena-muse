# 0090 - The first run is the Lumen setup, and what it stores lives in the daemon

Status: accepted
Date: 2026-12-21

## Context

The port's setup track replaces the main window's first run (`FirstRun.tsx`: welcome, a Meta key,
ready) with the prototype's setup: engine, tone and twin, one question at a time, with Athena's
blueprint behind it (DESIGN.md "First run: setting up Athena"). Three things it asks have no backend
yet: storing the tone (ADR 0082 named `POST /settings/tone`), one monthly cap over every project
(ADR 0083 named `GET POST /spend`), and a twin that is the person's own, where every twin belongs to
a project (ADR 0008) and never to the core. Voice on this computer is being built on another branch
with its own settings rows, and the chat channels (Slack, WhatsApp) and Outlook answer 501 until the
channels track lands.

## Decision

1. **The first run is `#setup/engine`.** With no engine key and no Skip, the app boots into the Lumen
   setup instead of `FirstRun`. Skip stays: it is kept on this computer, as before, and goes to the
   projects. Settings' "Show the welcome again" opens the setup; nothing already set changes.
2. **The tone is stored in Settings rows (ADR 0082, 3 and 4).** `POST /settings/tone` takes any part
   of writing, talking and hearing, all or none. Storing the writing dials writes the manner they map
   to beside them, in one transaction, so her instructions and `POST /settings/manner` keep working.
   The stored dials are read back only while the manner still maps from them; once the manner was
   changed on its own, the dials read from the manner again, so the two never disagree.
3. **Talking and hearing go through one seam.** `athena.tone.voice_of` and `athena.tone.set_voice`
   are the only code that reads or writes them. Until the voice feature is merged they keep their own
   rows; at the merge they point at that feature's choice instead: talking `text` is speaking off and
   `summaries` or `talk` speaking on this computer; a voice `heart`, `bella`, `emma` or `george` is
   that feature's `af_heart`, `af_bella`, `bf_emma`, `bm_george`; a speed of 0.8 to 1.2 is a rate of
   80 to 120; hearing `whisper` is hearing on this computer, `system` the cloud service (audio leaves
   the computer), `type` hearing off. Detail, delivery and the hold key stay tone rows, and so does
   which of `summaries` and `talk` was chosen while speaking is on.
4. **One cap over every project, on metered engines only (ADR 0083, 5).** The cap is a Settings row.
   A metered call passes its project's caps and this one in the same transaction that holds its
   estimate, so two calls cannot both take the last of it. An engine on the person's plan or on this
   computer is never metered and never refused by it, and `GET /spend` names each with why. The setup
   asks for a cap only when the engine is a key ($5 to $50, $10 suggested).
5. **The setup's twin is the person's own, in a project of its own.** A twin is made with
   `POST /twins {space_id: ""}`, as the twins page makes one: the daemon gives it its own project,
   never the core. Twins and chores are unchanged. The setup remembers on this computer which twin it
   made, and shows a twin made elsewhere in the summary without taking it over. Its limits map onto
   what twins already enforce: every channel stays at Review, so sending alone and writing to someone
   new are both locked (every draft waits for a signature); a topic that asks first is a rule's `ask`
   on Gmail (ADR 0047). Chat and Outlook show the channels track's reason until it lands.
6. **Only the walk itself stays on this computer.** Which answers Athena decided, which were marked
   Not sure yet, and "Not now" on the twin are kept in the window's own storage: they describe the
   person's walk through the screens, not a setting. The engine, the key, the cap, the tone and the
   twin are the daemon's.
7. **What the setup cannot do yet says so.** Trying an engine before choosing it answers 501 until the
   engines track lands: the test call then runs right after the signature, on the engine just chosen.
   Voices and spoken samples show the voice feature's reason. Private matters are not asked: the
   default "ask you first" is shown as planned, because nothing tells a private request from another
   yet.

## Consequences

- `routes_planned.py` loses `settings_tone` and `spend`. `GET /settings` answers the stored tone.
- A call on the Claude API (and, once built, OpenAI's) can now be refused by the cap over every
  project as well as by its own project's; the reason says which.
- `FirstRun.tsx`, its Meta-key probe and their tests retire; the skip flag moves to its own module.
- The voice merge changes only the two seam functions; nothing in the setup's screens moves.
