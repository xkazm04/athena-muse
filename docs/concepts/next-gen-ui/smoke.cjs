// Optional regression check. Set PLAYWRIGHT_MODULE or install Playwright separately.
// node docs/concepts/next-gen-ui/smoke.cjs [--packed] [--only=relay,art,welcome] [--quick]
// Every project in every phase at three sizes, then one build-up per project from the first
// sentence to the composed workspace (skipped with --quick), then the first-run setup: engine,
// tone and twin to the summary at the 16:9 sizes and at 1440 × 900, where the stage is narrowest,
// each run with Athena's replies in another place (floating, header, corner), and once more with
// an API key and both optional steps skipped. Every page checks that the header's parts never
// overlap; each build-up checks its center layout and that B opens the whole blueprint and Enter
// comes back; a project mid-script checks each reply placement.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

const packed = process.argv.includes("--packed");
const quick = process.argv.includes("--quick");
const file = path.resolve(__dirname, packed ? "../../../runs/Athena-Lumen.html" : "lumen/index.html");
const only = (process.argv.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const IDS = ["relay", "art", "ocr", "hiring", "home"].filter(id => !only.length || only.includes(id));
const WELCOME = !only.length || only.includes("welcome");
const PHASES = ["build", "use", "next"];
const SIZES = [[1440, 900], [1280, 720], [1920, 1080]];
const url = hash => pathToFileURL(file).href + "#" + hash;
const skip = page => page.evaluate(() => [...document.querySelectorAll(".who button")].find(b => b.textContent === "Skip" && !b.hidden)?.click());

function watch(page) {
  const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  page.on("request", r => { if (!/^(file|data|blob):/.test(r.url())) errs.push("network " + r.url()); });
  return errs;
}
async function open(page, hash) {
  await page.goto(url(hash));
  await page.reload();
  await page.waitForTimeout(600);
  await skip(page);
}
// Panels whose body overflows. Journey panels that scroll by design are only checked sideways.
const clippedPanels = page => page.evaluate(() => [...document.querySelectorAll(".panel")].filter(p => {
  const b = p.querySelector(".pb"), scrolls = p.matches(".jr-ask,.jr-picp,#p-jr-mem,#p-jr-path,#p-jr-out");
  return b && ((!scrolls && b.scrollHeight > b.clientHeight + 3) || b.scrollWidth > b.clientWidth + 3);
}).map(p => p.id));

// Anything in the setup canvas that scrolls or cuts text. Smoke's panel check
// looks at .panel .pb; the setup card scrolls inside it, so look deeper. Previews that
// shorten a message on purpose (the full text is on the card or in another view) are left out.
const CLIPPED = () => [...document.querySelectorAll(".canvas[data-scene=welcome] *")].flatMap(el => {
  if (el.closest(".wl-hello, .pm, .panel.focus, .tw-learn, .tw-msg .wl-ot")) return [];
  const cs = getComputedStyle(el);
  if (cs.display === "none" || el.closest(".off")) return [];
  const out = [];
  if (/(auto|scroll|hidden)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 3) out.push(`y ${el.className} ${el.scrollHeight}>${el.clientHeight}`);
  if (cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) out.push(`cut ${el.textContent.slice(0, 40)}`);
  return out;
});
// The setup's layout: nothing of the panel drawn outside it, no two parts of the blueprint on top of each
// other, and no part hidden under the panel (except behind the centered summary and greeting, where the
// blueprint is softened on purpose until B brings it forward).
const LAYOUT = () => {
  const cv = document.querySelector(".canvas.wl"); if (!cv) return [];
  const out = [], exposed = cv.classList.contains("exposed"), cin = document.querySelector(".wl-cin");
  const hit = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
  if (!exposed && cin) {
    const r = cin.getBoundingClientRect();
    const bad = [...cin.querySelectorAll("*")].find(el => { const b = el.getBoundingClientRect(); return b.width && b.height && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1); });
    if (bad) out.push(`outside the panel: ${bad.className || bad.tagName}`);
  }
  const ns = [...document.querySelectorAll(".wl-n:not(.off)")].map(e => [e.dataset.id, e.getBoundingClientRect()]);
  const soft = cv.dataset.layout === "center" && document.querySelector(".wl-world")?.dataset.mode === "all";
  ns.forEach(([id, a], i) => {
    for (const [id2, b] of ns.slice(i + 1)) if (hit(a, b)) out.push(`parts overlap: ${id} / ${id2}`);
    if (!exposed && !soft && cin && hit(a, cin.getBoundingClientRect())) out.push(`part under the panel: ${id}`);
  });
  for (const col of document.querySelectorAll(".tw-mcol")) {
    const r = col.getBoundingClientRect();
    const bad = [...col.children].find(el => { const c = el.getBoundingClientRect(); return c.height && (c.bottom > r.bottom + 1 || c.right > r.right + 1); });
    if (bad) out.push(`outside the mirror column: ${bad.className}`);
  }
  return out;
};

// The header: the projects, the reply island (when replies sit there) and the status chips never overlap.
const BAR = () => {
  const r = s => document.querySelector(s)?.getBoundingClientRect(), out = [];
  const rail = r(".projects .rail"), status = r(".status");
  const isl = getComputedStyle(document.querySelector(".island")).display !== "none" ? r(".island") : null;
  if (rail && status && rail.right > status.left - 4) out.push("the projects run into the status chips");
  if (isl && (isl.left < rail.right - 1 || isl.right > status.left + 1 || isl.width < 280)) out.push(`the reply island has ${Math.round(isl.width)} px`);
  return out;
};
// Where Athena's words are: the bubble, the island, the dock, or the top of the panel that asks.
const VOICE_AT = () => {
  const v = document.querySelector(".voice"), p = v?.parentElement;
  const where = !p ? "nowhere" : p.matches(".bubble") ? "bubble" : p.matches(".island") ? "island" : p.matches(".dock") ? "corner" : p.closest(".vhost") ? "panel" : p.className;
  const b = document.querySelector(".bubble"), fr = document.querySelector(".frame").getBoundingClientRect(), br = b.getBoundingClientRect();
  const out = where === "bubble" && !b.hidden && (br.left < fr.left || br.right > fr.right || br.top < fr.top || br.bottom > fr.bottom) ? "the bubble leaves the window" : "";
  return { where, text: (v?.querySelector(".line")?.textContent || "").trim(), out };
};
// The first run: engine, tone (with a voice), twin (both channels, all three previews), the summary.
// Then, once: an API key with its cap, tone skipped, twin "Not now", back at the summary.
const WELCOME_RUNS = [[1366, 768, "float"], [1280, 720, "header"], [1920, 1080, "corner"], [1440, 900, "float"]];
const HOST = { float: "panel", header: "island", corner: "corner" };
async function checkWelcome(browser, indexUrl, runs = quick ? WELCOME_RUNS.slice(0, 3) : WELCOME_RUNS) {
  const fails = [];
  const state = page => page.evaluate(() => JSON.parse(localStorage.getItem("athena-next:lumen-welcome:state") || "{}"));
  for (const [w, h, reply] of runs) {
    const tag = `welcome ${reply} ${w}x${h}`;
    const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
    page.on("pageerror", e => fails.push(`${tag}: page error ${e.message}`));
    page.on("request", r => { if (!/^(file|data|blob):/.test(r.url())) fails.push(`${tag}: request ${r.url()}`); });
    // Parts move into place over .85 s, so the layout is read once they have settled.
    // Parts slide into place when the step changes: read the layout once two looks 200 ms apart agree.
    const settle = () => page.waitForFunction(() => { const k = [...document.querySelectorAll(".wl-n")].map(e => { const r = e.getBoundingClientRect(); return Math.round(r.x) + "," + Math.round(r.y); }).join("|"); const same = k === window.__wlk; window.__wlk = k; return same; }, null, { polling: 200, timeout: 3000 }).catch(() => {});
    const clip = async at => { await page.waitForTimeout(250); await settle(); for (const c of [...await page.evaluate(CLIPPED), ...await page.evaluate(LAYOUT), ...await page.evaluate(BAR)]) fails.push(`${tag} ${at}: ${c}`); };
    const click = async (sel, ms = 600) => { await page.locator(sel).first().click(); await page.waitForTimeout(ms); };
    // Acts, then waits until the question (or the phase) changes: the blueprint takes the answer first.
    const where = () => page.evaluate(() => (document.querySelector(".wl-card h3")?.textContent || "") + location.hash);
    const step = async (what, act) => {
      const before = await where();
      await act();
      await page.waitForFunction(b => (document.querySelector(".wl-card h3")?.textContent || "") + location.hash !== b, before, { timeout: 12000 })
        .catch(() => fails.push(`${tag}: stuck after ${what} at "${before}"`));
      await page.waitForTimeout(500);
    };
    const enter = what => step(what, () => page.keyboard.press("Enter"));
    const press = (what, sel) => step(what, () => page.locator(sel).first().click());
    const sign = what => step(what, async () => {
      await click(".wl-signb", 900);
      const hold = page.locator(".sheet .holdbtn").first();
      await hold.hover(); await page.mouse.down(); await page.waitForTimeout(1400); await page.mouse.up();
      await page.waitForFunction(b => !location.hash.endsWith(b), what === "engine" ? "/engine" : "/twin", { timeout: 12000 }).catch(() => {});
    });
    const at = async (ph, after) => { const hash = page.url().split("#")[1]; if (hash !== "welcome/" + ph) fails.push(`${tag}: ${after} went to ${hash}, not welcome/${ph}`); };
    // B hides the question and gives the blueprint the stage; Enter brings the same question back.
    const blueprint = async at => {
      const before = await where();
      await page.keyboard.press("b"); await page.waitForTimeout(900);
      if (!(await page.evaluate(() => document.querySelector(".canvas.wl")?.classList.contains("exposed") && getComputedStyle(document.querySelector(".wl-pill")).visibility === "visible"))) fails.push(`${tag} ${at}: B did not show the blueprint`);
      await clip(at + " · blueprint");
      await page.keyboard.press("Enter"); await page.waitForTimeout(900);
      if (await page.evaluate(() => document.querySelector(".canvas.wl")?.classList.contains("exposed"))) fails.push(`${tag} ${at}: Enter left the blueprint showing`);
      if (await where() !== before) fails.push(`${tag} ${at}: B and Enter changed the question`);
    };

    await page.goto(indexUrl + "#welcome/engine");
    await page.evaluate(r => { localStorage.clear(); localStorage.setItem("athena-next:lumen:reply", JSON.stringify(r)); }, reply);
    await page.reload(); await page.waitForTimeout(1500);
    await clip("hello");
    await press("begin", ".wl-begin"); await clip("account");
    await page.waitForTimeout(1200);
    const v = await page.evaluate(VOICE_AT);
    if (v.where !== HOST[reply] || !v.text) fails.push(`${tag}: Athena's words are in ${v.where} ("${v.text.slice(0, 30)}"), not ${HOST[reply]}`);
    if (await page.locator(".wl-mxr .wl-brand").count() !== 2) fails.push(`${tag}: the providers carry no brand marks`);
    await enter("the suggested Claude plan"); await clip("sign-in");
    await press("signing in", ".wl-signin .btn");
    await click(".wl-card [data-enter]", 2600); await clip("test");           // run the test call
    await press("the test", ".wl-card [data-enter]"); await clip("store");    // looks right
    if (!(await page.locator('.wl-n[data-id="cloud"] .wl-brand').count())) fails.push(`${tag}: the provider part shows no brand`);
    await blueprint("store");
    await sign("engine");
    await at("tone", "signing the engine");
    if ((await state(page)).a?.engine?.cap !== undefined) fails.push(`${tag}: a plan was asked for a spend cap`);
    await clip("tone · writing");
    await press("default writing", '.wl-cf button:has-text("Keep the defaults")'); await clip("tone · style");
    await enter("the style");
    await press("talking", '.wl-opt[data-v="talk"]'); await clip("tone · voice");
    await enter("the suggested voice"); await clip("tone · speech");
    await click('.wt-clipopt[data-v="a"]', 1500); await click('.wt-clipopt[data-v="b"]', 1500); await clip("tone · speech result");
    await enter("the speech"); await clip("tone · hearing");
    await enter("hearing on this computer");
    await at("twin", "finishing tone");
    const t = (await state(page)).a?.tone || {};
    if (t.talk !== "talk" || t.voice !== "heart" || t.hear !== "here" || !t.speech) fails.push(`${tag}: tone answers ${JSON.stringify(t)}`);
    await clip("twin · channels");
    await enter("both channels");
    if (await page.locator(".tw-mcol").count() !== 2) fails.push(`${tag}: the mirror does not show both channels`);
    for (const what of ["chat account", "chat examples", "chat voice", "email account", "email examples", "email voice"]) { await clip("twin · " + what); await enter(what); }
    await clip("twin · limits"); await blueprint("twin · limits");
    await enter("the limits"); await clip("twin · sign");
    await sign("twin");
    await at("ready", "signing the twin");
    const s = await state(page);
    if (!s.done?.twin || s.a?.twin?.channels !== "both" || !s.a?.twin?.["email.voice"]) fails.push(`${tag}: twin not set for both channels`);
    await clip("ready");
    if (await page.locator(".wl-n .wl-nt > span").count()) fails.push(`${tag}: a part of the blueprint still has a third row`);
    if (!(await page.locator('.wl-n[data-id="athena"] .seal').count())) fails.push(`${tag}: Athena's part does not carry her mark`);
    if (!(await page.locator(".wl-startb").count())) fails.push(`${tag}: no summary after the twin`);
    else { await click(".wl-startb", 1200); if (!page.url().endsWith("#relay/build")) fails.push(`${tag}: start went to ${page.url().split("#")[1]}`); }

    if (reply === runs[0][2] && w === runs[0][0]) {                            // an API key, then both skips
      await page.goto(indexUrl + "#welcome/engine");
      await page.evaluate(() => localStorage.clear());
      await page.reload(); await page.waitForTimeout(1500);
      await press("begin", ".wl-begin");
      await press("an Anthropic key", '.wl-opt[data-v="anthropic-key"]'); await clip("key");
      await click(".wl-apikey .wl-mini", 200); await press("the key", ".wl-apikey [data-enter]");
      await clip("cap"); await enter("the suggested cap");
      await click(".wl-card [data-enter]", 2600); await press("the test", ".wl-card [data-enter]");
      await sign("engine");
      if ((await state(page)).a?.engine?.cap !== 10) fails.push(`${tag}: a key got no $10 cap`);
      await at("tone", "the key path");
      await press("skipping tone", ".wl-skip"); await at("twin", "skipping tone");
      await press("skipping the twin", ".wl-skip"); await at("ready", "skipping the twin");
      const k = await state(page);
      if (k.done?.twin || !k.x?.twinSkipped) fails.push(`${tag}: "Not now" should leave the twin open, marked skipped`);
      if (!(await page.locator(".wl-twinb").count())) fails.push(`${tag}: summary offers no twin after "Not now"`);
      if (!/Cap \$10/.test(await page.locator(".wl-orow[data-id=engine]").innerText())) fails.push(`${tag}: summary does not show the cap`);
      await clip("ready after skips");
    }
    await page.context().close();
  }
  return fails;
}

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errs = watch(page);
    for (const id of IDS) for (const ph of PHASES) {
      const at = `${id}/${ph} ${w}x${h}`;
      await open(page, `${id}/${ph}`);
      await page.waitForTimeout(ph === "use" ? 2600 : 1800);
      const phase = await page.evaluate(() => document.querySelector(".frame")?.dataset.phase);
      if (phase !== ph) { problems.push(`${at}: opened as ${phase}, so the project has no ${ph} flow`); continue; }
      const clipped = await clippedPanels(page);
      if (clipped.length) problems.push(`${at}: content clipped in ${clipped.join(", ")}`);
      for (const b of await page.evaluate(BAR)) problems.push(`${at}: ${b}`);
      if (ph === "use") {
        const pending = await page.evaluate(() => document.querySelectorAll('.panel[data-state="pending"]').length);
        if (pending) problems.push(`${at}: ${pending} panels never composed`);
      } else if (ph === "build") {
        const s = await page.evaluate(() => ({ q: !!document.querySelector(".jr-qcard h3"), tiles: document.querySelectorAll(".jr-tile").length, wide: [".jr-in", ".jr-out", ".jr-grid"].some(k => { const e = document.querySelector(k); return e && e.scrollWidth > e.clientWidth + 3; }) }));
        if (!s.q) problems.push(`${at}: no question card`);
        if (!s.tiles) problems.push(`${at}: blueprint has no tiles`);
        if (s.wide) problems.push(`${at}: blueprint overflows sideways`);
        // The center layout: an interview's question mid-stage, the wings clear of it; the panel's top holds her words.
        const lay = await page.evaluate(() => {
          const r = s => document.querySelector(s)?.getBoundingClientRect(), ask = r("#p-jr-ask"), out = [];
          if (document.querySelector(".canvas")?.dataset.intake === "interview") {
            const left = r(".jr-left"), body = r("#p-jr-bp .jr-bpb"), cv = r(".canvas");
            if (Math.abs((ask.left + ask.right) / 2 - (cv.left + cv.right) / 2) > 3) out.push("the question is not mid-stage");
            if (!left || left.right > ask.left + 1) out.push("the left wing runs under the question");
            if (!body || body.left < ask.right - 1) out.push("the blueprint runs under the question");
          }
          if (!document.querySelector("#p-jr-ask .jr-voice .voice")?.textContent.trim()) out.push("Athena's words are not at the top of the question");
          return out;
        });
        for (const x of lay) problems.push(`${at}: ${x}`);
        const q0 = await page.evaluate(() => document.querySelector(".jr-qcard h3")?.textContent);
        await page.keyboard.press("b");
        await page.waitForFunction(() => !!document.querySelector("#p-jr-bp.focus"), null, { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(500);
        const open = await page.evaluate(() => !!document.querySelector("#p-jr-bp.focus") && getComputedStyle(document.querySelector(".jr-pill")).visibility === "visible");
        if (!open) problems.push(`${at}: B did not open the whole blueprint`);
        const wide = await clippedPanels(page);
        if (wide.length) problems.push(`${at}: the whole blueprint clips ${wide.join(", ")}`);
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => !document.querySelector("#p-jr-bp.focus"), null, { timeout: 4000 }).catch(() => problems.push(`${at}: Enter left the whole blueprint open`));
        if (await page.evaluate(() => document.querySelector(".jr-qcard h3")?.textContent) !== q0) problems.push(`${at}: B and Enter changed the question`);
      } else {
        const s = await page.evaluate(() => ({ paths: document.querySelectorAll(".jr-path").length, mem: document.querySelectorAll(".jr-mi").length, sig: !!document.querySelector(".sigcard") }));
        if (s.paths !== 3) problems.push(`${at}: ${s.paths} paths instead of 3`);
        if (!s.mem) problems.push(`${at}: nothing to remember`);
        if (!s.sig) problems.push(`${at}: no signature for the chosen path`);
      }
      const title = await page.evaluate(() => (document.querySelector("h1")?.textContent || "").trim());
      if (!title) problems.push(`${at}: empty headline`);
    }
    if (errs.length) problems.push(`${w}x${h}: ` + [...new Set(errs)].join(" | "));
    await page.close();
  }
  if (!quick) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errs = watch(page);
    for (const id of IDS) {
      await open(page, `${id}/build`);
      await page.waitForTimeout(1500);
      if (await page.evaluate(() => document.querySelector(".frame")?.dataset.phase) !== "build") continue;
      for (let i = 0; i < 20 && !(await page.$(".jr-ready")); i++) { await page.keyboard.press("Enter"); await page.waitForTimeout(700); }
      if (!(await page.$(".jr-ready"))) { problems.push(`${id} journey: build-up never finished`); continue; }
      await page.click(".jr-ready .btn.primary");
      await page.waitForTimeout(800);
      const hold = page.locator(".sheet .holdbtn").first();
      await hold.hover(); await page.mouse.down(); await page.waitForTimeout(1400); await page.mouse.up();
      await page.waitForFunction(() => document.querySelector(".frame")?.dataset.phase === "use", null, { timeout: 8000 }).catch(() => problems.push(`${id} journey: signing access did not open the workspace`));
      await page.waitForTimeout(2500);
      await skip(page);
      await page.waitForTimeout(3000);
      const s = await page.evaluate(() => ({ pending: document.querySelectorAll('.panel[data-state="pending"]').length, flying: document.querySelectorAll(".jr-flying").length }));
      if (s.pending) problems.push(`${id} journey: ${s.pending} panels never composed after the build-up`);
      if (s.flying) problems.push(`${id} journey: ${s.flying} blueprint tiles left on screen`);
    }
    if (errs.length) problems.push(`journeys: ` + [...new Set(errs)].join(" | "));
    await page.close();
  }
  if (IDS.includes("relay")) for (const [w, h] of [[1366, 768], [1440, 900]]) for (const reply of ["float", "header", "corner"]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errs = watch(page);
    for (const ph of ["use", "next"]) {
      const at = `replies ${reply} relay/${ph} ${w}x${h}`;
      await page.goto(url("relay/" + ph));
      await page.evaluate(r => localStorage.setItem("athena-next:lumen:reply", JSON.stringify(r)), reply);
      await page.reload(); await page.waitForTimeout(3600);
      const v = await page.evaluate(VOICE_AT);
      const want = reply === "float" ? "bubble" : reply === "header" ? "island" : "corner";
      if (v.where !== want || !v.text) problems.push(`${at}: Athena's words are in ${v.where}, not ${want}`);
      if (v.out) problems.push(`${at}: ${v.out}`);
      for (const b of await page.evaluate(BAR)) problems.push(`${at}: ${b}`);
    }
    if (errs.length) problems.push(`replies ${reply} ${w}x${h}: ` + [...new Set(errs)].join(" | "));
    await page.close();
  }
  if (WELCOME) problems.push(...await checkWelcome(browser, pathToFileURL(file).href));
  await browser.close();
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  console.log(`smoke green: ${IDS.length} projects × ${PHASES.length} phases × ${SIZES.length} sizes${quick ? "" : ", plus each build-up end to end"}${IDS.includes("relay") ? ", plus three reply placements" : ""}${WELCOME ? ", plus the first-run setup" : ""}${packed ? " (packed)" : ""}`);
})().catch(e => { console.error(e); process.exit(1); });
