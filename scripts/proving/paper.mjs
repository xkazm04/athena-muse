// Reads her page as the person has it, into the neutral form both arms are given in: headings, lines and points of
// words, with no panel, colour or control left. paper.py does the same for a chat's Markdown.
//
// A list that does not fit its panel is folded to "+5 more", and one press opens it. Those lines are read too, and
// marked `behind`: they are hers and count, and what stands there at first sight is counted beside it.

/** Runs in the page; answers [{k: "h" | "p" | "li", t, behind?}]. */
export const READ = `(() => {
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const blockOf = (el) => { while (el && getComputedStyle(el).display.startsWith("inline") && el.parentElement) el = el.parentElement; return el; };
  const words = (t) => t.replace(/\\s+/g, " ").trim();
  const out = [];
  const title = document.querySelector(".lm-head .lm-title");
  if (title) out.push({ k: "h", t: words(title.innerText) });
  for (const li of document.querySelectorAll(".lm-since li")) out.push({ k: "li", t: words([...li.children].filter((c) => c.tagName !== "TIME").map((c) => c.innerText).join(" ")) });
  // a folded item is only put away: shown again for the reading, and put away again
  const folded = [...document.querySelectorAll(".lm-canvas .lm-panel [data-more]")].flatMap((m) => [...m.parentElement.children].filter((c) => c !== m && c.hidden));
  for (const c of folded) c.hidden = false;
  for (const panel of document.querySelectorAll(".lm-canvas .lm-panel")) {
    const walk = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    const groups = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!n.data.trim() || !el || el.closest("svg, style, script, [aria-hidden='true'], [data-more], .lm-btn, .lm-px, .lm-pm") || !shown(el)) continue;
      const item = folded.find((c) => c.contains(el));
      const block = blockOf(el);
      const box = block.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue; // words for a screen reader
      const last = groups.at(-1);
      const mid = box.top + box.height / 2;
      const head = el.closest(".lm-pt, h1, h2, h3, h4");
      const k = head ? "h" : item || el.closest("li, [role=list] > *") ? "li" : "p";
      if (last && last.block === block && last.item === item && last.k === k) last.t += n.data;
      // a label and its figure stand beside each other, and so do the parts of one item: one line
      else if (last && last.k === k && k !== "h" && last.item === item && (item || Math.abs(mid - last.mid) < 6)) Object.assign(last, { t: last.t + "  " + n.data, block });
      else groups.push({ block, k, t: n.data, mid, item });
    }
    for (const g of groups) out.push({ k: g.k, t: words(g.t), ...(g.item ? { behind: true } : null) });
  }
  for (const c of folded) c.hidden = true;
  return out.filter((b) => b.t);
})()`;
