# Music: a page of a real project

Songs made with Suno: what there is, what to release next, how to write the next prompt. It is a page as Athena keeps
them: it runs in her closed frame, on records, in a look of its own. **The songs, their titles and prompts are the
owner's own**, put here at their word. Releases, clips and views are invented; they are records of the kind `example`,
and "Take them out" on the page removes them.

**To open it,** from the root of the repository, on a new folder each time:

```
node scripts/frame.mjs open --engine claude_code --page docs/concepts/project-pages/music
```

What is typed under the page is answered by the real model. Without `--engine claude_code` the scripted one answers. It
needs what the desktop app needs to be built (`apps/desktop`), and the first start builds it.

| File | What it holds |
|---|---|
| `page.html` | the page's code |
| `case.json` | the project: its kinds, 312 records, and what the page may read and change |
| `theme.json` | its look, for day and night ([ADR 0199](../../../adr/0199-a-project-may-wear-a-look-of-its-own.md)) |
| `walk.json` | a job done by real presses: `node scripts/frame.mjs walk --page docs/concepts/project-pages/music` |
