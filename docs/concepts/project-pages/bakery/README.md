# The bakery: a prototype of a project's page

A family bakery with three shops, a market stall and business customers. **Everything in it is invented**: the
business, the people, the suppliers and every figure. The owner accepted it on 30 December 2026. It is a prototype: it
runs by itself in a browser, is not connected to Athena, and what is pressed there is forgotten when it is loaded again.

**To open it:** open [index.html](index.html) in a browser. Nothing has to be built or started.

| File | What it holds |
|---|---|
| `data.js` | every record, as `window.BAKERY` |
| `core.js`, `say.js` | the shell, how a view opens and goes back, the line at the bottom |
| `counter.js`, `plan.js`, `goods.js`, `store.js`, `money.js`, `people.js`, `letters.js`, `ideas.js`, `decide.js` | one place each |
| `table.js`, `table.css` | the one table: sorting, filters and pages inside it |
| `look.css`, `page.css`, `fonts.css` | tiles, enamel, three looks, day and night |
| `pictures.js`, `trays.js` | the pictures, made for this page, inside the code |

What was decided and why: [NOTES.md](NOTES.md). Tables follow
[ADR 0200](../../../adr/0200-every-table-of-records-is-the-frames-own.md); the table of real pages is
`src/athena/pages/frame/table.js`.
