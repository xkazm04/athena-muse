# Athena universal interface

Open [index.html](index.html) locally. The five scenarios share a single viewport, with
no account, model server or build required. The initial prototype uses fictional records
and original [visual fixtures](artwork.md). It makes no network requests.

## Try a decision

Use the top-right arrows, the arrow keys, or the project name to switch context.
The plus button and Ctrl K offer requests. Type one directly in the bottom field.

| Surface | Try typing | Decide |
| --- | --- | --- |
| [Eldervale](index.html#art) | Focus on the ice guardian | Inspect a portrait, add feedback, keep a variant and download it. |
| [Relay](index.html#release) | Show release blockers | Open a milestone, toggle a check and prepare the next sprint. The curve shows illustrative history and a dotted target. |
| [Papertrail](index.html#ocr) | Show OCR errors | Compare three fixed extractions with the receipt. Select a method and save your verdict. |
| [Forma](index.html#hiring) | Compare Jo and Sam for the engineering role | Change either column, choose a recipient and edit a suggested reply. No hiring action or email leaves the page. |
| [Vinohrady](index.html#home) | Compare apartment prices | Check the fictional local comparables, view both rooms before and after cleanup, edit the description and select possible listing sites. |

## What carries over

The model control next to the request field sets an engine and effort per project. Compare
opens an illustrative benchmark with a minimum pass count and latency. It does not call
any provider. The project and twin, suggested tools and saved component choices are
visible under **How this view was chosen**. The prototype routes known words to five
prepared views. The [proposed design](../../adr/0030-one-adaptive-workspace.md) describes
how to extend this to more projects.

Decisions and edited text stay in local browser storage when available. The cloud icon
opens the device preview, export, import and reset controls. Export writes an unencrypted
JSON snapshot. Import validates its shape and asks before replacing local work. Transfer
the snapshot separately from the HTML. Use example text only. The Google Drive connection
and conflict handling are simulated.

## Build a portable copy and test it

Run from the repository root. Packaging uses Node only and creates a self-contained
`runs/Athena.html`. It includes the art, fonts and license, with no user decisions.
The optional regression check uses an installed Playwright package and Chromium. Set
`PLAYWRIGHT_MODULE` to an available Playwright or Playwright Core module if needed.

```sh
node docs/concepts/universal-ui/pack.mjs
node docs/concepts/universal-ui/smoke.cjs --packed
```

The check exercises each workflow, transfers a snapshot into a second browser context
and checks for viewport overflow and overlapping decision controls at ten screen sizes.
