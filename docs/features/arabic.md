# Arabic - the window right to left, and her words in Arabic

Built 2026-12-22 (the port's locale track). Decision: [ADR 0089](../adr/0089-arabic-is-a-labelled-draft-read-right-to-left-in-her-words-too.md),
on the locale layer of [ADR 0087](../adr/0087-the-locale-layer-and-logical-properties.md).

**The Arabic is a draft.** No native speaker has reviewed it. It was written in Modern Standard Arabic
against the glossary below, then checked by back-translating a sample of every file, and fixed where it
read literally. The window says so wherever the language is chosen (`locale.ar.draft`).

## What it does

- **The language is chosen in the setup's Look menu.** It sits under Languages, with the draft note
  under العربية. It is stored by the daemon (`POST /settings/locale`, ADR 0082) and sets `lang` and `dir`
  on the window. The Settings page shows the key `locale.ar.draft` beside Arabic.
- **Every word of Lumen reads Arabic.** That is 1762 of 1762 keys, in the files below. A key added
  later reads English until it is translated.

  | file | keys |
  |---|---|
  | `ar.shell.ts` | 188 |
  | `ar.setup.ts` | 686 |
  | `ar.journey.ts` | 395 |
  | `ar.use.ts` | 331 |
  | `ar.develop.ts` | 154 |
  | `ar.locale.ts` | 8 |
  | `ar.voice.ts` | 0 (the voice track's file is empty on this branch) |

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
  - `format.ts`: every Intl formatter, `comma()`, `semicolon()` and `andList()`.
  - `t.ts`: `intlLocale()`, and the isolates around text slots.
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
- `locale/t.test.ts`: slot isolation.
- `gates/formatters.test.ts`: no formatter or `", "` join outside `locale/`, and Western digits with the
  Gregorian calendar in Arabic.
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

## Not translated yet

- **The daemon's words for the window.** These stay English under Arabic, in their own direction:
  - Develop's outcome, paths, timeline and carry list (`develop/view.py`, `develop/outcome.py`);
  - a card's title and fields (for example "Change this project's brief to: …");
  - a refusal's reason.

  Translating them needs either Arabic in the daemon or codes the window translates. That is a
  decision still to make.
- **The voices.** They speak English, so the samples play English.
- **The scripted engine's build-up golden paths.** They are English and labelled Simulated. A model
  told to write Arabic answers in Arabic.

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
