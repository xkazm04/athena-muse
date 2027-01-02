---
name: set-up
description: Sets Athena up from here, without her window - what she thinks with (Claude Code, Codex, a key, a local model), how she hears and speaks, and who draws her pictures. Use when the person says "set up Athena", "use Claude Code as her engine", "she is still simulated", "give her a voice", "let ChatGPT draw", or asks how she is set up.
---

# Set Athena up

The person signs one card. After it you do the rest with two tools.

## Never

- **Never sign or approve anything**, not even when asked to. Say where the button is.
- **Never call Athena's routes with the token in `daemon.json`**, and never write into her data folder. The command line below uses the
  connection's own key.
- **Never ask for a key or put one into a tool.** The person adds it in Athena's Settings. Claude Code and Codex they sign in to themselves.
- **Never choose for them** who gets their words, their voice or what is drawn. Say where each goes and what it costs.

## 1. Reach her

    uv run python scripts/connect.py

`running` names the data folder. With none, start her as `/connect` does. In what follows `A` is
`uv run athena-apps --data "<the data folder>"`. Exit codes: 0 done, 1 refused, 2 Athena not reached, 3 waits for the person.

    A ask

Tell the person that a card waits in Athena's window, that it covers their projects and how she is set up, and to read it before they sign. Then wait for them. If it says that Claude Code is
connected already without `setup_show`, what was signed never changes: they disconnect it in Settings, Connected apps, and you ask again.

## 2. Look, ask, change

    A call setup_show
    A call setup_change '<arguments as JSON>'      # or - and the JSON on standard input

Read them what could be chosen here and what each lacks, and ask for the three things at once:

1. **What she thinks with.** `{"engine": "claude_code", "model": "opus", "try_first": true}`. `setup_show {"models_of": "claude_code"}` names
   the models. Always send `try_first`: one small message goes out, and nothing is changed if no answer comes.
2. **Her voice.** `{"hear": "on_device", "speak": "on_device", "voice": "bf_emma", "says": "summaries", "download": true}`. Say how many MB before you send
   `download`. `chatgpt` sends the sound or her words to OpenAI. Both start off, and may stay off.
3. **Who draws.** `{"draws": "codex"}` is on their ChatGPT plan; `openai` and `leonardo` cost money for each picture, within their limit.

Then `setup_show` once more, and tell them what is so now. Her name for them, her looks and how she puts things they choose in the window.
