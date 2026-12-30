# The contract between a being and the page

A being is one folder, `apps/desktop/public/athenas/beings/<name>/`. Its `being.js` is a plain script (no modules, no libraries,
nothing from the network) that works from the disk as well as from a server, and sets `window.AVATAR.<name>`:

```js
(window.AVATAR = window.AVATAR || {}).breath = {
  w: 1122, h: 1402,                 // size of her picture. All her coordinates are points of it, x right, y down
  picture: 'breath',                // the reference in pictures/, beside this file, she is compared with
  lights: ['night', 'dusk', 'day'], // the lights she can stand in
  drawn: ['night'],                 // the lights there is a drawing of her for. Missing: all of them
  only: { night: [...], day: [...] }, // files that only one of her two forms needs, see "Two forms". Missing: she draws every light in one form
  face: [x, y, radius],             // a circle around her face, for the instruments and for a small window
  sign: [x, y, radius],             // what 96 and 48 pixels show, if that is not her face
  eyes: [[x, y, halfWidth, halfHeight], ...], mouth: [x, y],   // where the instruments look
  line: 683,                        // only if she stands on the line: the row of her picture where the line runs
  data: ['data/one.js', ...],       // scripts both forms need; each sets window.AVATAR_DATA['<name>/<something>']
                                    // <something> is used once in all her files, also between night and day: both are loaded when the light changes
  async make(gl, { data, Kit, deep, card, look, noise, random }) { ... return being }
}
```

`make` gets a WebGL2 context and returns:

| | |
| --- | --- |
| `step(s)` | One moment further. Everything that changes with time happens here, also passes on the graphics card. Called once per picture. `s.dt` is between 0.001 and 0.05 s. |
| `draw(s, v)` | Draws her into the framebuffer that is bound now. **Changes nothing**: it is called 0, 1 or several times after one step, with different sizes (a large one, 96 px and 48 px in the same picture). |
| `reset()` | Back to the moment after `make`. Afterwards the same signals give the same pictures. |
| `where(what)` | Where `'mouth'`, `'eyes'`, `'heart'`, `'crown'` are now, as `[x, y]` in her picture. |
| `free()` | Gives everything back. |

While `make` waits for something, the page keeps drawing. So after every `await` the graphics card may be in any state (blending on, another framebuffer, another
program). Hand over all programs first (`Kit.program` does not wait), then `await Kit.ready(gl)`, and only then paint what has to be painted once, after switching off
blending, scissor and depth yourself. `node scripts/athenas/crowded.mjs <name>` loads her in peace and in a crowd and compares.

A being owns no clock, no animation loop, no listener and no `Math.random()` (use `random(seed)` or `noise(t, seed)`).
It allocates nothing per picture in JavaScript. It never throws in `step` or `draw`.

## Two forms: one gives light, one takes it

By night she is light. By day the page is paper (`#f4f0e8`), and light on paper is nothing. So a being may have two forms, and
`make` is told which one to build: `look` is `'night'` (for night **and** dusk) or `'day'`. Same being, same bones, same movements,
same signals; only what she is made of turns over. What is light by night is something that light falls on by day.

- `data` holds the files both forms need, `only.night` and `only.day` the rest. Only the files of one form are loaded.
- **Night and dusk** are one form. Dusk is a turn of her colours towards the colours of the page, by `s.light.dusk`; at 0 the picture of the
  night must come out point for point as before (`scripts/athenas/same.mjs`).
- **By day** `s.light.day` is 1. She covers and darkens instead of adding: `Kit.GLSL.ink(T, paper)` turns "how much of the paper's light is left
  here" into what `draw` has to put out; `paper` is `s.col.bg`. Something solid (marble, a cloak) has alpha 1: no line shines through it.
- While the light changes the page has both forms for a moment and fades one into the other. A being does not have to do anything for that.

## What the page hands over in `draw(s, v)`

`v = { fb, W, H, dpr, to: [ox, oy, k], line }`. `W`, `H`: size in real pixels, viewport already set. A point `(x, y)` of her
picture belongs at pixel `(ox + x*k, oy + y*k)`, y down. `Kit.GLSL.place` has this as `place(p)` and backwards as
`unplace(gl_FragCoord.xy)`; `Kit.place(gl, u, v)` sets both uniforms. `k` runs from about 0.05 to 3.5: she is drawn
smaller **and larger** than her picture. `line`: the row of the page's line in pixels, or -1.

- She is drawn over what is there already (ground and line) with `blendFunc(ONE, ONE_MINUS_SRC_ALPHA)`: colour carries the
  light, alpha carries how much she covers. Pure light has alpha 0. Colours are ordinary screen values 0 to 1, not linear.
- The target has 16 bit floats: light may add up beyond 1, the page cuts and dithers at the very end. Do not tone map.
- If you draw into targets of your own: bind `v.fb` again and set the viewport to `v.W, v.H` afterwards. Keep targets by
  size, do not make new ones per picture. All other state is reset by the page after every call.
- State when you are called: no blending, no depth test, no vertex array, texture unit 0, no program.

## The signals `s` (version 1; one definition: `signal.js` beside the beings)

| Signal | Range | Meaning |
| --- | --- | --- |
| `t`, `dt` | s | time since the start, time since the last step |
| `wake` | 0..1 | 0 asleep, 1 awake. Runs evenly (3.2 s up, 2.4 s down), **you** give it its shape. Every value in between must be a picture worth looking at, in both directions |
| `head.yaw` | degrees | + she turns towards the right edge of the picture. In normal life within 6, the instruments go to 12 |
| `head.pitch` | degrees | + she looks up. Normal within 4, instruments 8 |
| `head.roll` | degrees | + clockwise as you see it. Normal within 4, instruments 7 |
| `eyes.left`, `.right` | 0..1 | how far the lid is closed. Left means left in the picture. A blink is fast: 85 ms down, 200 ms up |
| `eyes.x`, `.y` | -1..1 | where she looks, + right, + up. Jumps and holds |
| `brow` | -1..1 | + lifted |
| `mouth.open` | 0..1 | **has the last word**. 0 on every m, b and p: that is what the eye checks |
| `mouth.wide`, `.round`, `.press`, `.teeth` | 0..1 | shape: "ee", "oo", lips pressed, teeth near ("s", "f"). Advice, not orders |
| `voice.on` | 0..1 | she is speaking, softly switched |
| `voice.loud` | 0..1 | how loud right now |
| `voice.beat` | 0..1 | jumps up on every stressed syllable and fades within 0.3 s |
| `voice.hist` | 64 values | loudness of the last 1.6 s, newest first, one step = 25 ms. For waves that travel outwards |
| `voice.wave` | 128 values, -1..1 | the sound wave itself, steady enough to draw |
| `hear.on`, `.loud`, `.hist` | as above | the person is speaking to her |
| `think` | 0..1 | she is thinking |
| `parts.mind`, `.eyes`, `.voice`, `.tone`, `.hear`, `.draw` | 0..1 | during setup: is this part of her decided? 0 = dim, only a hint of her there; 1 = fully lit. Places: crown, eyes, mouth and throat, chest with the heart, sides of the head, shoulders |
| `touch.x`, `.y`, `.on` | picture points, 0..1 | the pointer near her |
| `aside` (may be missing) | picture points along the line, height, direction | the person's own sign on the line makes room for a sentence. Only for a being that names its place in `you: [x, line, left, right, up]`: Flock |
| `light.night`, `.dusk`, `.day` | sum 1 | the light of the page |
| `col.bg`, `.ink`, `.cool`, `.hot`, `.you` | rgb 0..1 | the colours of the page. `you` is amber and always means the person |
| `detail` | 0, 1, 2 | 0 everything, 1 light, 2 the least that is still her. Must be clearly cheaper, not only slightly |
| `calm` | true/false | the person asked for less movement: no drifting, no wind; states still show |

Which movement you add yourself (breath, wind, hair, sparkle) is up to you. How far you let the head move is too: a form that
is always in motion needs less of it. A signal you do not show is allowed, but her notes (`notes/<name>.md`) say so.
