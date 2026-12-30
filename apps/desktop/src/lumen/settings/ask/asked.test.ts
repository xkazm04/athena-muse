// @vitest-environment node
// Thirty sentences as a person writes them, some in Arabic and some with a slip of the pen, each with the setting it
// must bring first. Where two are equally right, both are named.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AR_FILES } from "../../locale/ar";
import { en } from "../../locale/en";
import { find, indexOf } from "./find";
import { type Control, GROUP_OF, type Group, PLACE } from "./model";

/** The settings that are not of the daemon's catalogue: their names here, and the words they show. */
const OWN: Record<string, [name: string, item: keyof typeof GROUP_OF, hint?: string]> = {
  engine: ["settings.t.engine", "engine"],
  keys: ["settings.t.keys", "engine"],
  local: ["settings.local.label", "engine", "settings.local.hint"],
  others: ["settings.t.others", "engine", "settings.h.others"],
  style: ["settings.t.style", "manner"],
  name: ["settings.manner.name", "manner"],
  checkins: ["settings.t.checkins", "manner", "settings.manner.checkins.hint"],
  speak: ["settings.t.speak", "voice", "settings.h.speak"],
  hear: ["settings.t.hear", "voice", "settings.voice.hear.hint"],
  "account.gmail": ["settings.accounts.gmail", "accounts", "settings.accounts.how.gmail"],
  "account.outlook": ["settings.accounts.outlook", "accounts", "settings.accounts.how.outlook"],
  "account.notion": ["settings.accounts.notion", "accounts", "settings.accounts.how.notion"],
  "account.slack": ["settings.accounts.slack", "accounts", "settings.accounts.how.slack"],
  links: ["settings.links.title", "links", "settings.h.links"],
  people: ["settings.t.people", "people", "settings.h.people"],
  type_scale: ["settings.look.scale", "look"],
  palette: ["settings.look.palette", "look"],
  locale: ["settings.look.lang", "look"],
  motion: ["settings.look.motion", "look"],
  effects: ["settings.look.effects", "look"],
  reply: ["settings.t.reply", "look"],
  theme: ["settings.t.theme", "look"],
  form: ["settings.t.form", "look", "settings.h.form"],
  retention: ["settings.t.retention", "data"],
  export: ["settings.data.export", "data", "settings.data.export.hint"],
  folder: ["settings.data.where", "data"],
  erase: ["settings.data.erase", "data"],
  devices: ["settings.devices.title", "devices", "settings.h.devices"],
  between: ["settings.t.between", "devices", "settings.h.between"],
  spend: ["settings.spend.title", "spend", "settings.h.spend"],
  costs: ["settings.costs.title", "costs", "settings.h.costs"],
};

const python = readFileSync(fileURLToPath(new URL("../../../../../../src/athena/usage/params.py", import.meta.url)), "utf8");
/** What the daemon calls its settings: the page finds them by that too. */
const LABEL = new Map([...python.matchAll(/\bParam\(\s*"([a-z_.]+)",\s*"([^"]+)"/g)].map((m) => [m[1]!, m[2]!]));

function pageIn(words: Record<string, unknown>) {
  const say = (key: string | undefined) => (key && typeof words[key] === "string" ? (words[key] as string) : "");
  const make = (id: string, group: Group, title: string, hint: string, label?: string): Control => ({ id, label, group, topic: "own", item: null, title, hint, words: say(`settings.f.${id}`), value: null, raw: null, way: { kind: "away", go: () => undefined } });
  const all = [
    ...Object.entries(OWN).map(([id, [name, item, hint]]) => make(id, GROUP_OF[item], say(name), say(hint))),
    ...[...PLACE].map(([id, { group }]) => make(id, group, say(`settings.s.${id}`), "", `${LABEL.get(id) ?? ""} ${id.replace(/[._]/g, " ")}`)),
  ];
  return indexOf(all, (c) => say(`settings.g.${c.group}`));
}

const PAGE = { en: pageIn(en), ar: pageIn(Object.assign({}, ...Object.values(AR_FILES))) };

const ASKED: [language: keyof typeof PAGE, sentence: string, ...first: string[]][] = [
  ["en", "she talks too loud", "speak"],
  ["en", "I can't read this, it's too small", "type_scale"],
  ["en", "please stop reading my emails", "account.gmail", "account.outlook"],
  ["en", "don't disturb me after 9 in the evening", "partner_quiet_from"],
  ["en", "my laptop keeps falling asleep while she works", "keep_awake"],
  ["en", "is there a new version?", "update_check"],
  ["en", "I want to use my own OpenAI key", "keys"],
  ["en", "she asks too many questions", "asks_max", "questions_first"],
  ["en", "how much did I spend this month", "costs"],
  ["en", "don't send anything to the internet", "local"],
  ["en", "forget what I said last year", "retention"],
  ["en", "let my sister see the garden project", "people"],
  ["en", "stop sending me notifications", "notify_finds", "notices"],
  ["en", "use a cheaper model", "engine"],
  ["en", "she should be more direct with me", "style"],
  ["en", "I don't want her to keep a diary", "journal_on"],
  ["en", "where are my files stored", "folder"],
  ["en", "who draws the pictures", "pictures_generator"],
  ["en", "chnage the langauge", "locale"],
  ["en", "turn of the microfone", "hear"],
  ["en", "delet the old project", "erase"],
  ["en", "stop the animatons", "motion"],
  ["ar", "الخط صغير جدا ولا أستطيع القراءة", "type_scale"],
  ["ar", "أوقفي الإشعارات", "notify_finds", "notices"],
  ["ar", "لا تزعجيني في الليل", "partner_quiet_from"],
  ["ar", "هل يوجد إصدار جديد؟", "update_check"],
  ["ar", "أريد أن تكتبي بشكل أقصر", "style"],
  ["ar", "احذفي مشروعا قديما", "erase"],
  ["ar", "غيري اللعة", "locale"],
  ["ar", "صوتك مرتفغ", "speak"],
];

/** Written after the thirty, and asked before a word was changed for them. */
const MORE: typeof ASKED = [
  ["en", "can you stop talking to me all the time", "checkins"],
  ["en", "the letters are blurry and tiny", "type_scale"],
  ["en", "my computer gets hot", "effects"],
  ["en", "call me Sam", "name"],
  ["en", "I pay too much", "costs", "spend"],
  ["en", "search the web with google", "search_with"],
  ["en", "make a backup", "export"],
  ["en", "she takes forever to answer", "answer_max_s"],
  ["en", "work only between midnight and five", "night_from_hour", "night_until_hour"],
  ["en", "dont draw any pictures for designs", "lab_pictures", "pictures_generator"],
  ["en", "my eyes hurt at night", "palette", "type_scale"],
  ["en", "let claude desktop use her", "links"],
  ["en", "what do other ais think", "others"],
  ["en", "chage her voise", "speak"],
  ["en", "wite shorter", "style"],
  ["en", "notfications off", "notify_finds", "notices"],
  ["ar", "نظارتي لا تكفي، كبري الحروف", "type_scale"],
  ["ar", "لا ترسلي شيئا إلى الإنترنت", "local"],
  ["ar", "متى تكتب يومياتها", "journal_hour"],
  ["ar", "اربطي هاتفي", "devices"],
  ["en", "send a message to my other computer", "between"],
  ["ar", "ابحثي في الانترنيت", "search_with", "read_sites"],
  ["en", "my screen is too bright", "palette"],
  ["en", "how do I add a friend", "people"],
  ["en", "stop asking me so much", "asks_max", "questions_first", "checkins"],
  ["en", "make her voice slower", "speak"],
  ["en", "can she run offline", "local"],
  ["en", "connect outlook", "account.outlook"],
  ["en", "the fan is always on", "effects"],
  ["en", "wher is my data", "folder"],
  ["en", "how many projects can i have", "projects_max"],
  ["ar", "اجعلي الشاشة أغمق", "palette"],
  ["ar", "لا أريد صورا", "pictures_generator", "pictures_generate", "pictures_site"],
  ["ar", "انسخي بياناتي احتياطيا", "export"],
];

describe("a sentence as a person writes it", () => {
  it("is asked thirty times", () => expect(ASKED).toHaveLength(30));
  it.each([...ASKED, ...MORE])("%s: %s", (language, sentence, ...first) => {
    const found = find(sentence, PAGE[language]).map((h) => h.control.id);
    expect(first, `found ${found.slice(0, 4).join(", ") || "nothing"}`).toContain(found[0]);
  });
});
