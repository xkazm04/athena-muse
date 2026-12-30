# Three directions for Athena's website: the brief

State of 30 December 2026. The owner asked for three variants of each page, to try before anything is final. A direction
is four pages in one character: home, Athenas, examples, try her. Nothing here is the final site.

## What the site says (every direction, in its own words)
**Lead claim, on the first screen of home:** Athena is a personal companion that lives on your own computer: you say what you
want off your mind, she thinks it through with you and builds each project a page of its own. **One action everywhere: "Ask for a key"**
(it leads to `try.html`), and beside it at most a quiet second way ("Meet the eleven", "See examples").

**True today, may be claimed**
- A free desktop app, open source (Apache-2.0), at github.com/xkazm04/athena-muse. What she knows about you is a folder on your computer.
- Say one sentence: she lays it out as a map and asks one question at a time; every answer changes the map, every step can be taken back.
- You sign one paper, then she writes the project its own page: its own things, rules and look. No template, no coding. Three
  simulated projects had theirs five to six minutes after the signature.
- You change it by talking: "three more hours yesterday" goes where it belongs. Every change has an Undo.
- What spends money, leaves your computer in your name or cannot be undone waits for your yes. Every cost is on record, with limits you set.
- A page she wrote is shut in: it runs without the internet.
- She remembers with the words it came from; you see each line, and can undo it.
- You choose the AI she thinks with: your Claude or ChatGPT plan, a key of your own, or a model on your own computer. She never switches by herself.
  With "only this computer" switched on, nothing goes to a model outside it.
- Eleven ways to see her, by night, at dusk and by day. She speaks, and you can speak to her.

**The trial** ("a key"): invited people get a package worth $5 of her thinking, paid by us, with no subscription and no card. By our estimates that is a first
meeting, questions, and a first project with its page (est., not yet measured on this path). The way: join the list with Google; when we
invite you, a mail comes; you download Athena and press "I have an invitation"; the browser opens, you sign in with the same account, done. If the browser
cannot reach her, the site shows a short code to type in. One package for one person. When it is used up she says so, keeps everything you
made, and you go on with your own plan, key or a model on your computer.
What a trial touches: her words with you go through our service to Anthropic, whose Claude answers. We keep how much was used and when, never the words.
Everything else stays on your computer.

**Limits, said plainly where they matter (try page; one line near the footer of home):** in development; invited people only; Windows 11 only so far; the
installer is not signed yet, so Windows will ask whether you trust it. Pictures show the real app on invented data.

**Never:** testimonials, numbers of users, logos of companies, "trusted by", awards, dates of a release, prices of anything, comparisons with other
products, features not listed above (no phone claims, no mail claims, no "24/7"). Words not used: token, connector, OAuth, LLM, prompt, agentic, API,
marketplace, seamless, unleash. Athena is "she". The reader is "you". Short plain sentences. Buttons say what happens. Examples are called examples, never templates.

## Material
| What | Where |
|---|---|
| Her, alive on a canvas | `alive(canvas, {...})`, top of `shared/alive.js`. One per page. The canvas has the attribute `data-alive` and fills a positioned box |
| Small films of her | `film(canvas, form, light)`; only in their own light (a day film on a night page has a pale edge) |
| The eleven | `window.FORMS` (`assets/forms.js`): name, what (one sentence), says (her own line), day, tone (her colours) |
| 50 invented requests with questions, answers, sources, parts, limits | `window.EXAMPLES` (`assets/examples.js`), 14 domains. `gates` are what waits for a yes, `locks` what she will not do |
| Pictures, 1440 x 900 | `assets/pictures/`: `app-home`, `app-map`, `app-projects`, `app-forms`, `app-use` (the real app, night, invented data), `app-home-day` (day), `page-bakery`, `page-bakery-goods`, `page-bakery-baking`, `page-bakery-money` (a designed project page, invented bakery; a prototype, not written by Athena: say "a design study of a project's page") |
| Her recorded lines | `her.speak('hello' / 'about' / 'ask' / 'short' / 'long', {sound: true, word})`, sound only after a press |
| Colours, letters, both marks, the light | `shared/base.css`, `shared/site.js`. `<span class="mark"></span>` is filled with the mark being tried. Use the variables, no colours of your own except her tones and what the direction names |

**Every page:** `<body data-light="night">` (its designed light) with `shared/base.css`, then `assets/forms.js` / `examples.js` where needed, `shared/alive.js`,
`shared/site.js`, then the page's script in `{ }`. Paths are relative (`../shared/`, `../assets/`). Links between pages are plain `index.html`, `athenas.html`,
`examples.html`, `try.html`. `SITE.on(({light}) => ...)` is called at once and when the light is changed from outside: the living one, the films and
the page follow, and all three lights must read well. `SITE.held` is true when the owner fixed a light: then the page does not move it.

**The form on try.html** sends nothing. "Continue with Google" goes to the next state of the page at once and a small honest line says "Prototype: nothing is sent". Never draw a
Google sign-in page or ask for a password. The page has these states, all reachable by pressing: asking, on the list, invited (with a made-up short code), and what happens then.

## Craft
- Follow the app: living light on a deep ground, one line, warm is the person. Awful outcomes are: rows of equal cards with an icon, heading and two lines; a hero with a
  gradient and two buttons; capital-letter eyebrows; numbered sections; badges; everything centred; text over her face.
- The first screen is one composition with her or the thing itself in it, and says in words what this is. Big letters are big because there are few.
- Every section earns its place by showing something true and different. Home has four to six of them and ends with the action and a small footer (GitHub, licence, what is kept).
- At 1440 x 900, at 1024 and at 390 wide. On a phone it is composed anew, not only stacked. Targets 44 px, no letters under 13 px, visible focus, keyboard, alt texts.
- Movement tells something and stops; nothing waits for scrolling to become visible; `prefers-reduced-motion` stills it. Stay smooth: transform and opacity only.
- Plain HTML, CSS and scripts, no libraries. CSS shared by the direction's pages in `<way>/<way>.css`, its header and footer in `<way>/<way>.js`.
