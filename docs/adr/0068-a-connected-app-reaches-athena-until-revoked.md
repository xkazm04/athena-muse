# 0068 - A connected app reaches Athena until the person revokes it, and is never taken for the person

Status: accepted
Date: 2026-12-21

Amends [ADR 0027](0027-an-outside-agent-works-a-project-through-athena.md). An agent's lease stays as it is: one project, at most 4 hours, and the only thing that may ever hold calls that run without asking.

## Context

Claude Desktop and ChatGPT start their tool servers themselves, from a settings file, each time they open. A lease of at most 4 hours, in one project, with its token pasted into that file, does not fit them: the person would connect the app again every day, and a secret would rest in a file Athena does not control.

The person wants to connect such an app once, see at any time what it may do, and end it at once. The owner fixed four things: a connection stands until it is revoked, it is signed once, it holds only the tools ticked, and it never holds unattended calls.

Two dangers come with it. An app's question arrives as text, exactly like the person's, in a conversation that later turns read. And an app may itself be reachable from Athena, so two of them could ask each other through her for ever, on the person's plan.

## Decision

1. **A link is signed once and stands until revoked.** `POST /links` takes a name, the tools and the projects (none named: every project, now and later) and files a `link_grant` card. The card says what the app may do, where, until when, and that what it reads goes to the company that makes the app. Declining it removes the link. Tools and projects never change after that; a different set is a new link. At most 8 at once.
2. **The token is in no file the person or the app sees.** It rests in the operating system's seal. The database holds its SHA-256, compared in constant time. The settings the person pastes start a bridge, `athena-link`, that names the link and holds no secret; the bridge reads the seal. Revoking blanks the hash and destroys the sealed token.
3. **One door, one token.** `/links/mcp` is outside the daemon-token guard, like `/mcp`, and checks only a link's token. The row is read again on every call. A link token opens nothing else, and no other token opens the door.
4. **The bridge carries on.** It takes only the port from `daemon.json`, reads it again for every message, and checks that Athena answers there before it sends the token. With Athena closed it still says hello and lists the ticked tools; a call answers "Athena is not open". A call that was sent and got no answer is never sent again.
5. **Reads name things.** Ids, names and states of the projects the link reaches. What waits is described by its kind, never by its card's label, which can quote a fact, a command or a message. The report is the one the person shares with outside hosts ([ADR 0060](0060-a-project-admits-work-only-while-it-is-open-and-a-share-holds-its-meaning.md)). A project outside the link's reach, a closed one and one that never was are refused in the same words.
6. **Words in both halves.** Every answer with a structured part carries its whole text there too, as `said`. A host may give its model the structured part alone when there is one, and drop the text: Codex does (measured by the Codex package, 2026-12-21), and so does Claude Code 2.1.354 (measured by the seam below). `mcp.answer` does the same for a card filed through `/mcp`; `pending.card_id` is unchanged. An agent's `card_status` does too: without it, the model read an app's answer with no fence around it.
7. **What an app asks is the app's.**
   - A turn it asks for is stored under a role of its own (`app`), with the app's name on the question and on her answer. Whatever reads the person's words reads `person`, so an app's text is never agreement, a quote, a picked answer or a chore's need.
   - The turn is tainted from its start ([ADR 0064](0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md)): a fact it asks to keep waits on a card.
   - It writes no exchange to memory, and no later turn of the person's, no draft and no other app's question reads it. The person's turn is told only that an app asked.
   - Core's facts stay out of it. Core is not a project, so no link reaches it.
   - Every card it causes starts with "&lt;name&gt; asks:".
8. **One question at a time, and none while she is in a chat turn.** This is the loop guard. Whatever reaches Athena from inside one of her turns, through an app, another link or a paired device, arrives while that turn is still open, so it is refused. The person's own turn is never held back by an app's. A refused question counts against nothing.
9. **Limits for each link, over rolling windows, kept in the database:**

   | What | At most |
   | --- | --- |
   | Questions | 20 in an hour, 100 in a day |
   | Routine runs | 10 in an hour |
   | Cards waiting | 5 |
   | Cards | 30 in a day |
   | Long calls (a question or a run) | 1 at a time |

   They are chosen, not measured. Twenty questions an hour is one every three minutes, more than a person working with an app asks. Five waiting cards is what a person can read before deciding. The project's spending limits ([ADR 0043](0043-spend-limits-are-checked-before-the-call.md)) apply to every question besides.
10. **An app may ask for a project; only the person starts one.** `project_propose` files a `project_start` card in core that shows the name and the whole purpose. Signed, the project exists with nothing connected to it. A link that names its projects does not gain it.

## Measured

`scripts/links_seam.py` (2026-12-21, 14/14), on the built daemon with the simulated engine and a throwaway folder. `claude -p` 2.1.354 (haiku) and `codex exec` 0.177.4 ran at the same time, one model run each, with the settings the daemon answered given for that run alone.

- Each listed the one project it was given, asked Athena, proposed a project and got a card that says who asks.
- Each was revoked while its session was open, and its next call was refused in words.
- Each model repeated the words of the answers, so they reached it. Its bridge ended with it.
- The sessions took 9 s (Claude Code) and 23 s (Codex).

## Consequences

- A link that reaches every project reaches the ones started later. The card says so.
- An app cannot ask while the person is in a chat turn, in any project. It hears "ask again in a minute".
- The guard does not see an app that waits for her turn to end and then asks by itself. The limits bound that: 20 questions an hour.
- Revoking stops a question where it is. A routine run already going finishes, because it is the project's own work; the app gets no answer. Cards the app already caused stay for the person to decide.
- The bridge cannot prove that the program on the port is Athena, only that it answers as she does. A program running as the person could pretend; it could read the seal as well.
- The app's maker sees what the app reads. Athena can limit what is read, not what is done with it.
- A question may use what the project's own turns may: her browser's reads, the project's apps and records. Anything that changes something is a card, as always. A creator or track she finds is still kept without one, as in any turn.
- Erasing a project takes it off every link. A link left with none reaches nothing; it never becomes one that reaches every project.
