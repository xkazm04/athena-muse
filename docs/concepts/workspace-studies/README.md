# Athena workspace studies

Open [Flow](index.html#flow/relay) or [Depth](index.html#depth/art) locally in a modern browser.
Compare them with the [first study](../universal-ui/index.html). All three are independent of
the shipping desktop app. These two new studies use the same records, decisions and project
selection when you switch designs inside the page.

Use the project name, Ctrl K, or keys 1 through 5 to switch projects. Try the suggested
requests first. The text field recognizes project names and a limited vocabulary. The model
and effort selector saves a preference per project. The responses, model choices, latency,
scans, applicants and listings are simulated. No live model or external account is involved.

## A practical comparison

Use the same decision twice. In Flow, try interrupting the first return, pinning evidence and
asking another question. In Depth, try finding the source behind a decision and returning
with Esc. Watch whether you have to remember a number, repeat a selection or reopen an
unrelated section to finish. See [ADR 0031](../../adr/0031-keep-evidence-in-reach.md).

| Project | Flow | Depth |
| --- | --- | --- |
| [Relay](index.html#flow/relay) | Replay, then trace blockers while rows are arriving. Test a two-week sync delay. Pin that estimate, inspect the sync checklist and verify the last two checks. | [Start on the roadmap](index.html#depth/relay). Eight workstreams span twelve weeks. Open Rollout, inspect a pending check and follow an unmet dependency. Each of the 48 checks has an owner, build, due week and effort estimate. |
| [Eldervale](index.html#flow/art) | Run the silhouette check, then compare the landscape compositions. Switch the style without losing the framing. | [Open a collection](index.html#depth/art). Inspect its portrait, vista and detail. Leave a frame-specific note, keep a pick and return to the three treatments. |
| [Papertrail](index.html#flow/ocr) | Compare exact field counts and latency. Prioritize correct totals and inspect a lost minus sign. | [Open a result cell](index.html#depth/ocr) for a linked facsimile and field comparison. Change the document, highlighted field or method. The six labeled documents contain eight fields each, read by three simulated techniques. |
| [Forma](index.html#flow/hiring) | Find missing examples. Compare Jo and Drew. Pick testing evidence and prepare a reply. | [Choose an application](index.html#depth/hiring) and change either comparison column. Inspect one of six criteria, select the recipient and edit the draft. No applicant is ranked, rejected or contacted. |
| [Vinohrady](index.html#flow/home) | Compare the three distance bands. Select a radius, exclude an offer, pin the revised estimate and change the condition filter. | [Open the map](index.html#depth/home) from the listing. Select any of twelve numbered offers or use the distance-sorted list. Compare both rooms before and after cleanup. Edit the copy and select listing sites. |

## Assumptions worth testing

- Flow reserves space for five batches, attaches results in place and compresses a previous
  comparison into a shorter selector when it needs room. A follow-up can have its own staged
  answer. The pin preserves a summary at capture time. Reopening it restores the selection
  against current data. The clock gives access to earlier selections in the tab.
- Depth gives the overview first use of the viewport. The layer indicator and breadcrumb
  lead back to the overview. The same selection survives project changes during the session.
- The Relay delay assumes all dependent finish dates slip by fourteen days, with no schedule
  buffer. This is a fixed scenario. A check can be reopened. An open check can only be
  verified after its prerequisites. Saving a plan never deploys code.
- OCR exact match compares each value with its fixture label. The source documents are
  styled facsimiles. They are intentionally deterministic so that field highlights line up.
- Prices use the median asking rate in Kč per square metre of included offers multiplied by
  68 m². Distances are straight-line metres from the subject. Filters use distance, renovation
  and explicit exclusions. Listing details are illustrative. No valuation or publication
  service is connected.
- Browser storage, when available, holds decisions, model preferences, exclusions, notes and
  draft text locally. Use sample text only. Portable copies contain fixtures and start without
  your decisions. Separate HTML files can have separate browser storage. Small windows and
  large text may need vertical scrolling. The primary target is a single desktop viewport.

## Assets and data

The [six new frames](artwork.md) extend the [first study’s art](../universal-ui/artwork.md).
The studies share its room fixtures and [Outfit license](../universal-ui/assets/outfit-LICENSE.txt).

[Map geometry](map.js) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The offline extract uses
named roads, buildings and parks around Vinohrady, Prague, retrieved from the Overpass API
on 20 December 2026. Paths use a local metre grid centered on 50.0753° N, 14.446° E. The
derived geometry in that file is provided under the same license. Labels are positioned
for this prototype. The offer pins, prices and subject address are fictional.

## Packaging and checks

From the repository root, run the following. The packer only requires Node. The browser
check uses an installed Playwright module and Chromium. Set `PLAYWRIGHT_MODULE` to an
available Playwright or Playwright Core module if needed.

```sh
node docs/concepts/workspace-studies/pack.mjs
node docs/concepts/workspace-studies/smoke.cjs --packed
```

The two outputs are `runs/Athena-Flow.html` and `runs/Athena-Depth.html`. Each includes
both designs, local fonts, images and map geometry. The check exercises the source and both
portable copies, monitors requests and browser errors, and checks the source layouts at
1920 × 1080, 1440 × 900, 1366 × 768, 1280 × 720, 1280 × 640, 1024 × 680 and 390 × 844 CSS pixels.
