// Daybreak. The line is a horizon, so a change of light is not a fade: getting lighter, the new light rises out of the line and spreads over the page;
// getting darker, the old light draws back into it, the way she falls asleep. A fade would lead everything through the same grey.
// The browser keeps the old page as a picture for this second (view transitions), so nothing ever stands in two lights at once:
// she, her words and the cards all change exactly when the edge passes them. Who asked for less movement gets a short cross-fade; an old browser changes at once.
// One file, used by the first meeting and by the avatars' page.
window.makeDawn = function (o) {
  'use strict';
  const still = !!(o && o.still), root = document.documentElement, FULL = .74; // up to here the light is all there, then it thins out
  // Its shape: first it runs along the line as a thin strip, then it opens, and what is left of its curve is a horizon. Only the living page can wear a mask, the kept picture can't:
  // so in the morning the day has this shape, and in the evening the night has a hole of this shape, and it closes
  const wide = (r, W) => r * 2.4 + Math.min(r * 9, W * .68), shape = open => { const g = `radial-gradient(ellipse calc(var(--dawn)*2.4 + min(var(--dawn)*9,68vw)) var(--dawn) at var(--dawn-x) var(--dawn-y),${[[1, FULL], [.93, .79], [.74, .84], [.5, .885], [.26, .925], [.08, .965], [0, 1]].map(([a, s]) => `rgba(0,0,0,${open ? a : +(1 - a).toFixed(2)}) ${s * 100}%`).join(',')}) no-repeat`; return `-webkit-mask:${g};mask:${g}`; };
  const css = document.createElement('style');
  css.textContent = `@property --dawn{syntax:"<length>";inherits:true;initial-value:0px}
@keyframes dawn-rise{from{--dawn:0px}to{--dawn:var(--dawn-far)}}@keyframes dawn-set{from{--dawn:var(--dawn-far)}to{--dawn:0px}}@keyframes dawn-fade{from{opacity:0}}
[data-dawn]::view-transition{pointer-events:none}
[data-dawn]::view-transition-group(root),[data-dawn]::view-transition-image-pair(root),[data-dawn]::view-transition-old(root),[data-dawn]::view-transition-new(root){animation:none;mix-blend-mode:normal}
[data-dawn=rise]::view-transition-new(root){${shape(true)};animation:dawn-rise 1.4s cubic-bezier(.5,.03,.36,1) both}
[data-dawn=set]::view-transition-new(root){${shape(false)};animation:dawn-set 1.2s cubic-bezier(.5,0,.36,1) both}
[data-dawn=fade]::view-transition-new(root){animation:dawn-fade .34s linear both}
[data-dawn-now],[data-dawn-now] *,[data-dawn-now] *::before,[data-dawn-now] *::after{transition:none!important}`;
  document.head.append(css); let on = null, wish = null;

  // ---------- the hand ----------
  // While it lasts the browser feels only its own pictures, not the page: every card would believe the hand had gone (and the light question would go back and forth for ever), and a touch would be lost.
  // So for that second the page is felt here, by where its things lie; what the browser says about it in between is held back, and at the end the two are brought together again.
  // What the hand is on carries data-felt, because :hover is gone as well.
  const THINGS = 'button,a[href],input,textarea,select,label,[tabindex],.card' + (o && o.things ? ',' + o.things : ''), hand = { x: -1, y: -1, touch: true, on: [], owed: new Set(), down: null };
  const nowhere = t => t === root || t === document.body || t === document, line = el => { const a = []; for (; el && el !== root && el !== document.body; el = el.parentElement) a.push(el); return a; };
  const height = (el, top) => { let z = 0; for (; el && el !== top; el = el.parentElement) z = Math.max(z, +getComputedStyle(el).zIndex || 0); return z; };
  const above = (a, b) => { if (!b || b.contains(a)) return true; if (a.contains(b)) return false; let top = a.parentElement; while (top && !top.contains(b)) top = top.parentElement; const d = height(a, top) - height(b, top); return d ? d > 0 : !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING); };
  function under(x, y) { let best = null; for (const el of document.querySelectorAll(THINGS)) { const r = el.getBoundingClientRect(); if (x < r.left || x >= r.right || y < r.top || y >= r.bottom || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || getComputedStyle(el).pointerEvents === 'none') continue; if (above(el, best)) best = el; } return best; }
  const send = (type, el, e, up) => el.dispatchEvent(new PointerEvent(type, { bubbles: up, cancelable: up, composed: true, view: window, clientX: hand.x, clientY: hand.y, pointerId: e ? e.pointerId : 1, pointerType: e ? e.pointerType : 'mouse', isPrimary: true, button: e ? e.button : -1, buttons: e ? e.buttons : 0 }));
  function feel(now, e) { const was = hand.on; hand.on = now; for (const el of was) if (!now.includes(el)) { delete el.dataset.felt; if (el.isConnected) send('pointerleave', el, e, false); } for (const el of now.slice().reverse()) { if (on) el.dataset.felt = ''; if (!was.includes(el)) send('pointerenter', el, e, false); } if (on) root.style.cursor = now[0] ? getComputedStyle(now[0]).cursor : ''; }
  function begin() { hand.on = hand.touch || hand.x < 0 ? [] : line(document.elementFromPoint(hand.x, hand.y)); hand.owed.clear(); for (const el of hand.on) el.dataset.felt = ''; if (hand.on[0]) root.style.cursor = getComputedStyle(hand.on[0]).cursor; }
  // the browser feels the page again: it announces what the hand is on, which the page knows already, and what the hand has left in the meantime is told now
  function end() { root.style.cursor = ''; const mine = hand.on; hand.owed = new Set(mine); let n = 3; const look = () => { if (on) return; if (--n > 0) return requestAnimationFrame(look); for (const el of mine) delete el.dataset.felt; hand.owed.clear(); if (!hand.touch && hand.on === mine) feel(line(document.elementFromPoint(hand.x, hand.y)).filter(el => mine.includes(el))); hand.on = []; }; requestAnimationFrame(look); }
  addEventListener('pointermove', e => { if (!e.isTrusted) return; hand.x = e.clientX; hand.y = e.clientY; hand.touch = e.pointerType === 'touch'; if (on && !hand.touch) feel(line(nowhere(e.target) ? under(hand.x, hand.y) : e.target), e); }, { capture: true, passive: true });
  for (const t of ['pointerenter', 'pointerleave']) addEventListener(t, e => { if (!e.isTrusted || e.pointerType === 'touch') return; if (t === 'pointerenter') { hand.x = e.clientX; hand.y = e.clientY; hand.touch = false; } if (nowhere(e.target)) { if (on && t === 'pointerleave') { hand.x = -1; feel([], e); } return; } if (on || t === 'pointerenter' && hand.owed.delete(e.target)) e.stopImmediatePropagation(); }, true);
  for (const t of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(t, e => { if (!e.isTrusted) return; hand.x = e.clientX; hand.y = e.clientY; hand.touch = e.pointerType === 'touch'; const lost = on && nowhere(e.target), el = t === 'pointerdown' ? hand.down = lost ? under(hand.x, hand.y) : nowhere(e.target) ? null : e.target : hand.down; if (lost && el && el.isConnected) { e.stopImmediatePropagation(); send(t, el, e, true); } }, true);
  addEventListener('click', e => { const d = hand.down; if (!e.isTrusted || !e.detail) return; hand.down = null; if (!d || !nowhere(e.target)) return; const el = under(e.clientX, e.clientY); if (el && d.isConnected && (el.contains(d) || d.contains(el))) { e.stopImmediatePropagation(); el.click(); } }, true);

  // ---------- the light ----------
  // somebody wants another light while this one is still on its way: it hurries, and then the last wish follows
  const hurry = () => { for (const a of document.getAnimations()) if (a.effect && /^::view-transition/.test(a.effect.pseudoElement || '')) a.playbackRate = 4; };
  function change(w) { root.dataset.dawnNow = ''; try { w.change(); void root.offsetHeight; } finally { requestAnimationFrame(() => requestAnimationFrame(() => { delete root.dataset.dawnNow; })); } }
  async function run(more) {
    const w = wish; wish = null; const way = w ? w.way() : 0; if (!way) { if (more) end(); return; } if (!document.startViewTransition || document.visibilityState !== 'visible') { if (more) end(); return change(w); }
    const W = innerWidth, H = innerHeight, x = Math.max(0, Math.min(W, w.at[0])), y = Math.max(0, Math.min(H, w.at[1])), dx = Math.max(x, W - x), dy = Math.max(y, H - y); let far = dy / FULL; while (Math.hypot(dx / wide(far, W), dy / far) > FULL) far *= 1.01; // far enough for the last corner
    for (const [k, v] of [['x', x], ['y', y], ['far', far]]) root.style.setProperty('--dawn-' + k, v.toFixed(1) + 'px'); root.dataset.dawn = still ? 'fade' : way > 0 ? 'rise' : 'set'; if (!more) begin();
    const t = on = document.startViewTransition(() => change(w)), net = setTimeout(() => t.skipTransition(), 4000); /* a browser that gets stuck in it is told to stop: the light changes in any case, and the page goes on */ try { await t.ready; if (wish) hurry(); } catch (e) { /* the browser had no time for it: the light has changed all the same */ } try { await t.finished; } catch (e) { } clearTimeout(net); on = null; delete root.dataset.dawn; return run(true);
  }
  return {
    /** change(): puts everything into the new light at once. way(): more than 0 when it gets lighter, less when it gets darker, 0 when there is nothing to do any more; asked at the last moment. at: [x, y], the place on the line where it begins. */
    turn(change, way, at) { wish = { change, way, at }; if (on) hurry(); else run().catch(() => { }); }, get on() { return !!on; }
  };
};
