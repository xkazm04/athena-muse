# Keys

A key of Meta, Anthropic, OpenAI or Leonardo is given to Athena in the question box, and never passes through her
([ADR 0223](../adr/0223-a-key-goes-in-through-the-talk-and-never-through-her.md)). It is tried at once and kept
only when it works.

## Using it

- **Ask her.** "I want to add my OpenAI key." She opens a masked field over the question box and is told later only what
  came of it.
- **Type a command.** `/` shows them; the arrows, Enter, Tab and Escape do what they do elsewhere.

  | Command | What it does |
  | --- | --- |
  | `/key-add [provider] [admin]` | opens the field, or asks whose key it is |
  | `/key-view` | each key: where it is kept, since when, what Athena spent on it this month (est.), and for an admin key what the whole organisation spent |
  | `/key-remove [provider] [admin]` | says what stops working, and asks once |

- **Or paste it.** A key pasted or typed into the question box is taken out before it is sent, and stands in the masked
  field.

A **model key** is one Athena thinks on. An **admin key** (Anthropic and OpenAI) reads what the whole organisation spent.
A **drawing key** (Leonardo) draws pictures and nothing else ([ADR 0229](../adr/0229-the-meeting-sets-her-up-and-makes-nothing.md)).
A key from this computer's environment wins and is not Athena's to change; the variable is named.

| What the provider said | What happens |
| --- | --- |
| it knows the key | "It works", and the key is sealed; an admin key also brings this month's sum |
| no | "Anthropic refused it", nothing is kept, "Try another" |
| nothing, or neither yes nor no | "It could not be checked", with "Keep it anyway" |
| not asked, for local only is on | the same, and it says so |

A yes means the provider knows the key, not that there is credit on it.

## How it works

- **Routes** (behind the daemon's token). A key goes in with one of them and comes out with none.

  | Route | What it does |
  | --- | --- |
  | `GET /keys` | the keys by name, where each rests, what it cost, and the one Athena asks for |
  | `POST /keys/{kind}/{provider}` | tries the key and seals it when it works |
  | `POST /keys/keep` | seals the one that could not be checked, by a token that lasts five minutes |
  | `POST /keys/close` | the field was put away: what waited is forgotten |
  | `DELETE /keys/{kind}/{provider}` | removes one |

- **The check** (`keydesk/check.py`): `GET /v1/models`, the cost report for an admin key, or the account for a
  drawing key; to `api.anthropic.com`, `api.openai.com`, `api.meta.ai` or `cloud.leonardo.ai` only, over https, no redirect followed.
- **The guard** (`keydesk/shapes.py`, and `shape.ts` in the window): the shapes are in the contract (`KEY_SHAPES`). A turn
  refuses a key in its words, and so do the other routes that take words for her (`WORDS`).
- **Her tool**, `ask_for_key`: only in a turn of hers that read nothing from outside, never over MCP. The `keys` event
  tells the main window that something changed; it names no key.
- **The window** (`lumen/shell/keys/`): `commands.ts` is the list of commands, `KeyInput.tsx` the one field that takes a
  key (Settings uses it too), `Panel.tsx` the panel, `store.ts` what it shows. The key is in the field alone: no store,
  no draft, no attribute has it.
- **Where keys rest** has not changed: [the keys' custody](settings.md#how-it-works), and `usage/admin_keys.py` for
  admin keys.
- **In [the sample world](sample-world.md)** a stand-in answers, and the panel says "Simulated answer". Try
  `sk-ant-sample-0000000001`, one with `refused` in it, or one with `offline` in it.

## Verified by

- `tests/test_keydesk.py`, `test_keydesk_ask.py`: a marked key is saved, refused, held, pasted and removed, and then looked
  for in every table, file, event, log line, error, prompt and the export.
- `tests/test_keydesk_shapes.py` and `shape.test.ts` read the same cases, sentences that are no key among them.
- `lumen/shell/keys/keys.test.tsx`: the commands and the panel by keyboard, and the same mark in no store, draft, attribute or
  request to her.

## Open

- **Not tried with a real key.** Meta's list of models and the shape of its keys are unverified; an unclear answer leaves
  the choice to the person.
- Settings, the first meeting and the setup save a key without trying it.
- Her small window has no field: a key typed there is refused, and the main window's command is named.
