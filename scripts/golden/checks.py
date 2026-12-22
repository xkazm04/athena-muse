"""What the runner measures on screen at each stage, as one script evaluated in the page.

- `small`: text drawn under 12 px (an SVG text's size times its scale on screen), the framework's floor.
- `cut`: text cut where it stands: an ellipsis or a line clamp that hides words, or words hidden by a
  parent that clips them (overflow hidden), each with where it is. A part that scrolls is not cut.
- `outside`: text drawn past the window's edge with no scrolling parent to reach it.
- `stage_scrolls`: the stage's grid holds more than it shows (the parts do not fit the window).
- `page_scrolls`: the page itself scrolls.
- `panels`: each panel on the stage with its title, state and size, and whether its body hides content.
"""

# ruff: noqa: E501 (page scripts, prompts and report lines read better whole)

CHECK_JS = r"""
() => {
  const W = innerWidth, H = innerHeight;
  const vis = (el) => (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true);
  const where = (el) => {
    const panel = el.closest('[data-lm-panel]');
    const cls = (el.getAttribute('class') || el.tagName).toString().split(/\s+/)[0];
    return (panel ? panel.getAttribute('data-lm-panel') + ' ' : '') + cls;
  };
  const clipper = (el) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const ox = cs.overflowX, oy = cs.overflowY;
      if (/(auto|scroll)/.test(ox) || /(auto|scroll)/.test(oy)) return { el: a, scrolls: true };
      if (/(hidden|clip)/.test(ox) || /(hidden|clip)/.test(oy)) return { el: a, scrolls: false };
    }
    return null;
  };
  const small = [], cut = [], outside = [];
  const seen = new Set();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) {
    const n = tw.currentNode;
    const text = n.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const el = n.parentElement;
    if (!el || seen.has(el) || !vis(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    let fs = parseFloat(getComputedStyle(el).fontSize);
    if (el instanceof SVGElement && el.getScreenCTM) {
      const m = el.getScreenCTM();
      if (m) fs = fs * Math.hypot(m.a, m.b);
    }
    if (fs < 11.95) small.push({ text: text.slice(0, 48), px: Math.round(fs * 10) / 10, at: where(el) });
    const c = clipper(el);
    if (c && !c.scrolls) {
      const cr = c.el.getBoundingClientRect();
      if (r.right > cr.right + 2 || r.bottom > cr.bottom + 2 || r.left < cr.left - 2 || r.top < cr.top - 2) {
        // whole items that step aside are hidden, not clipped; only text cut by the edge counts
        const inside = r.right > cr.left && r.left < cr.right && r.bottom > cr.top && r.top < cr.bottom;
        if (inside) cut.push({ text: text.slice(0, 48), how: 'clipped', at: where(el) });
      }
    }
    if (!c || !c.scrolls) {
      if (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1) outside.push({ text: text.slice(0, 48), at: where(el) });
    }
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
      cut.push({ text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 48), how: 'ellipsis', at: where(el) });
    // a clamp hides words only when a whole line is hidden (a tall face's ascent is not a line)
    else if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && el.clientHeight > 0 &&
             el.scrollHeight - el.clientHeight > 0.5 * (parseFloat(cs.lineHeight) || 1.2 * parseFloat(cs.fontSize)))
      cut.push({ text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 48), how: 'clamp', at: where(el) });
  }
  const canvas = document.querySelector('.lm-canvas');
  const panels = [...document.querySelectorAll('[data-lm-panel]')].map((p) => {
    const r = p.getBoundingClientRect();
    const title = (p.querySelector('.lm-pt, .lm-ph h3, header h3, header') || p).textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
    const body = p.querySelector('.lm-pb');
    return {
      id: p.getAttribute('data-lm-panel'),
      title,
      state: p.getAttribute('data-state') || '',
      w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top),
      hides: body ? body.scrollHeight > body.clientHeight + 3 : false,
    };
  });
  return {
    small, cut, outside, panels,
    stage_scrolls: canvas ? canvas.scrollHeight > canvas.clientHeight + 2 : null,
    page_scrolls: document.scrollingElement.scrollHeight > H + 1,
  };
}
"""

#: The words a stage shows, for the persona's review and the transcript (the stage, not the chrome).
TEXT_JS = r"""
() => {
  const stage = document.querySelector('.lm-canvas') || document.querySelector('main') || document.body;
  return stage.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 6000);
}
"""
