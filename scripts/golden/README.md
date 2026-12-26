# The golden runner

Walks each of the 50 golden paths (`docs/concepts/next-gen-ui/golden/`) through the real app in a
browser, each on a fresh daemon and a fresh data folder, and writes what FRAMEWORK §10 asks to measure
with a screenshot per stage. The daemon's copy of the paths is `src/athena/buildup/golden.json`. The
feature, what it found and the decision it led to are in `docs/features/golden-walks.md`.

## One walk

1. **The sentence**: typed on `#start` and sent with Enter.
2. **The build-up**: each question card answered in one of the ways it offers. The ways are pick, own
   words, not sure yet, Decide for me, and Decide the rest. Every third path reopens its second answer
   before signing.
3. **The signature**: the Ready card opens the sheet, and the runner holds it.
4. **Use**: the workspace is drawn and checked at 1366 × 768. L1 is opened on its first panel. Then the
   workspace is checked again at 1280 × 720 and 1920 × 1080.
5. **A turn**: a question typed in the dock, read to its end.
6. **Delivered**: marked delivered on the step after Use. The dock does not suggest it for a project with
   nothing in it, and a path on the scripted engine keeps nothing.
7. **Develop**: the suggested path is read, then signed with a hold.

## What it records per path (`NN-id/run.json`)

**The FRAMEWORK §10 measures:**

| Measure | What is recorded |
|---|---|
| Questions | Asked against the path's budget. |
| Decide for me | How many answers were Decide for me (Decide the rest counts every answer it gave). |
| Changed answers | Answers changed before signing, and after the workspace was built. "After" is asked only of a model persona. |
| Times | From the first sentence to the first sketch, and to the first useful overview (the workspace drawn in Use). Both are measured by this computer's clock. On the scripted engine they say how fast the app and the daemon are, not how fast a model is. |
| Signatures | Held, declined or edited. |
| "Did Athena understand what you need?" | A score from 1 to 5. It is `null` on a scripted run and waits for a model persona. |

**Against the path:**

- the intake mode and the archetype;
- Use's panels against the blueprint's tiles;
- Develop's suggestion against the path's develop default.

**Screens:**

- console errors;
- requests beyond loopback;
- text under 12 px;
- text cut by an ellipsis, a clamp or a clipping box;
- text outside the window;
- whether the workspace scrolls at 1280 × 720.

`report.md` and `report.json` sum the measures over the run and list what failed per path.

## Run it

The runner needs the system Python, which has Playwright for Python with Chromium, and `uv` for the
daemon.

```sh
python scripts/golden/run.py --paths 1-50 --serve preview --out <folder>
python scripts/golden/run.py --paths 1,7,release-date --out <folder>      # vite dev on 1441
python scripts/golden/report.py <folder>                                   # the report again
python scripts/golden/persona.py --self-test                               # the persona's parsing
```

**What it starts.** `--serve preview` builds the app and serves it with `vite preview`; `dev` uses the
dev server. Both run on port 1441 (`--app-port`). `--serve running` uses a server that is already up.
The daemon runs on port 8841 (`--daemon-port`).

**Where it writes.** Each path gets its own data folder under `<folder>`. Nothing is written to the
person's data folder. The runner stops each process it started.

**How long it takes.** A path takes about 30 s on the scripted engine (measured: 50 paths in about 27
minutes on this computer).

## A real engine and a persona model (a later session)

```sh
python scripts/golden/run.py --real claude_code --paths 1-5 --out <folder>
```

`--real ENGINE` does two things at once. It runs the daemon on that engine, and it lets a model play the
path's persona:

- **The persona model** (`--persona-model`, `haiku` by default) answers each card in the way the
  person would.
- **It may decline** the signature.
- **It reviews the workspace**: it scores "Did Athena understand what you need?" and names the answers
  it would change now.

**Fallbacks.** A reply the runner cannot read falls back to the scripted policy, and each fallback is
counted.

**It spends.** The persona calls `claude -p` with no tools and no session kept, and the engine's turns
are real turns. Neither is used on a scripted run.
