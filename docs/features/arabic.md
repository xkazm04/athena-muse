# Arabic - the window right to left, and her words in Arabic

Built 2026-12-22 (the port's locale track). Decision: [ADR 0089](../adr/0089-arabic-is-a-labelled-draft-read-right-to-left-in-her-words-too.md),
on the locale layer of [ADR 0087](../adr/0087-the-locale-layer-and-logical-properties.md).

**The Arabic is a draft.** No native speaker has reviewed it. It was written in Modern Standard Arabic
against the glossary below, then checked by back-translating a sample of every file, and fixed where it
read literally. The window says so wherever the language is chosen (`locale.ar.draft`).

## What it does

- **The language is chosen in the setup's Look menu.** It sits under Languages, with the draft note
  under العربية. It is stored by the daemon (`POST /settings/locale`, ADR 0082) and sets `lang` and `dir`
  on the window. Settings' Look offers it too, with the same sentence (`locale.ar.draft`) under
  العربية; both write the same local key and the same daemon setting (`prefs.ts`, `persistToSettings`).
- **Every word of Lumen reads Arabic.** That is 6284 of 6284 keys on 2026-12-27, the largest files below
  (`scripts/locale-missing.mjs --counts` has them all). A key added
  later reads English until it is translated.

  | file | keys |
  |---|---|
  | `ar.shell.ts` | 310 |
  | `ar.meeting.ts` ([the first meeting](first-meeting.md): everything she says there, and its cards) | 532 |
  | `ar.setup.ts` | 778 |
  | `ar.journey.ts` | 411 |
  | `ar.use.ts` | 353 |
  | `ar.develop.ts` | 183 |
  | `ar.places.ts` (home, projects, a project's page, memory, her book, chores) | 505 |
  | `ar.golden.ts` (a built-up project's workspace in Use: its panels waiting for a first reading) | 54 |
  | `ar.settings.ts` | 552 |
  | `ar.settings.devices.ts` | 274 |
  | `ar.settings.people.ts` | 155 |
  | `ar.twins.ts` | 354 |
  | `ar.voice.ts` | 61 |
  | `ar.locale.ts` | 10 |

- **Type.** Arabic is set in Noto Kufi Arabic, bundled, with no CDN.
  - It is never letter-spaced or upper-cased.
  - It has a line height of 1.6, and 1.3 for figures.
  - Mono labels set in Kufi and the sans face.
  - Sizes use the type tokens, with the 12 px floor.
- **Figures and dates.** They use Western digits and the Gregorian calendar
  (`ar-u-ca-gregory-nu-latn`). Lists are joined with the Arabic comma.
- **Mirroring.** The frame mirrors whole. Sequences read right to left. Chart axes, maps, pictures,
  the seal and keyboard keys keep their direction. Data (names, briefs, her replies) shows in its own
  direction, and an English name inside an Arabic sentence is isolated. What the person types reads
  in its own direction, line by line.
- **Her words.** Under Arabic, her instructions carry one `## Language` section. It applies to a chat
  turn, the build-up's plan and reading, and the report's arrangement. Twins are never told. The
  scripted engine answers in Arabic, labelled محاكاة. The voices speak English.

## How it works

- `apps/desktop/src/lumen/locale/`
  - `ar.<track>.ts` beside each `en.<track>.ts`, joined in `ar.ts`.
  - `entry.ts`: the six-form plural type.
  - `check.ts`: the problems the catalog test looks for.
  - `kept.ts`: each Intl formatter is made once per locale and options and kept.
  - `format.ts`: every Intl formatter (`numberFormat`, `dateFormat`, `relativeFormat`), `comma()`,
    `semicolon()` and `andList()`. Places, Settings and the twins format through it. `usdOf()` and
    `dollarsOf()` set a sum in dollars as one left-to-right unit under Arabic ("$1,234.50"; Arabic's own
    pattern would lay out as "$US 1,234.50").
  - `t.ts`: `intlLocale()`, the isolates around text slots, and `wordsDir(text)`: "auto" for words
    with no Arabic letter (a reason or a note from the daemon), so they read in their own direction;
    `isolated(text)` keeps such words in their own direction inside a line of the reader's own
    (" · reason") while the line stays one text.
- `apps/desktop/scripts/locale-missing.mjs`: the keys Arabic lacks, per file.
  - `--counts` prints only the counts.
  - `--stub` prints the missing entries as comments, ready to translate.
  - `--json` prints them as JSON.
  - `--strict` exits 1 when a key is missing.
- `src/lumen/theme/fonts.css` and `tokens.css`: Kufi in every stack, and the Arabic rules.
- `src/athena/language.py`: her `## Language` section. It is read by `turn.py`, `buildup/reading.py`
  and `report/compose.py`; `engine/scripted.py` answers to it.

## Verified

- `locale/catalog.test.ts`:
  - every Arabic file against its English file;
  - unknown keys, slots, plural forms, digits and Latin names;
  - a missing key reads English.
- `locale/t.test.ts`: slot isolation, `wordsDir()` and `isolated()`.
- `gates/formatters.test.ts`: no formatter or `", "` join outside `locale/`, and Western digits with the
  Gregorian calendar in Arabic, relative times and dollars included.
- `tests/test_language.py`:
  - English instructions are unchanged;
  - the section reaches the core and project frames once, from the next turn;
  - the build-up and report prompts carry it;
  - the scripted engine answers in Arabic and stays labelled;
  - no twin reads it.
- Driven in Chromium against a scripted daemon, in Arabic, in Lumen and Pearl, at 1280 × 720,
  1366 × 768, 1440 × 900 and 1920 × 1080. The run covered:
  - the setup's steps and its Look menu;
  - a build-up of each archetype with its blueprint;
  - Use at L0, L1 and L2, and its blueprint;
  - the three reply placements, the sheet, the dock and Develop.

  Each run had 35 scenes. Across all eight runs there was:
  - no text under 12 px;
  - nothing clipped;
  - no console error;
  - no request beyond loopback;
  - `dir="rtl"` in every scene.

  The English left on screen was data (the fixture project, the scripted engine's golden paths) and
  the daemon's own words, listed below.
- The tracks merged later, driven the same way in Arabic in Lumen on the showcase (`showcase_fixture.py`
  served on loopback), with the twins' invented example and the settings tests' devices standing in
  for routes the showcase does not serve, and golden paths 3 and 5 built up on a fresh scripted daemon
  (Decide the rest, then the signature). 31 scenes at 1366 × 768 and 1920 × 1080, and the 24 dense
  ones at 1280 × 720: home, every project, a project's page (in Use and delivered), memory, her book,
  the chores and a chore; Settings and each of its eleven items; the twins, a twin, its voice, a
  mission, a draft and a new twin; the voice strip held; a built-up project's Use and its first
  panel at L1. In all three runs there was:
  - no text under 12 px;
  - nothing clipped;
  - no English line laid out right to left (a closing mark on the wrong side);
  - no request beyond loopback;
  - `dir="rtl"` in every scene;
  - no console error but the daemon's 501 for WhatsApp, which is how it says WhatsApp has nothing to
    connect (Settings' accounts read it as the reason).

- **The codes, walked** (22 Dec 2026) in headless Chromium on the showcase (`showcase_fixture.py` served
  on loopback, Vinohrady closed for the refusal), at 1366 × 768 and 1280 × 720, in English and Arabic,
  the window as it was before the codes (ec0907b) against the same daemon, then after. Latin words left
  on screen under Arabic, counted from the page's text at 1366 × 768 (1280 × 720 within 2 of each):

  | Scene | Before | After | What is left |
  |---|---|---|---|
  | Develop, delivered Papertrail | 207 | 81 | data: the report's titles, record kinds, sources, a receipt's summary, the build-up's own reason |
  | Develop, Grow chosen | 249 | 115 | data, and the build-up's questions in the timeline (written by the model) |
  | The sheet, a Relay card | 123 | 121 | the fixture's card titles (data), a generic card's argument names and values |
  | A refusal, a turn in a closed project | 93 | 75 | the project's panels (data); the refusal reads Arabic |
  | Settings, the engines | 121 | 83 | engine, program and variable names; the local model's and a probe's own words |
  | The twins | 8 | 8 | the showcase has no twin; the twins' coded lines are held by the fixture test |

  No text under 12 px in any scene. One element clipped in both runs alike: Develop's "From start to
  last action" label at 1280 × 720 in English, and Settings' "Engine" crumb; neither is new. No console
  error from the app; the browser logged the daemon's 409 (the refusal walked), and Settings' 501 and
  404s for routes it does not serve, before and after alike.

## The daemon's words, as codes

The daemon sends a code with its values beside each line it writes for the window, and the window words
it through the catalog, in English and Arabic alike (see [Decisions](#decisions)).

- **The registry.** `src/athena/codes/` holds every code with its English, by area. `said(code, **values)`
  gives the English and the phrase together, so the English the daemon keeps beside a code is the
  English the code means. `uv run python -m athena.codes` writes `lumen/locale/codes.json` for the
  window's test, and `en.codes.ts` from the same registry.
- **The catalog.** `en.codes.ts` (the registry's own English, generated: `tests/test_codes.py` fails when
  it was edited by hand or not rewritten after a code changed) and `ar.codes.ts`, each key `codes.` and
  the code.
- **The window.** `lumen/locale/said.ts`: `said(english, phrase)` words one field, `worded(answer)` every
  field with a code beside it at any depth, `refusal(e, fallback)` a refusal. Values are formatted by
  `format.ts`: an ISO day in the reader's calendar, `usd` as dollars, a list with the locale's comma, a
  phrase inside a phrase. A code the catalog does not know shows the daemon's English, isolated in its
  own direction.
- **Covered.** Develop's outcome, suggestion, paths, timeline, carry list, kit, run bars, closing's lists
  and signatures, and the retention statement (what a project keeps, what closing stopped, what erasing
  does). A card's title as her turn, her browser and a twin file it, the outside agent who asks, and
  the action each card signs (`action.<name>`, rulebook's own words): in the sheet, the dock and the
  places. A card stores its code beside its label (`cards.label_code`); one filed before reads as
  filed. A refusal: a closed project's, naming what it refuses, and the sentences said word for word
  (Athena busy, a closed project staying closed, Develop before delivery, a project not there) carry
  `reason_code` without their callers naming it (`ApiError` looks the sentence up); a stream's error
  carries it too. Every refusal helper in the window words it (`refusal()`), and a daemon that did not
  answer at all is said in the window's own words (`locale.unreachable`).
- **And the rest.** An engine's missing key or program and a plan engine's sign-in (`reason_code`,
  `sign_in_reason_code`); a connected account's sign-in, where it stands and why it failed
  (`detail_code`); a routine's skipped run (`note_code`); a twin's script, the sentences of its
  mission's note and why it is paused; what erasing a project removes. A line of several registered
  sentences is coded as their sequence (`sentences_of`); a line with any other sentence in it reads as
  written.
- **Direction.** A name or a record inside a sentence is isolated in its own direction (FSI); words in the
  reader's language inside it (a phrase in a phrase, a list of them) keep the sentence's (RLI), so a
  line that starts with a Latin name still reads right to left. So does a line put together out of isolated
  parts alone ("tomorrow, 4:16 PM"): FSI does not look into an isolate, and would set the hour before the day.

### The survey: each field and its code

Every field the daemon writes for a Lumen view to show, and what it carries beside it. `—` reads as
written: data, or words a model wrote.

| Field | Code beside it | Codes | Shown by |
|---|---|---|---|
| `Outcome.headline`, `.line`, `.missing`; `OutcomeFact.label`, `.value`, `.basis` | `*_code` | `develop.outcome.*`, `develop.measured`, `figure.*`, `span.*`, `count.*` | Develop's outcome band and column |
| `DevelopView.because`, `.why`, `.missing` | `because_code`, `why_code`, `missing_code` | `develop.suggest.*`, `develop.why.*`; a build-up's own `why` — | Develop's paths |
| `GrowStep.when`, `.label`, `.detail`; `GrowPreview.carry` | `*_code` | `develop.step.*`, `develop.carry.*`; the build-up's carry lines `common.text` | Grow's timeline |
| `NextQuestion.ask` | `ask_code` | `develop.ask.*` | Grow, Reuse |
| `KitLine.label`, `.detail`; `ReuseRun.label`, `.basis`; `ReusePreview.unit`, `.left_out` | `*_code` | `develop.kit.*`, `develop.run.*`, `develop.left.*`, `develop.missing.run` | Reuse |
| `ClosePreview.keep`, `.remove`, `.revoke` | `*_code` | `develop.keep.*`, `develop.remove.*`, `develop.origin.*`, `develop.revoke.*`, `develop.ended.*` | Close |
| `DevelopSignature.title`, `.checks`; `SignField.label`, `.value` | `*_code` | `develop.sign.*`, `develop.check.*` | the sheet, signing a path |
| `Retention.stopped`, `.elsewhere`, `.erase`; `RetentionLine.what`, `.kept` | `*_code` | `retention.*` | Develop's close, a project's erase |
| `ReusePlaybook.left_out` | `left_out_code` | `develop.left.*` | Reuse's playbooks |
| `Card.label` | `label_code` (stored, `cards.label_code`) | `cards.*`, `cards.asks`; records, facts, apps, grants, people, devices — | the sheet, the dock, home, her book |
| `Card.action` (a name) | none: the window words `action.<name>` | `action.*` | the sheet's Action field |
| `ErrorBody.reason`, a stream's `ErrorEvent.reason` | `reason_code` | `refusals.*` (a closed project's, busy, Develop before delivery, a project not there); the rest — | every refusal helper (`refusal()`), her reply |
| `ProbeSent.to`, `.credential`, `.framing`, `.cost`, `.not_sent` | `*_code` | `engines.sent.*` | the paper of the first message, the setup's try |
| `EngineOption.reason`, `.sign_in_reason` | `reason_code`, `sign_in_reason_code` | `engines.*`; a rule, a seal, a program's own words — | Settings' engines, the setup's engine |
| `ConnectFlow.detail` | `detail_code` | `connectors.*` | Settings' accounts, the setup's twin, a twin's connect |
| `RoutineRun.note` | `note_code` (on read) | `routines.skip.*`; a kind's own note — | a project's Routines drawer |
| `Mission.note`; `MissionBeat.label`; `TwinSummary.paused_because` | `note_code` (on read), `label_code`, `paused_because_code` | `twins.note.*`, `twins.beat.*`, `twins.paused.*`; a judged note — | the twins, a twin, a mission |
| `ReportView.reasons` | `reasons_code` | `report.reason`, `report.who.*`, `report.tile.*`, `report.rows.*`, `report.graph.*`, `report.gauge.*`, `report.matrix.*`, `report.map.*`, `report.gallery.*` (the figures in panels); an older reason `common.text` | the stage's chip for parts left out |
| a pin refused on a tile the person pinned (`ErrorBody.reason`) | `reason_code` | `report.tile.pinned` | her reply's part, pinned |
| a tool line in her reply, `PendingItem.line`, a build-up's stream line, her reply | — | | her reply, the waiting drawer, the build-up |

## Not translated yet

- **The daemon's words for the window.** These stay English under Arabic, in their own direction:
  - the title of a card filed elsewhere: a record kept ("Keep: …", `records/actions.py`), a fact from a
    turn that read something outside ("Keep this fact? …", `taint.py`), an app's tool, a connected app's
    or an outside agent's grant, a person admitted, a step in the devices' setup; and a generic card's
    fields (its own arguments, data);
  - a refusal's reason other than those above: most of the daemon's 698 raise sites still say theirs
    in English (a bad request's field, a key's problem, an engine's or a provider's own words), and an
    engine switch held by a replay (`replay/hold.py`);
  - a routine's note its own kind writes (outreach, stats, the inbox, watch: `routines/`), an engine
    stopped by a rule or a seal, a plan engine that could not be asked, the turn's stop when its engine
    lacks something (`engine/`, `spend.py`), a twin's note with a name in it (money asked for, handed
    back) or one the model judged, and the build-up's stream lines;
  - the tool lines in her reply ("Looked at her browser's tabs") and a pending item's line
    (`pending.py`).

  Each moves to codes the same way ([The daemon's words, as codes](#the-daemons-words-as-codes)).
- **The voices.** They speak English, so the samples play English, the setup's and Settings' alike;
  under Arabic both say so beside the button (`locale.voice.english`).
- **The scripted engine's build-up golden paths.** They are English and labelled Simulated. A model
  told to write Arabic answers in Arabic.

## Decisions

- **The daemon's words travel as codes** (the owner's answer of 22 Dec 2026, second round). ADR 0089 left
  two ways open: Arabic in the daemon, or codes the window words. Codes it is: the daemon sends
  `{code, values}` beside each line it writes for the window, and the window words it through its
  catalog in every language, English included.
  - *One shape, beside the field.* A field `x` gains `x_code` in its own shape (a phrase, a list of
    phrases, a map of phrases), so the contract change is additive. The English stays beside it, for
    logs, tests and any client that does not know a code yet.
  - *Values are plain data.* Numbers (`n` chooses the plural form), sums in dollars (`usd`), days as ISO
    dates, names and lists. A count or a span inside a longer sentence is a phrase of its own, because
    `t()` chooses one plural form per message. `common.text` carries data inside a list of her lines, and
    `common.sentences` joins sentences.
  - *One registry.* `athena.codes` holds every code and its English, and renders the English from it. Its
    export (`codes.json`) holds the catalog to it: the same English, and an Arabic entry filling the
    same slots for every code. A code the window does not know reads the daemon's English.
  - *What stays as written.* Her replies, a model's lines (the build-up's questions, a twin's judged
    note), a person's words and the project's data (names, titles, records, a receipt's summary) carry no
    code.
  - *Where it is worded.* Where a view reads the answer, as it renders (`worded()` in Develop's reads),
    so a change of language words it again; the stage, the bar, the dock and the sheet remount on it.

## For the reviewer

Start from the glossary, then the notes. The terms check (each glossary term rendered the same way in
every file) passed before this was committed.

### Voice

- Athena is she: feminine verbs and adjectives for her ("Athena تقرأ", "أنا جاهزة", "لستُ متأكدة").
- The person's gender is unknown. Prefer forms that read the same for both in unvocalized script:
  - verbal nouns for buttons (حفظ، إرسال، إلغاء، التوقيع);
  - "يمكنك", "لك", "مشاريعك";
  - the past tense.

  Where a second-person verb cannot be avoided (Ask Athena, Hold to sign), use the masculine generic,
  as Arabic interfaces do (اسأل، اضغط).
- What the person says is first person: "لا أعرف بعد", "بكلماتي".
- What the person says to Athena takes the feminine imperative: "اختاري عني".
- The twin (التوأم) is masculine: "يكتب", "لا يرسل".
- No diacritics, except:
  - tanween on adverbs (تقريبًا، دائمًا);
  - a shadda where it prevents a misreading (موقَّع).
- Punctuation:
  - Arabic comma ، question mark ؟ and semicolon ؛.
  - Quotes are «».
  - Colon, full stop, ellipsis and the middle dot stay as they are.
- Digits stay Western. `{from} → {to}` becomes `{from} ← {to}`. Key names stay Latin (B, U, D, Esc,
  Enter).
- Names stay Latin: Athena, Lumen, Anthropic, Claude, OpenAI, ChatGPT, Codex, Gmail, Google, Outlook,
  Microsoft, Slack, WhatsApp, Whisper, Kokoro, API, MCP, and the voice names. People's names in samples
  are written in Arabic script (Mara → مارا).
- "Simulated" is always said: محاكاة.

### Glossary

| English | Arabic |
|---|---|
| project / projects | مشروع / مشاريع |
| Setup / First run | التهيئة / التشغيل الأول |
| Settings | الإعدادات |
| engine / model | المحرك / النموذج |
| tone | الأسلوب |
| twin / your twin | التوأم / توأمك |
| blueprint | المخطط |
| panel / panels | لوحة / لوحات |
| the stage | مساحة العرض |
| layer / Overview | طبقة / نظرة عامة |
| phase | مرحلة |
| Build-up / a project's build-up | البناء / بناء المشروع |
| Use / Develop | الاستخدام / التطوير |
| Delivered / After delivery | تم التسليم / بعد التسليم |
| Closed / Archived / archive | مغلق / مؤرشف / الأرشيف |
| Simulated | محاكاة |
| scripted engine | محرك بردود مكتوبة مسبقًا |
| showcase | عرض توضيحي |
| Blueprint / Replies / Look / Pages (chips) | المخطط / الردود / المظهر / الصفحات |
| Pearl / Dune (looks; Lumen stays Latin) | لؤلؤ / كثبان |
| question box / the dock | خانة السؤال / الشريط السفلي |
| One thing / Today / Everything / Panels (Home) | أمر واحد / اليوم / كل شيء / اللوحات |
| asleep (a project) | نائم |
| Ask Athena | اسأل Athena |
| signature / sign / signed | التوقيع / يوقّع / موقَّع |
| Hold to sign | اضغط مطولًا للتوقيع |
| trusted frame | الإطار الموثوق |
| card | بطاقة |
| Decline / Declined | رفض / رُفض |
| receipt / receipts | إيصال / إيصالات |
| record / records | سجل / سجلات |
| report / part of the report | التقرير / جزء من التقرير |
| version / roll back | نسخة / الرجوع إلى نسخة سابقة |
| pin / pinned | تثبيت / مثبّت |
| rule / rules | قاعدة / قواعد |
| source / sources | مصدر / مصادر |
| what waits on you | ما ينتظرك |
| memory / fact / conversation | الذاكرة / معلومة / محادثة |
| What I'll remember / forget | ما سأتذكره / النسيان |
| outcome (of a project) | الحصيلة |
| Grow / Reuse / Close (paths) | التوسيع / إعادة الاستخدام / الإغلاق |
| playbook / playbooks | دليل عمل / أدلة عمل |
| retention | الاحتفاظ |
| question / answer | سؤال / إجابة |
| Decide for me / Decide the rest for me | اختاري عني / اختاري الباقي عني |
| Not sure yet / In my own words | لا أعرف بعد / بكلماتي |
| I suggest / Suggested | أقترح / مقترح |
| Why I ask | لماذا أسأل |
| Locked / Needed | مقفل / مطلوب |
| Planned / Not built yet | مخطط له / لم يُبنَ بعد |
| est. (after the figure) | تقديرًا |
| plan (a subscription) | اشتراك |
| API key / key vault | مفتاح API / خزنة المفاتيح |
| sign in | تسجيل الدخول |
| test call | اتصال تجريبي |
| monthly limit / spend | الحد الشهري / الإنفاق |
| writing / talking / hearing | الكتابة / التحدث / الاستماع |
| warmth / brevity / challenge / initiative | الدفء / الإيجاز / الاعتراض / المبادرة |
| voice (audio) / a twin's voice (style) | الصوت / أسلوبك |
| draft / first sketch (a blueprint's) | مسودة / تصوّر أولي |
| brief (a project's) | موجز |
| channel / chat / email | قناة / الدردشة / البريد الإلكتروني |
| limits (a twin's) / private matters | الحدود / الأمور الخاصة |
| Connected / connect / did not connect | متصل / ربط / تعذّر ربط |
| Read-only | للقراءة فقط |
| workspace | مساحة العمل |
| routine | مهمة دورية |
| connector / connected app / agent | موصل / تطبيق متصل / وكيل |
| this computer / Kept on this computer | هذا الحاسوب / محفوظ على هذا الحاسوب |
| intake: interview / pick / calibrate / sort / place | مقابلة / الاختيار من أمثلة / تصحيح عينات / فرز ما يهم / التحديد على خريطة |
| archetypes: flow / pipeline / matrix / canvas / map / ledger / timeline | تدفق / خط مراحل / مصفوفة / لوحة رسم / خريطة / دفتر / خط زمني |
| Try again / Back / Close / Send / Change / Start / Cancel / Save | إعادة المحاولة / رجوع / إغلاق / إرسال / تغيير / البدء / إلغاء / حفظ |
| home | الرئيسية |
| chore / chores | عمل جاهز / أعمال جاهزة |
| the library / area / proven | المكتبة / مجال / مُجرَّب |
| her book / page | كتابها / صفحة |
| core (the place outside projects) / core memory | المساحة الأساسية / الذاكرة الأساسية |
| mission (a twin's) | مهمة (a routine stays مهمة دورية) |
| device / paired / pair / unpair | جهاز / مقترن / إقران / إلغاء الإقران |
| revoke (a device, an agent) | إلغاء الوصول |
| person / people / share / invite / withdraw | شخص / أشخاص / مشاركة / دعوة / سحب |
| outbox / inbox | الصادر / الوارد |
| site / app / outside agents | موقع / تطبيق / الوكلاء الخارجيون |
| erase / forget / restore | حذف / نسيان / استعادة |
| a priced model call / an app's tool call | اتصال / استدعاء |
| hold to talk / read aloud / a voice conversation | اضغط مطولًا للتحدث / القراءة بصوت مسموع / محادثة صوتية |
| microphone / speaker | الميكروفون / مكبر الصوت |
| account / budget / cost / usage | حساب / الميزانية / التكلفة / الاستخدام |
| backup / export / storage / data folder | نسخة احتياطية / تصدير / التخزين / مجلد البيانات |
| sealed / ledger | مختوم / دفتر الحسابات |
| live / paused (a twin) / level: Review, Assist, Auto | نشط / متوقف مؤقتًا / المستوى: مراجعة، مساعدة، تلقائي |
| bar (a twin's) / dress rehearsal / practice page | العتبة / تجربة تمهيدية / صفحة تدريب |
| a chore's bench / rehearse it | المنصة / اختبار |
| a panel "will show" / not read yet / feeds | ستعرض / لم تُقرأ بعد / تغذّي |

### Notes for the native pass

- **Register.** These need a native ear:
  - the setup's hello title "تعرّف على Athena" (a masculine imperative);
  - the tone presets, written feminine for Athena ("زميلة هادئة");
  - the scripted engine's Arabic lines in `engine/scripted.py`.
- **Terms.** These words are deliberately different:
  - the twin's "voice" is أسلوبك (its style); صوت is kept for audio;
  - a receipt's outcome is النتيجة, while a project's outcome is الحصيلة;
  - "the surface" is الواجهة.
- **Plurals.**
  - The `two` forms of `use.kinds.*` are plural rather than dual, because the dual of some kinds reads
    stiffly.
  - `journey.bp.panels` gives "2 لوحتان" where the count is shown beside the noun.
  - Nouns a model returns for calibrate samples have only one/other forms (`calibrate.tsx`).
- **Samples to localise.**
  - Prices are given in dirhams (درهم), where the English sample used Kč.
  - The rain sample in the tone step.
  - WhatsApp's menu labels («تصدير الدردشة»، «بدون وسائط») should match the Arabic app.
- **Agreement.** `setup.twin.m.chip.asks` needs a check.
- **The tracks merged later** (places, Settings, devices, people, the twins, voice). These need a
  native ear first:
  - `places.core` (المساحة الأساسية), a new place name; `places.book.title` (حديثك في {name}) beside
    محادثة for memory's exchanges; `places.chore.unproven` (لم يُجرَّب بعد);
  - `twins.live.go` (إصداره, the wallet's "issue"; تفعيل is the alternative), `twins.practice`
    (تجربة تمهيدية; بروفة is the everyday word), `twins.doc.sub` (the pencil and the ink),
    `twins.mark.me` (تشبهني);
  - `settings.refused.what` reads well only because every `{what}` is a noun phrase;
    `settings.engine.about.never`; a second-person verb that looks like Athena's "she" when
    unvocalised (تتذكر), told apart with «أنت», «هي» or the passive;
  - `settings.devices.room.*` (سعة كافية / محدودة / لا سعة), `settings.devices.never` inside
    `mem.last`, `settings.people.member.state.removed` (أُزيل, masculine generic);
  - `voice.key.*`: the Windows keys as «مفتاح Windows الأيمن».
- **Counts the English does not inflect.** `settings.people.member.removed`, `twins.auto.ends`,
  `twins.sample.meta` and `places.agents.p.long` carry a number outside a plural entry; the Arabic
  says them as «label: {n}», so any number reads right.
- **Type.** Noto Kufi Arabic draws a final ي without its dots, as Kufi does («ينبغى»). A reader in the
  UAE may read it as ى; if the reviewer prefers the dots, Noto Sans Arabic is the alternative.
- **Fixed in the own review pass.**
  - "let go" for memories now reads نُسيت. It read تُركت, and the zero form could be read as "none
    left".
  - "Preparing the access" now reads جارٍ تجهيز صلاحيات الوصول.
  - The voice note is now تُسمع العينات بصوت هذا الحاسوب.
  - The key-billing reason is now المفتاح يُدفع عن كل طلب.
  - "never by the model" now reads ولا يحسبه النموذج أبدًا.
  - The forgetting note is now النسيان يجري على هذا الحاسوب، ولا رجعة فيه.
  - Calques with يتم were rewritten, for example تعذّر ربط Gmail.
  - The blueprint's first sketch is now تصوّر أولي, so it does not clash with a twin's مسودة.
  - Across the later files: "erase" is حذف everywhere (Settings had محو), a priced call is اتصال
    everywhere (Settings had طلب), "sealed" is مختوم (two lines had محفوظ بإحكام), a twin drafts
    بأسلوبك in the setup too (it had بصوتك), and a routine that ran reads نُفّذت (it had عملت).
  - The older frame is gone, so home's line and the Pages menu's say where the twins, devices and
    Settings are (each on a page of its own), in English and Arabic; an empty Use points to the
    project's own page («صفحته» in the steps), not a classic one.
- **Home** (2026-12-27, `ar.home.ts`) is new and unread by a native speaker. She speaks of herself in the first person, and
  of what waits as بانتظارك. Worth a look: the names of the kinds (أمر واحد، اليوم، كل شيء، اللوحات), a project asleep
  (نائم), the words for how she is (تستمع، تعمل، تتحدث، لا يمكن الوصول إليها), and مساء الخير for the afternoon as well.
