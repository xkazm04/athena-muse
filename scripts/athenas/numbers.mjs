// Carries the measured numbers into the page (results.js) and into README.md, so that nobody types them by hand.
//   node numbers.mjs      reads results.json (judge.mjs, for the night and with --light day) and flashes.json (flashes.mjs --save, for every light) in docs/concepts/athenas/
import fs from 'fs'
import { APP, DOCS } from './places.mjs'
const here = DOCS, read = n => fs.readFileSync(new URL(n, here), 'utf8'), R = JSON.parse(read('results.json')), F = JSON.parse(read('flashes.json'))
const names = ['flock', 'breath', 'narrator', 'stone', 'starlight'], pc = x => Math.round(x * 100) + ' %', ms = x => x.toFixed(1), mb = x => (x / 1024).toFixed(1)
const of = (n, look) => look === 'day' ? R[n].day : R[n], at = (r, size) => r && r.cost['median and slowest twentieth, ms'].find(c => c.size === size)
// what the page loads for her in this light: being.js, the data both forms need, and the data of this one
const size = (n, look) => { const w = { AVATAR: {} }; new Function('window', fs.readFileSync(new URL(`beings/${n}/being.js`, APP), 'utf8'))(w); const d = w.AVATAR[n]; return ['being.js', ...(d.data || []), ...(d.only && d.only[look] || [])].reduce((s, f) => s + fs.statSync(new URL(`beings/${n}/${f}`, APP)).size, 0) / 1024 }
const worst = (n, lights) => lights.filter(l => F[n][l]).flatMap(l => Object.entries(F[n][l]).map(([k, v]) => [v, k, l])).sort((a, b) => b[0] - a[0])[0]
const STATE = { wake: 'waking', sleep: 'falling asleep', 'say:about': 'speaking', 'say:long': 'speaking', listen: 'listening', think: 'thinking' }
let js = read('results.js')
for (const n of names) {
  const text = look => { const r = of(n, look); if (!r) return ''; const c = at(r, '1920x1080'); return `Fine detail against the picture: ${pc(r.inUse.idle.detail[1])} at rest, ${pc(r.inUse.speaking.detail[1])} speaking. A frame takes ${ms(c['idle, detail 0'][0])} of 16.7 ms. ${mb(size(n, look))} MB.`.replace(/(\d) (?=%|ms|MB)/g, '$1\u00a0') }
  const from = js.indexOf(`  ${n}: {`), a = js.indexOf('numbers: {', from), b = js.indexOf('}', a); if (from < 0 || a < 0) throw new Error(n); js = js.slice(0, a) + `numbers: { night: '${text('night')}', day: '${text('day')}' ` + js.slice(b); for (const l of ['night', 'day']) console.log(n.padEnd(10), l.padEnd(6), text(l))
}
fs.writeFileSync(new URL('results.js', here), js)
const soft = (n, look, size, key) => { const s = of(n, look) && of(n, look).soft, x = s && s['median and slowest twentieth, ms'].find(c => c.size === size); return x ? Math.round(x[key][0]) + ' ms' : '?' }
const table = look => {
  const row = (t, f) => `| ${t} | ${names.map(n => of(n, look) ? f(n, of(n, look)) : '?').join(' | ')} |`
  return [
    `| ${look === 'day' ? '**By day**' : '**By night**'} | ${names.map(n => n[0].toUpperCase() + n.slice(1)).join(' | ')} |`, '| --- |' + ' --- |'.repeat(names.length),
    row('Fine detail against the picture, at rest', (n, r) => pc(r.inUse.idle.detail[1])), row('the same, speaking', (n, r) => pc(r.inUse.speaking.detail[1])), row('the same, listening', (n, r) => pc(r.inUse.listening.detail[1])), row('the same, thinking', (n, r) => pc(r.inUse.thinking.detail[1])),
    row('One frame, 1920 × 1080, awake (slowest twentieth)', (n, r) => { const c = at(r, '1920x1080')['idle, detail 0']; return `${ms(c[0])} ms (${ms(c[1])})` }), row('the same, waking', (n, r) => { const c = r.cost['waking, 1920x1080']; return `${ms(c[0])} ms (${ms(c[1])})` }),
    row('Without a graphics card, 1280 × 720, least detail', n => soft(n, look, '1280x720', 'idle, detail 2')),
    row(look === 'day' ? 'Worst flicker, limit 25 %' : 'Worst flicker by night and at dusk, limit 25 %', n => { const w = worst(n, look === 'day' ? ['day'] : ['night', 'dusk']); return w ? `${w[0].toFixed(1)} %, ${STATE[w[1]]}` : '?' }),
    row('To load', n => mb(size(n, look)) + ' MB'), row('Memory on the card', (n, r) => r.memoryMB + ' MB'),
  ].join('\n')
}
let md = read('README.md'); const A = '<!-- measured -->', B = '<!-- /measured -->', a = md.indexOf(A), b = md.indexOf(B); if (a < 0 || b < 0) throw new Error('README.md has no place for the tables')
const both = table('night') + '\n\n' + table('day'); md = md.slice(0, a + A.length) + '\n' + both + '\n' + md.slice(b); fs.writeFileSync(new URL('README.md', here), md); console.log('\n' + both)
