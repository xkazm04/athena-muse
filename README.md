# Athena

**A personal AI agent that lives on your own computer and helps you get things done, in any part of your life.**
You talk with her. She thinks a problem through with you, and builds each project a page of its own that you then use:
no template, no coding, no second app.

Athena is a free desktop app and open source. What she knows about you is kept in a folder on your computer.

> **In development.** Athena runs from source and changes daily. There is no release to download yet, and what has been
> measured so far was measured with simulated people ([what is not done](#not-done-yet)).

![Home: what needs you, what happened and what comes](docs/readme/shots/01-home.webp)

*The pictures show the real app on invented data.*

## What you can do with her

### Think something through

Say one sentence: a product, a move, a research question, a game. Athena lays it out as a map you can walk through and
asks one question at a time. Every answer changes the map at once, and what no longer fits together is shown. You can
pick one of her answers, use your own words, take any step back, or ask GPT, Claude and Muse what they would choose: each
is asked alone, and you decide.

![Think lab: a design as a map, with her question beside it](docs/readme/shots/02-think-lab.webp)

### Give a project a page of its own

A project begins as a conversation. You sign one paper that says what it stands on, and Athena writes the page for it:
its own things, its own rules, its own look. Three simulated projects had theirs five to six minutes after the
signature. From then on you change it by talking: "three more hours yesterday" goes where it belongs, "put the week
above the list" changes the page itself, and every step can be taken back.

### Let her remember

Tell her something once. She keeps it with the words it came from, and once a day she goes over what was said: what
changed is ended, what is double is joined. You see each line she touched, with an Undo. What belongs to one project
stays in that project.

### Let a Twin answer for you

A Twin learns how you write from messages you have sent, rehearses with you, and then drafts replies in your voice. It
hands the conversation back when it is not sure, or when money comes up.

### Have her where you are

Pair a second computer or your phone, talk to her by voice, or reach her from Claude Desktop and ChatGPT over MCP.
Whatever connects gets only what you ticked, and signing stays in Athena's own window.

| ![A project's Twin and what waits for you](docs/readme/shots/10-twins.png) | ![Your computers and your phone](docs/readme/shots/13-devices.png) |
|---|---|
| A project's Twin, and what waits for you | Your computers and your phone |

## What you can rely on

- **You sign, she acts.** What spends money, leaves your computer in your name or cannot be undone waits for your yes.
- **Models propose, code decides.** Permissions, limits and walls between projects are kept by code, not by a prompt.
- **A page she wrote is shut in.** It runs in a closed frame without the internet and without the app's own controls.
- **Every cost is on record**, with limits you set.
- **What is made up says so.** Her drafts are marked until you make them yours.

## Which AI she thinks with

You choose, and she never switches on her own: your Claude or ChatGPT plan through their own programs (Claude Code,
Codex), an API key, Meta's Muse, or a model on your own computer. With "only this computer" switched on, no model
outside it is asked. Without any of them she runs as a labelled simulation.

## Try it from source

Tried on Windows 11. macOS and Linux are not tried yet.

```bash
node scripts/preflight.mjs        # says what is missing: node, pnpm, uv, python, cargo
uv sync && pnpm install
pnpm -C apps/desktop app          # builds and opens Athena
pnpm -C apps/desktop app:empty    # the same on fresh data, as somebody new would see it
```

## Not done yet

- Real people using her for weeks. Until now they were simulated, and the numbers in the docs say so where they stand.
- Signed installers and a first release. [The installers](docs/features/packaging.md) themselves can be built.
- Twins on a real mailbox, and two computers over a real private network. Both are tested against stand-ins.
- Arabic is there, right to left, as a draft that waits for a native reader.

## For developers

A Tauri and React desktop app over a local Python service, with one wire contract written in Python and generated for the
desktop. Every feature comes with its tests, a page in [the features](docs/features/README.md) and, where something was
decided, [a decision record](docs/adr/). Start with [AGENTS.md](AGENTS.md); `node scripts/gates.mjs` runs every check.
The pictures above come from `node scripts/look.mjs` and `uv run python scripts/readme_shots.py`.

Licence: [Apache-2.0](LICENSE).
