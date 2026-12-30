// The package a person shares: manifest.json, look.webp (or .png) and perhaps other.webp (or .png). Numbers and pictures, never code.
// Of a matter (embers, wire, petals) there is only one picture in it: the second one has told where her eyes and her mouth are and is not needed any more.
// `read` treats it as a stranger's: it copies what it knows, one checked number after another, into a new object and refuses the rest with a plain reason.
// The names of the files are fixed here and never come out of the manifest, so nothing in it can become an address. Her name is only ever shown as text.
(function () {
  'use strict';
  const M = window.MOULD = window.MOULD || {}, FORMAT = 'athena-mould/1', MOULDS = ['points', 'strands', 'shards'], MATTERS = ['embers', 'wire', 'petals'], TOTAL = 6 * 1024 * 1024, LEAST = 512, MOST = 2048;
  /** What a being of a matter is made like: every value comes from one of these lists, and nothing else is read. `mould` in a manifest and `made.matter` are the same word. */
  const MADE = { matter: MATTERS, colour: ['ember', 'gold', 'rose', 'red', 'violet', 'blue', 'cyan', 'green', 'silver', 'white'], pose: ['front', 'turned_left', 'turned_right', 'looking_down', 'looking_up'], crop: ['face', 'bust', 'half'], face: ['plane', 'lines', 'matter'], eyes: ['iris', 'slit', 'lids', 'glow'], heart: ['throat', 'chest', 'none'] };
  /** Which way a pose takes her face: to the right edge of the picture, and down. */
  const POSE = { front: [0, 0], turned_left: [-1, 0], turned_right: [1, 0], looking_down: [0, 1], looking_up: [0, -1] };
  /** The sliders: name, what a person reads, the two ends, where they stand at first, and how far the upper end really reaches in the calmest picture (see `S` in body.js). All run from 0 to 1. */
  const SLIDERS = [
    { key: 'matter', label: 'Made of', from: 'the picture', to: 'light, thread or stone', start: .6, top: .74 },
    { key: 'grain', label: 'Pieces', from: 'fine', to: 'coarse', start: .35, top: .8, anew: true },
    { key: 'life', label: 'Movement', from: 'still', to: 'lively', start: .5, top: .72 },
    { key: 'mouth', label: 'Mouth', from: 'small', to: 'wide open', start: .4, top: .58 },
    { key: 'glow', label: 'Glow', from: 'none', to: 'strong', start: .4, top: .8 }
  ];
  const no = why => { throw new Error(why); };
  const num = (v, a, b, what) => typeof v === 'number' && isFinite(v) && v >= a && v <= b ? v : no(`${what} must be a number from ${Math.round(a)} to ${Math.round(b)}.`);
  const obj = (v, what) => v && typeof v === 'object' && !Array.isArray(v) ? v : no(`${what} is missing.`);
  const list = (v, n, a, b, what) => Array.isArray(v) && v.length === n ? v.map(x => num(x, a, b, what)) : no(`${what} must be ${n} numbers.`);

  /** What kind of picture is it, and how large? Read from its first bytes, before anything unpacks it. */
  function kind(u) {
    const s = (o, n) => String.fromCharCode(...u.subarray(o, o + n)), be = o => (u[o] << 24 | u[o + 1] << 16 | u[o + 2] << 8 | u[o + 3]) >>> 0, l3 = o => u[o] | u[o + 1] << 8 | u[o + 2] << 16; if (!(u instanceof Uint8Array) || u.length < 40) return null;
    if (u[0] === 0x89 && s(1, 3) === 'PNG' && s(12, 4) === 'IHDR') return { type: 'image/png', w: be(16), h: be(20) };
    if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') { const k = s(12, 4); if (k === 'VP8X') return u[20] & 2 ? null : { type: 'image/webp', w: l3(24) + 1, h: l3(27) + 1 }; if (k === 'VP8L') { const b = (u[21] | u[22] << 8 | u[23] << 16 | u[24] << 24) >>> 0; return { type: 'image/webp', w: (b & 16383) + 1, h: (b >>> 14 & 16383) + 1 }; } if (k === 'VP8 ') return { type: 'image/webp', w: (u[26] | u[27] << 8) & 16383, h: (u[28] | u[29] << 8) & 16383 }; }
    return null;
  }
  /** The block `made`: exactly these keys, each value out of its list. */
  function recipe(v, matter) {
    obj(v, 'made'); const keys = Object.keys(MADE), out = { recipe: 'athena', version: 1 }; if (v.recipe !== 'athena' || v.version !== 1) no('It was made by a recipe this version does not know.'); for (const k of Object.keys(v)) if (k !== 'recipe' && k !== 'version' && !keys.includes(k)) no('Its recipe says something this version does not know.');
    for (const k of keys) { if (!Object.prototype.hasOwnProperty.call(v, k) || !MADE[k].includes(v[k])) no(`Its recipe has no ${k} this version knows.`); out[k] = v[k]; } if (out.matter !== matter) no('Its recipe names another matter than its manifest.'); return out;
  }
  /** files: { 'manifest.json': bytes, 'look.webp': bytes, ... }. Returns the checked package, or throws a sentence a person can read. */
  function read(files) {
    for (const k of Object.keys(files)) if (!['manifest.json', 'look.webp', 'look.png', 'other.webp', 'other.png'].includes(k)) no('There is a file in it that does not belong there.'); if (['look', 'other'].some(n => files[n + '.webp'] && files[n + '.png'])) no('It holds the same picture twice.');
    const own = k => Object.prototype.hasOwnProperty.call(files, k) ? files[k] : null, text = own('manifest.json') || no('There is no manifest.json in it.'); let total = 0; for (const k of Object.keys(files)) total += files[k].length; if (total > TOTAL) no('The package is larger than 6 MB.'); if (text.length > 65536) no('Its manifest is too long.');
    let j; try { j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(text)); } catch (e) { no('Its manifest cannot be read.'); } obj(j, 'The manifest'); if (j.format !== FORMAT) no('It is not a package this version knows.'); if (!MOULDS.includes(j.mould) && !MATTERS.includes(j.mould)) no('It asks for a matter this version does not have.'); const matter = MATTERS.includes(j.mould); for (const k of Object.keys(j)) if (!['format', 'name', 'mould', 'plain', 'seed', 'places', matter ? 'made' : 'settings'].includes(k)) no('Its manifest says something this version does not know.');
    const pic = (n, must) => { const u = own(n + '.webp') || own(n + '.png'); if (!u) return must ? no(`The picture ${n} is missing.`) : null; const k = kind(u) || no(`The picture ${n} is not a still WebP or PNG.`); if (k.w < LEAST || k.w > MOST || k.h < LEAST || k.h > MOST) no(`The picture ${n} must be ${LEAST} to ${MOST} points on each side.`); if (k.h < k.w) no(`The picture ${n} must be higher than it is wide.`); return { ...k, bytes: u }; };
    const look = pic('look', true), other = pic('other', false), w = look.w, h = look.h; if (other && matter) no('There is a file in it that does not belong there.'); if (other && (other.w !== w || other.h !== h)) no('Its two pictures have different sizes.');
    const p = obj(j.places, 'places'), X = (v, what) => num(v, 0, w, what), Y = (v, what) => num(v, -h * .1, h * 1.1, what), xy = (v, what) => Array.isArray(v) && v.length === 2 ? [X(v[0], what), Y(v[1], what)] : no(`${what} must be a place in the picture.`), span = (v, what) => { const s = list(v, 2, 0, w, what); return s[1] - s[0] >= w * .015 ? s : no(`${what} must run from left to right.`); }, row = (v, what) => list(v, 9, -h * .1, h * 1.1, what);
    if (!Array.isArray(p.eyes) || p.eyes.length !== 2) no('places.eyes must be two eyes.'); const eyes = p.eyes.map((e, i) => { obj(e, 'An eye'); const at = `places.eyes[${i}]`; return { x: span(e.x, at + '.x'), crease: row(e.crease, at + '.crease'), rim: row(e.rim, at + '.rim'), shut: row(e.shut, at + '.shut'), iris: Array.isArray(e.iris) && e.iris.length === 3 ? [X(e.iris[0], at + '.iris'), Y(e.iris[1], at + '.iris'), num(e.iris[2], 2, w * .2, at + '.iris')] : no(at + '.iris must be a circle.') }; });
    const m = obj(p.mouth, 'places.mouth'), mouth = { x: span(m.x, 'places.mouth.x'), seam: row(m.seam, 'places.mouth.seam'), open: span(m.open, 'places.mouth.open'), top: row(m.top, 'places.mouth.top'), bottom: row(m.bottom, 'places.mouth.bottom'), fall: list(m.fall, 9, 0, h * .3, 'places.mouth.fall'), end: Y(m.end, 'places.mouth.end'), height: num(m.height, 1, h * .3, 'places.mouth.height') };
    const at = { eyes, mouth, chin: xy(p.chin, 'places.chin'), crown: xy(p.crown, 'places.crown'), heart: xy(p.heart, 'places.heart') }, line = (eyes[0].iris[1] + eyes[1].iris[1]) / 2; if (at.chin[1] - line < h * .06 || at.crown[1] >= line || eyes[0].iris[0] >= eyes[1].iris[0] || mouth.end <= mouth.seam[4]) no('Eyes, mouth and chin are not where a face has them.');
    let settings = null; if (!matter) { const s = obj(j.settings, 'settings'); settings = {}; for (const { key } of SLIDERS) settings[key] = num(s[key], 0, 1, 'settings.' + key); }
    const made = matter ? recipe(j.made, j.mould) : null;
    return { format: FORMAT, name: typeof j.name === 'string' ? [...j.name.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').trim()].slice(0, 40).join('') : '', mould: j.mould, w, h, plain: j.plain !== false, seed: num(j.seed, 0, 2147483647, 'seed') | 0, places: at, settings, made, look, other, bytes: total };
  }

  const open = async (bytes, type) => { const m = await createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => no('One of its pictures is damaged.')), c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(m, 0, 0); m.close(); const d = x.getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, data: d.data }; };
  const webp = async (P, q) => { const c = new OffscreenCanvas(P.w, P.h); c.getContext('2d').putImageData(new ImageData(P.data, P.w, P.h), 0, 0); return new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: q })).arrayBuffer()); };
  /** Two pictures and what a person touched become the files of a package. Everything runs here, in the page. */
  async function write(lookBytes, otherBytes, { name = '', mould = 'points', made = null, hand = {}, settings = {}, seed = 7 } = {}) {
    const t0 = performance.now(), pic = async (u, what) => { const k = kind(u) || no(`The ${what} is not a still WebP or PNG.`); if (k.w < LEAST || k.h < LEAST || k.w > 4 * MOST || k.h > 4 * MOST) no(`The ${what} has a size this version cannot work with.`); return open(u, k.type); }, A = await pic(lookBytes, 'picture'), B = otherBytes ? await pic(otherBytes, 'second picture') : null; if (A.w > MOST || A.h > MOST) no('The picture is larger than 2048 points.'); if (A.h < A.w) no('The picture must be higher than it is wide.');
    if (MATTERS.includes(mould)) return matter(A, B, { name, made: recipe({ recipe: 'athena', version: 1, ...made, matter: mould }, mould), mould, hand, seed, t0 });
    const f = M.find(A, B, hand), g = f.ground, L = { w: A.w, h: A.h, data: new Uint8ClampedArray(A.data) };
    for (let i = 0; i < f.alpha.length; i++) { const a = f.alpha[i] / 255, o = i * 4; L.data[o + 3] = f.alpha[i]; if (f.plain && a > .02 && a < 1) for (let k = 0; k < 3; k++) L.data[o + k] = Math.max(0, (L.data[o + k] - (1 - a) * g[k] * 255) / a); }
    const files = { 'look.webp': await webp(L, .92) }; if (f.zone) { const O = { w: B.w, h: B.h, data: new Uint8ClampedArray(B.data) }; for (let i = 0; i < f.zone.length; i++) O.data[i * 4 + 3] = f.zone[i]; files['other.webp'] = await webp(O, .92); }
    const manifest = { format: FORMAT, name, mould, plain: f.plain, seed, places: r1(f.places), settings: Object.fromEntries(SLIDERS.map(s => [s.key, settings[s.key] ?? s.start])) }; files['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest, null, 1));
    return { files, notes: f.notes, touched: f.touched, ms: performance.now() - t0 };
  }
  const r1 = v => typeof v === 'number' ? Math.round(v * 10) / 10 : Array.isArray(v) ? v.map(r1) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r1(x)])) : v;
  /** A picture that is made of one matter: measured first, then cut to where she is, so that every being fills her frame alike. */
  async function matter(A, B, { name, made, mould, hand, seed, t0 }) {
    const seen = M.fits(A, mould); if (seen.why) no(seen.why); const f = M.face(A, B, hand, made), [x0, y0, x1, y1] = seen.box, w = x1 - x0, h = y1 - y0, C = { w, h, data: new Uint8ClampedArray(w * h * 4) }; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, X = x + x0, Y = y + y0; C.data[o + 3] = 255; if (X >= 0 && Y >= 0 && X < A.w && Y < A.h) { const i = (Y * A.w + X) * 4; C.data[o] = A.data[i]; C.data[o + 1] = A.data[i + 1]; C.data[o + 2] = A.data[i + 2]; } }
    const X = v => v - x0, Y = v => v - y0, P = f.places, xy = p => [X(p[0]), Y(p[1])], m = P.mouth, places = { eyes: P.eyes.map(e => ({ x: e.x.map(X), crease: e.crease.map(Y), rim: e.rim.map(Y), shut: e.shut.map(Y), iris: [X(e.iris[0]), Y(e.iris[1]), e.iris[2]] })), mouth: { ...m, x: m.x.map(X), open: m.open.map(X), seam: m.seam.map(Y), top: m.top.map(Y), bottom: m.bottom.map(Y), end: Y(m.end) }, chin: xy(P.chin), crown: xy(P.crown), heart: xy([P.heart[0], Math.min(P.heart[1], y1)]) /* a head alone ends soon below the chin */ };
    const files = { 'look.webp': await webp(C, .95), 'manifest.json': new TextEncoder().encode(JSON.stringify({ format: FORMAT, name, mould, plain: true, seed, made, places: r1(places) }, null, 1)) }; return { files, notes: f.notes, touched: f.touched, seen, ms: performance.now() - t0 };
  }
  Object.assign(M, { MATTERS, MADE, POSE, read, write, open, kind, SLIDERS, MOULDS, FORMAT });
})();
