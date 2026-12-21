# 0082 - Tone, voice, palette and locale extend Settings compatibly

Status: accepted
Date: 2026-12-21

## Context

The Lumen setup asks how Athena should write (four dials), whether she talks (text only, summaries
read aloud, or talking both ways, with a voice, a pace, how much she reads and how), and what hears
the person (Whisper on this computer, the system's speech service, or the keyboard, with a key held
to talk). It offers the Lumen palette and the UAE looks Pearl and Dune, and the owner chose Arabic
across the app. The daemon has the look (theme, text size, motion; ADR 0012) and Athena's manner
(length, warmth, challenge, check-ins; ADR 0040), and no voice, palette or locale.

## Decision

1. **The palette is a look row.** `Look.palette` is `lumen`, `pearl` or `dune` (lumen by default),
   stored, refused and broadcast exactly as the other three rows; an unknown stored value reads as
   lumen. Each window paints it as `data-palette` on the root; the palettes are one token layer.
2. **The locale is its own setting, and the direction is derived.** `POST /settings/locale` stores
   `en` or `ar`; `GET /settings` and the `settings` event carry `{locale, dir}`, with `rtl` for
   Arabic. Nothing else chooses a direction. The locale governs the app's own words; Athena answers
   in the language the person writes in, whatever it says.
3. **Tone has three parts.** `writing` is four dials of 0 to 4 (warmth, brevity, challenge,
   initiative); `talking` is the mode, the voice, the speed (0.8 to 1.2, the prototype's pace), the
   detail (gist, short, full) and the delivery (plain, friendly, warm); `hearing` is the mode and the
   hold-to-talk key, named as `KeyboardEvent.code` names it (`ControlRight`). `POST /settings/tone`
   takes any part of any of the three.
4. **The manner stays, and maps both ways.** Each manner field is three steps; a step reads as dial
   1, 2 or 3, and a dial reads back as the low step from 0 to 1, the middle at 2 and the high step
   from 3 to 4. Warmth reads warmth (plain, friendly, warm); brevity reads length the other way
   (detailed, balanced, brief); challenge reads challenge (rarely, sometimes, often); initiative
   reads check-ins (off, sometimes, often). Every manner survives the round trip. Until the dials
   are stored, `GET /settings` answers them read from the manner; storing dials writes the manner
   they map to beside them, so her instructions (`manner.instructions`) and `POST /settings/manner`
   keep working, and a client that knows only the manner sees no change. The rule that she never
   starts an emotional check-in holds whatever the dials say.
5. **Voice is on this computer, and nothing downloads unasked.** `GET /voice` names each component
   (the speaking voices, a hearing model) with its size and state; `POST /voice/install` takes the
   component and the size the person was shown, and a size other than what would download is
   refused. `POST /voice/speak` answers audio and `POST /voice/hear` answers words; neither stores
   the audio. The system speech service needs no download, and is marked as sending audio to its
   vendor's cloud. Voice settings are the tone's talking and hearing, not a second store.

## Consequences

- The palette and the locale are built now. The tone's writing dials are read now; storing the
  tone is the setup track's, and voice the voice track's; their routes answer 501 until then.
- The look in the export bundle and in a device's hello carries the palette, and the Settings view
  grows two keys. No route's existing answer loses or changes a key.
- A locale catalogue, Arabic copy and right-to-left layout are the shell and locale tracks'; the
  setting only carries the choice and the direction.
- Voice models are large (a speaking model of about 400 MB, a hearing model from 75 MB), so they are
  an optional extra the person installs, and the daemon's tests run on fakes.

Amended 2026-12-21: voice is [ADR 0069](0069-a-voice-hears-and-reads-and-never-writes.md)'s (`GET /voice`,
`POST /settings/voice`, `POST` and `DELETE /voice/install`, `POST /voice/hear` and `/voice/say`, and
`/voice/session` for the ChatGPT voice), so point 5's routes and types (`/voice/voices`,
`/voice/speak`, `VoiceComponent`, `VoiceOption`, `SpeakBody`, `HearBody`, `Heard`) are withdrawn, and
the `voice` event carries ADR 0069's `VoiceStatus`. The tone's talking and hearing stay as they are,
and map onto `/settings/voice`: talking's mode and voice onto `speak` and `voice`, its speed onto
`rate`, and hearing's mode onto `hear`.
