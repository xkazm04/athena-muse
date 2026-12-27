// The instruments of the bench, from the command line. Needs Chrome, and Playwright (PLAYWRIGHT_FROM = the package.json of a folder that has it).
//   node bench.mjs <what> <being> [out.png] [--name value ...]
//   shot    one picture           --play idle --t 3 --w 1920 --h 1080 --dpr 1 --at fit|one|face|sign --zoom 2 --cx 490 --cy 700 --mode alive|still|split|diff --light night|dusk|day --detail 0 --force '{"mouth":{"open":1}}'
//   strip   a film as one picture --play wake --from 0 --to 4 --n 12 --cols 6 --w 420 --h 520 --at face
//   sheet   every signal at its end   --at face
//   motion  rows and columns of pixels over time, and jumps   --play idle --to 8 --rows 677,815 --cols 490
//   like    how much of the picture is left, in numbers       --detail 0 --free true (free: with her own small movements)
//   cost    milliseconds per picture, alone on the computer or not at all
//   check   does she keep the contract?
// plays: idle asleep wake sleep listen think parts all say:hello say:ask say:about say:short say:long say:japan
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { pathToFileURL, fileURLToPath } from 'url';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || process.cwd() + '/')('playwright');
const [what, being, ...rest] = process.argv.slice(2), o = {}; let out = null; for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) { const v = rest[++i]; o[rest[i - 1].slice(2)] = v; } else out = rest[i];
for (const k in o) { if (/^-?[\d.]+$/.test(o[k])) o[k] = +o[k]; else if (/^-?[\d.]+(,-?[\d.]+)+$/.test(o[k])) o[k] = o[k].split(',').map(Number); else if (o[k] === 'true' || o[k] === 'false') o[k] = o[k] === 'true'; else if (/^[{[]/.test(o[k])) o[k] = JSON.parse(o[k]); } for (const k of ['rows', 'cols']) if (what === 'motion' && typeof o[k] === 'number') o[k] = [o[k]];
if (!['shot', 'strip', 'sheet', 'motion', 'like', 'cost', 'check'].includes(what) || !being) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 11).join('\n')); process.exit(1); }
const soft = o.processor; delete o.processor; const light = o.light; delete o.light;
const b = await chromium.launch({ channel: 'chrome', args: [...(soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu']), '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } }); let wrong = 0; p.on('pageerror', e => { wrong++; console.log('ERROR', e.message); }); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { wrong++; console.log(m.type().toUpperCase(), m.text().slice(0, 600)); } });
await p.goto(new URL('../bench.html', import.meta.url).href + '#capture'); await p.waitForFunction('window.BENCH && BENCH.ready');
try {
  const l = await p.evaluate(([n, light]) => (async () => { if (light) await BENCH.light(light); return BENCH.open(n); })(), [being, light]); const r = await p.evaluate(([w, o]) => BENCH[w](o), [what, o]);
  if (r.png) { const f = path.resolve(out || being + '-' + what + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.png.split(',')[1], 'base64')); console.log('wrote', f); delete r.png; } if (r.table) { const t = r.table, first = Object.values(t)[0]; if (first && typeof first === 'object' && !Array.isArray(first)) console.table(t); else console.log(JSON.stringify(t, null, 1)); } else if (Object.keys(r).length) console.log(JSON.stringify(r, null, 1).replace(/\[\s+([\d.]+),\s+([\d.]+)\s+\]/g, '[$1, $2]')); if (what === 'like') console.log('same: 1 = the same structure. fine, middle, coarse: detail of 1, 2 and 4 pixels compared with the picture, 1 = as much. light: brightness, 1 = as bright. off: mean difference of 255');
} catch (e) { wrong++; console.log('FAILED', e.message.split('\n').slice(0, 8).join('\n')); } await b.close(); process.exit(wrong ? 1 : 0);
