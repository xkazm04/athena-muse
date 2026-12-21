"use strict";
// Setup · Tone (optional): how Athena writes to you and, only if you want, how she talks and how she hears you.
// Writing and talking are calibrated separately: a reply you read and a sentence you hear are judged differently.
// The audio options follow the desktop app's voice settings: Kokoro voices that run on this computer, a speed,
// how much is said aloud, and for hearing you Whisper on this computer or the system speech service, with a
// hold-to-talk key. Voices here are simulated; a sample may play with a voice built into this computer.
(() => {
  const { h, IC, icon, phase, node, link, kind, opt, part, Q } = WL;
  const S = () => WL.st, T = () => WL.st.a.tone;
  const save = () => WL.save();
  const phrase2 = v => WL.phrase(v);
  // An option row that holds its own play button (a button can't hold another button).
  const row = (v, on, pick, ...kids) => {
    const el = h("div.wl-opt", { role: "button", tabindex: "0", class: on ? "on" : "", data: { v } }, ...kids);
    el.addEventListener("click", e => { if (!e.target.closest(".wt-play")) pick(e.currentTarget); });
    el.addEventListener("keydown", e => { if (e.key === " ") { e.preventDefault(); pick(el); } });
    return el;
  };

  // ---------- writing ----------
  const DIALS = [["warmth", "Warmth", ["Matter-of-fact", "Reserved", "Friendly", "Warm", "Very warm"]], ["brevity", "Brevity", ["Thorough", "Detailed", "Balanced", "Brief", "Very brief"]],
    ["challenge", "Challenge", ["Goes along", "Mild", "Asks gently", "Pushes back", "Blunt"]], ["initiative", "Initiative", ["Waits to be asked", "Offers", "Prepares some", "Prepares ahead", "Prepares everything"]]];
  const TPRE = { calm: ["Calm colleague", { warmth: 2, brevity: 3, challenge: 2, initiative: 1 }], straight: ["Straight talker", { warmth: 1, brevity: 4, challenge: 4, initiative: 2 }], coach: ["Warm coach", { warmth: 4, brevity: 1, challenge: 2, initiative: 2 }] };
  const ROUNDS = [
    { you: "I'll skip the tests this time. The deadline is tight.", a: ["Understood. I'll note the risk in the release notes.", { challenge: -1, brevity: 1 }, "Goes along"], b: ["I'd push back: the last two releases without tests needed hotfixes. Shall I run the 40 fastest tests instead? est. 6 min.", { challenge: 2 }, "Pushes back"] },
    { you: "Long day. Nothing went right.", a: ["That sounds draining. Do you want to talk it through, or shall I just clear tomorrow morning?", { warmth: 2, brevity: -1 }, "Warmer"], b: ["Noted. Tomorrow has three meetings; I can move one.", { warmth: -1, brevity: 1 }, "Briefer"] },
    { you: "The electricity bill is due in three days.", a: ["I'll remind you on Thursday. It's est. 1,840 Kč.", { initiative: -1 }, "Waits"], b: ["I prepared Friday's payment, est. 1,840 Kč. It waits for your signature.", { initiative: 2 }, "Prepares ahead"] },
  ];
  const dials = () => (S().x.dials ||= { ...WL.CALM });
  const clampD = d => Object.fromEntries(DIALS.map(([k]) => [k, Math.max(0, Math.min(4, d[k]))]));
  const addD = (d, x) => clampD(Object.fromEntries(DIALS.map(([k]) => [k, d[k] + (x[k] || 0)])));
  const presetOf = d => Object.entries(TPRE).find(([, [, v]]) => DIALS.every(([k]) => v[k] === d[k]))?.[0];
  const toneName = d => (presetOf(d) ? TPRE[presetOf(d)][0] : "Your own mix");
  const toneWords = d => `${DIALS[1][2][d.brevity].toLowerCase()}, ${DIALS[2][2][d.challenge].toLowerCase()}, ${DIALS[3][2][d.initiative].toLowerCase()}`;
  const SITUATION = "The demo crashed in front of the client.";
  function reply(d) {
    const warm = ["", "That's a rough moment.", "That's a rough moment, I'm sorry.", "Oh no, I'm sorry. That's hard in front of a client.", "I'm really sorry, that sounds stressful. You've handled worse."][d.warmth];
    const ch = ["", "", "The log points at the export step.", "Before we promise a fix: the log points at the export step we didn't test.", "Before anything else: we skipped testing the export step, and that's where it broke."][d.challenge];
    const ini = ["Tell me if you want me to look at the log.", "I can pull the crash log when you're ready.", "I pulled the crash log and found the failing step.", "I pulled the crash log and drafted a two-line note to the client. It waits for you.", "I pulled the log, drafted a note to the client and held 30 minutes tomorrow to fix it. Both wait for you."][d.initiative];
    const extra = d.brevity <= 1 ? "No rush. We can go through it together whenever you like." : "";
    const max = [5, 5, 3, 2, 2][d.brevity];
    const pool = [[ini, 9], [warm, d.warmth + .5], [ch, d.challenge], [extra, 1]].filter(([t]) => t).sort((x, y) => y[1] - x[1]).slice(0, max).map(([t]) => t);
    return [warm, ch, ini, extra].filter(t => t && pool.includes(t)).join(" ");
  }

  // ---------- talking and hearing ----------
  const TALK = {
    text: { label: "Text only, for now", short: "Text only", sub: "Turn my voice on any time in Settings" },
    gist: { label: "Short spoken summaries", short: "Spoken summaries", sub: "I say the gist aloud; details stay on screen" },
    talk: { label: "Talk with me", short: "Talks with you", sub: "Hold a key to talk; I answer aloud" },
  };
  const VOICES = [
    { v: "heart", label: "Heart", sub: "Warm, expressive · US English", pitch: 1.05 },
    { v: "bella", label: "Bella", sub: "Bright, quick · US English", pitch: 1.15 },
    { v: "emma", label: "Emma", sub: "Calm, clear · British English", pitch: 1 },
    { v: "george", label: "George", sub: "Low, steady · British English", pitch: .85 },
  ];
  const PACE = [["Slow", .8], ["Unhurried", .9], ["Normal", 1], ["Brisk", 1.1], ["Fast", 1.2]];
  const DETAIL = ["Just the gist", "A short version", "The full text"];
  const DELIVERY = ["Plain", "Friendly", "Warm"];
  const talkD = () => (S().x.talk ||= { pace: 2, detail: 1, warmth: 1 });
  const LISTEN = [
    { moment: "Morning, before your first meeting", a: ["Three things today. The review moved to Thursday. Mara needs a date by Friday. Rain from five.", { pace: 1, detail: -1, warmth: -1 }, "Brisk"],
      b: ["Good morning. A lighter day than yesterday: the review moved to Thursday, so the afternoon is yours. One thing to watch: Mara would like a date by Friday.", { pace: -1, detail: 1, warmth: 1 }, "Relaxed"] },
    { moment: "A mail arrives while you're cooking", a: ["Jonas wrote: the slides, and moving your call to Friday at three. Want a draft?", { detail: -1 }, "The gist"],
      b: ["Jonas Weber wrote at 10:31. Quote: Hi! Could you send me the slides from Tuesday's review? And could we move our call to Friday at 3? End quote. Shall I draft a reply?", { detail: 1 }, "Read in full"] },
  ];
  const HEAR = {
    here: { label: "On this computer", short: "Whisper, here", sub: "Whisper · your audio never leaves · est. 8 MB + a model from 75 MB", icon: IC.chip },
    system: { label: "System speech service", short: "System service", sub: "No setup · your audio goes to the system vendor's cloud", icon: IC.cloud },
    type: { label: "Type only", short: "Type only", sub: "No microphone", icon: IC.tone },
  };
  const voiceOf = v => VOICES.find(x => x.v === v) || VOICES[0];
  const talks = () => { const t = WL.val("tone", "talk"); return t && t !== "text"; };
  const talkLine = () => {
    const t = T().talk;
    if (!t || t === "text") return "Text only";
    const d = talkD(), v = T().voice ? voiceOf(T().voice).label : "a voice";
    return `${TALK[t].short} · ${v} · ${PACE[d.pace][0].toLowerCase()}${T().hear && t === "talk" ? ` · hears you: ${HEAR[T().hear].short.toLowerCase()}` : ""}`;
  };

  // A sample: the waveform moves for as long as the sentence would take; a built-in voice reads it when one exists.
  let speaking = null;
  function play(text, wave, { rate = 1, pitch = 1 } = {}) {
    stop();
    const secs = Math.max(1.6, text.split(/\s+/).length / (2.6 * rate));
    wave?.classList.add("on"); wave?.style.setProperty("--dur", secs + "s");
    speaking = { wave, t: setTimeout(stop, secs * 1000) };
    try {
      const ss = window.speechSynthesis, vs = ss?.getVoices().filter(v => v.localService && /^en/i.test(v.lang)) || [];
      if (vs.length) { ss.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = vs[0]; u.rate = rate; u.pitch = pitch; ss.speak(u); }
    } catch { /* no voice here: the waveform alone */ }
  }
  function stop() { if (!speaking) return; clearTimeout(speaking.t); speaking.wave?.classList.remove("on"); speaking = null; try { window.speechSynthesis?.cancel(); } catch { /* none */ } }
  const wave = (n = 28, seed = 3) => h("span.wt-wave", Array.from({ length: n }, (_, i) => h("i", { style: { "--h": (0.25 + Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * .6 + seed * 2))) .toFixed(2), "--d": (i % 7) * .07 + "s" } })));
  const playBtn = (text, w, opts, label = "Play") => h("button.wt-play", { type: "button", title: `${label} · simulated voice`, "aria-label": label, on: { click: e => { e.stopPropagation(); play(text, w, opts); } } }, h("span", { html: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5Z"/></svg>' }));

  // ---------- kinds ----------
  // Three quick rounds: each pick moves a writing dial, and the dial moves in the blueprint.
  kind("tone-ab", (s, a) => {
    const x = a.x; x.r ??= 0; x.picks ??= [];
    if (x.r >= ROUNDS.length) { x.r = 0; x.picks = []; }
    const r = ROUNDS[x.r];
    const pick = async (side, el) => {
      if (a.R.busy || x.lock) return;
      x.lock = true;
      const fx = side === "either" ? {} : r[side][1];
      S().x.dials = addD(dials(), fx); x.picks.push(side); save();
      const lab = side === "either" ? "Either is fine" : r[side][2];
      WL.draw(); WL.pulse("writes"); a.R.landed = { id: "writes", label: `${toneName(dials())} · ${lab.toLowerCase()}`, at: a.s };
      await a.c.sleep(380);
      x.lock = false;
      if (!a.R.alive()) return;
      if (x.r + 1 >= ROUNDS.length) { const v = x.picks.slice(); x.r = ROUNDS.length; a.pick(v, el); return; }
      x.r++; save(); a.rerender();
    };
    return h("div.wt-ab",
      h("div.wt-round", ROUNDS.map((_, i) => h("i", { class: i < x.r ? "done" : i === x.r ? "on" : "" })), h("span", `Round ${x.r + 1} of ${ROUNDS.length}`)),
      h("div.wt-you", h("small", "You say"), h("q", r.you)),
      ["a", "b"].map((side, i) => h("button.wl-opt.wt-rep", { type: "button", data: { v: side }, on: { click: e => pick(side, e.currentTarget) } }, h("span.wl-k", String(i + 1)), h("span.wl-ot", h("b", r[side][0])))),
      h("div.wl-row", h("button.wl-mini", { type: "button", on: { click: e => pick("either", e.currentTarget) } }, "Either is fine"), h("span.wl-hint", "No right answer: pick what you'd rather read on a busy day")));
  });
  // The result in words, with a sample reply; Adjust opens the four dials.
  kind("tone-style", (s, a) => {
    const d = dials();
    const sample = h("p.wt-sample", reply(d));
    const name = h("b", toneName(d)), words = h("span", toneWords(d));
    const sliders = h("div.wt-dials", { hidden: !a.x.open }, DIALS.map(([k, label, ws]) => {
      const out = h("em", ws[d[k]]);
      const inp = h("input", { type: "range", min: 0, max: 4, step: 1, value: d[k], "aria-label": label });
      inp.addEventListener("input", () => { S().x.dials = { ...dials(), [k]: +inp.value }; out.textContent = ws[+inp.value]; const nd = dials(); sample.textContent = reply(nd); name.textContent = toneName(nd); words.textContent = toneWords(nd); save(); WL.draw(); });
      return h("label.wt-dial", h("span", label), inp, out);
    }));
    const adj = h("button.wl-mini", { type: "button", on: { click: () => { a.x.open = !a.x.open; sliders.hidden = !a.x.open; wrap.classList.toggle("open", !!a.x.open); adj.textContent = a.x.open ? "Hide the dials" : "Adjust"; } } }, a.x.open ? "Hide the dials" : "Adjust");
    const wrap = h("div.wt-style", { class: a.x.open ? "open" : "" },
      h("div.wt-name", name, words),
      h("div.wt-chat", h("div.wt-in", h("small", "You"), SITUATION), h("div.wt-out", h("small", "Athena"), sample)),
      sliders,
      h("div.wl-row", h("button.btn.primary", { type: "button", data: { enter: "1" }, on: { click: e => a.pick({ ...dials() }, e.currentTarget) } }, "That's right"), adj));
    return wrap;
  });
  kind("tone-voice", (s, a) => h("div.wl-opts.wt-voices", VOICES.map((o, i) => {
    const w = wave(18, i + 2);
    const el = row(o.v, a.cur === o.v, t => a.pick(o.v, t), h("span.wl-k", String(i + 1)),
      playBtn(`Hi, I'm Athena. This is how I sound as ${o.label}.`, w, { pitch: o.pitch, rate: PACE[talkD().pace][1] }),
      h("span.wl-ot", h("b", o.label), h("small", o.sub)), w, a.rec === o.v ? h("em.wl-tag.sug", "Suggested") : null);
    el.addEventListener("mouseenter", () => a.preview(o.v)); el.addEventListener("mouseleave", () => a.preview(undefined));
    return el;
  }), h("p.wl-note", "Runs on this computer after a one-time download (est. 400 MB). Simulated: a sample may play with a voice built into this computer.")));
  // Two spoken moments, each said two ways; picks move how I talk, separately from how I write.
  kind("tone-listen", (s, a) => {
    const x = a.x; x.r ??= 0; x.picks ??= [];
    const v = voiceOf(T().voice), d = talkD();
    if (x.r >= LISTEN.length) {
      const out = h("em", PACE[d.pace][0]);
      const inp = h("input", { type: "range", min: 0, max: 4, step: 1, value: d.pace, "aria-label": "Speed" });
      const w = wave(30, 5);
      const line = "Three things today. The review moved to Thursday, and Mara needs a date by Friday.";
      inp.addEventListener("input", () => { S().x.talk = { ...talkD(), pace: +inp.value }; out.textContent = PACE[+inp.value][0]; save(); WL.draw(); });
      inp.addEventListener("change", () => play(line, w, { rate: PACE[talkD().pace][1], pitch: v.pitch }));
      return h("div.wt-listen",
        h("div.wt-name", h("b", `${v.label} · ${PACE[d.pace][0].toLowerCase()}`), h("span", `${DETAIL[d.detail]} · ${DELIVERY[d.warmth].toLowerCase()} delivery`)),
        h("div.wt-clip", playBtn(line, w, { rate: PACE[d.pace][1], pitch: v.pitch }), w),
        h("label.wt-dial", h("span", "Speed"), inp, out),
        h("div.wl-row", h("button.btn.primary", { type: "button", data: { enter: "1" }, on: { click: e => a.pick({ ...talkD() }, e.currentTarget) } }, "That's how I should sound"),
          h("button.wl-mini", { type: "button", on: { click: () => { x.r = 0; x.picks = []; S().x.talk = { pace: 2, detail: 1, warmth: 1 }; save(); a.rerender(); WL.draw(); } } }, "Listen again")));
    }
    const r = LISTEN[x.r];
    const pick = async (side, el) => {
      if (a.R.busy || x.lock) return;
      x.lock = true; stop();
      const fx = r[side][1], t = talkD();
      S().x.talk = { pace: Math.max(0, Math.min(4, t.pace + (fx.pace || 0))), detail: Math.max(0, Math.min(2, t.detail + (fx.detail || 0))), warmth: Math.max(0, Math.min(2, t.warmth + (fx.warmth || 0))) };
      x.picks.push(side); x.r++; save();
      WL.draw(); WL.pulse("talks"); a.R.landed = { id: "talks", label: r[side][2], at: a.s };
      await a.c.sleep(380);
      x.lock = false;
      if (a.R.alive()) a.rerender();
    };
    return h("div.wt-listen",
      h("div.wt-round", LISTEN.map((_, i) => h("i", { class: i < x.r ? "done" : i === x.r ? "on" : "" })), h("span", `Moment ${x.r + 1} of ${LISTEN.length}`)),
      h("div.wt-you", h("small", "The moment"), h("q", r.moment)),
      ["a", "b"].map((side, i) => { const w = wave(26, i * 3 + x.r); const el = row(side, false, t => pick(side, t),
        h("span.wl-k", String(i + 1)), playBtn(r[side][0], w, { rate: side === "a" ? 1.1 : .92, pitch: v.pitch }), h("span.wl-ot", h("b", r[side][2]), h("small", r[side][0])), w); el.classList.add("wt-clipopt"); return el; }),
      h("p.wl-note", `Spoken as ${v.label}. Play each, then pick the one you'd rather hear.`));
  });
  kind("tone-hear", (s, a) => h("div.wt-hear", h("div.wl-opts", Object.entries(HEAR).map(([v, o], i) => opt({ v, ...o }, i, a, { on: a.cur === v }))),
    h("div.wt-key", h("span", "Hold to talk, anywhere"), h("kbd", "Right Ctrl"), h("small", "Change the key in Settings"))));

  // ---------- the phase ----------
  phase({
    id: "tone", label: "Tone", need: "Optional", icon: IC.tone, mode: "tone",
    head: () => ({ kicker: ["Setup", "First run", "Tone · optional"], title: "How Athena <em>sounds</em>" }),
    sub: () => (S().done.tone ? toneName(dials()) : "Optional"),
    summary: () => toneName(dials()),
    summary2: () => talkLine(),
    reset: x => { Object.assign(x, { dials: null, talk: null }); delete x["tone.write"]; delete x["tone.speech"]; },
    hi: R => (R.cur?.id === "write" ? "Now how I sound. Three quick rounds: pick the reply you'd rather read." : `Picking up where you left off: ${R.cur.short.toLowerCase()}.`),
    skip: { label: "Skip tone", run: R => { S().x.dials = { ...WL.CALM }; Object.assign(T(), { write: "default", style: { ...WL.CALM }, talk: "text" }); Object.assign(S().how.tone, { write: "skipped", style: "skipped", talk: "skipped" }); S().done.tone = true; save(); R.c.stepper(); R.c.go(S().done.twin ? "ready" : "twin", { replay: false }); } },
    more: () => [h("p.lead", "Tone is optional."), h("p", "The default is a calm colleague: brief, asks gently, waits to be asked. Talking is off until you turn it on.")],
    steps: [
      { id: "write", short: "Writing", kind: "tone-ab", q: "Which reply sounds right?", noUnsure: true,
        why: "Three quick rounds. Each pick moves a dial in how I write.",
        decide: a => { S().x.dials = { ...WL.CALM }; return a.R.answer(a.s, "default", "athena"); }, decideLabel: "Keep the defaults",
        val: v => (v === "default" ? "Calm colleague" : toneName(dials())),
        said: v => (v === "default" ? "Defaults kept: a calm colleague." : `That reads as “${toneName(dials())}”.`),
        more: () => [h("p.lead", "Two replies to the same moment."), h("ul.dots", h("li", "Each pick nudges one or two of four dials: warmth, brevity, challenge and initiative."), h("li", "“Either is fine” leaves them where they are."), h("li", "Next you see the result, and can adjust it."))] },
      { id: "style", short: "Style", kind: "tone-style", slot: "writes", q: () => (presetOf(dials()) ? `I'll write like a ${toneName(dials()).toLowerCase()}. Right?` : "I'll write in your own mix. Right?"),
        why: "Here's a reply in that style. Adjust any dial and it rewrites itself.", noUnsure: true,
        rec: () => ({ ...dials() }), decide: a => a.R.answer(a.s, { ...dials() }, "athena"), assume: () => ({ ...dials() }),
        val: () => toneName(dials()), said: () => phrase2({ brief: "Writing set. Now: should I also talk?", plain: "That's how I'll write. Now, should I also talk out loud?" }),
        more: () => [h("p.lead", "What each dial changes."), h("div.rows", DIALS.map(([k, label, ws]) => h("div.row", h("span", h("b", label), h("small", `${ws[0]} … ${ws[4]}`)), h("span.pill.accent", ws[dials()[k]])))), h("p.wl-note", "Private conversations stay separate from work, whatever the tone.")] },
      { id: "talk", short: "Voice", kind: "choice", slot: "talks", q: "Should I talk out loud, too?",
        why: "Talking is set apart from writing: a sentence you hear works differently from one you read.",
        opts: () => Object.entries(TALK).map(([v, o]) => ({ v, ...o })), rec: "text",
        because: "Start with text; add a voice any time. It needs a one-time download (est. 400 MB).",
        resets: ["voice", "speech", "hear"],
        said: v => (v === "text" ? "Text only. You can turn my voice on later." : "Then pick a voice. Press play to hear each."),
        more: () => [h("p.lead", "Three ways to use my voice."), h("ul.dots", h("li", "Text only: nothing is spoken."), h("li", "Spoken summaries: I say the gist; the details stay on screen."), h("li", "Talk with me: hold a key, speak, and I answer aloud.")), h("p.wl-note", "Speech runs on this computer (Kokoro). Hearing you can run here too (Whisper).")] },
      { id: "voice", short: "Which voice", kind: "tone-voice", slot: "talks", when: a => a.talk && a.talk !== "text", q: "Which voice should I use?",
        why: "Press play on each, then pick the one you'd like to hear every day.",
        opts: () => VOICES.map(v => ({ v: v.v, label: v.label })), rec: "heart",
        val: v => `${voiceOf(v).label}'s voice`, said: v => `${voiceOf(v).label}. Now, how should I talk?` },
      { id: "speech", short: "How I talk", kind: "tone-listen", slot: "talks", noUnsure: true, when: a => a.talk && a.talk !== "text", q: "How should I sound when I talk?",
        why: "Two moments, each said two ways. This tunes speech only; writing stays as set.",
        rec: () => ({ ...talkD() }), decide: a => { S().x.talk = { pace: 2, detail: 1, warmth: 1 }; return a.R.answer(a.s, { ...talkD() }, "athena"); }, decideLabel: "Keep the defaults",
        val: () => `${PACE[talkD().pace][0]} · ${DETAIL[talkD().detail].toLowerCase()}`, said: () => (T().talk === "talk" ? "Last one: how should I hear you?" : "Saved. That's how I'll sound."),
        more: () => [h("p.lead", "What talking changes."), h("ul.dots", h("li", "Speed: from slow to fast, 0.8× to 1.2×."), h("li", "Detail: just the gist, a short version, or the full text read aloud."), h("li", "Delivery: plain, friendly or warm.")), h("p.wl-note", "Writing keeps its own dials.")] },
      { id: "hear", short: "Hearing", kind: "tone-hear", slot: "hears", when: a => a.talk === "talk", q: "How should I hear you?",
        why: "When you hold the key, your voice becomes text. Where that happens is your choice.",
        opts: () => Object.entries(HEAR).map(([v, o]) => ({ v, label: o.label, short: o.short })), rec: "here",
        because: "Your audio never leaves this computer. Compare both on your microphone in Settings.",
        said: v => (v === "system" ? "The system service, then. I'll say so whenever audio leaves." : "Saved."),
        more: () => [h("p.lead", "Two ways to turn your voice into text."), h("ul.dots", h("li", "On this computer: Whisper. Audio stays here; a one-time download (est. 8 MB engine, a model from 75 MB)."), h("li", "System speech service: no setup, but the audio is sent to the system vendor's cloud service.")), h("p.wl-note", "Settings can compare both on one recording of your microphone.")] },
    ],
    finish(R) {
      S().done.tone = true; save(); R.c.stepper(); stop();
      const twin = !S().done.twin;
      R.c.say(twin ? phrase2({ brief: "Tone set. Last, optional: a twin.", warm: "Lovely, that's how I'll sound. Last and optional: a twin that drafts in your voice.", plain: "That's my tone. Last, and optional: a twin that drafts in your voice." }) : "Tone saved.");
      R.c.later(() => R.c.go(twin ? "twin" : "ready", { replay: false }), 1400);
    },
    prompts: R => [
      { label: "Make it more direct", match: /direct|blunt|straight/i, run: async (c, q) => { S().x.dials = { ...TPRE.straight[1] }; save(); WL.draw(); if (R.cur?.kind === "tone-style") R.rerender(); await c.say("Straighter: brief, and I'll push back when something looks risky.", { you: q }); } },
      { label: "Can you talk?", match: /talk|voice|speak|audio|hear/i, run: (c, q) => c.say("Yes, if you want: I can say short summaries, or talk with you while you hold a key. It all runs on this computer.", { you: q }) },
      { label: "Skip tone", match: /skip|default/i, run: () => R.P.skip.run(R) },
    ],
  });
  // ---------- tone parts of the blueprint: three lanes between you and Athena ----------
  const lane = (id, label) => ({ id, cls: "lane", ph: "tone", title: label });
  node({ ...lane("writes", "Writes to you"), at: { all: [29, 13], tone: [44, 20], "tone@center": [87, 18] },
    state: () => (WL.isPv("tone", "write") || WL.isPv("tone", "style") ? "ghost" : WL.has("tone", "style") || WL.has("tone", "write") ? "set" : S().x.dials ? "set" : "empty"),
    draw: (q, mode) => {
      const d = dials();
      const bars = h("span.wt-meter", DIALS.map(([k, label, ws]) => h("span", { title: `${label}: ${ws[d[k]]}` }, h("small", label), h("span", [0, 1, 2, 3, 4].map(i => h("i", { class: i <= d[k] ? "on" : "" }))))));
      return [h("span.wl-ni", { html: icon(IC.tone) }), h("span.wl-nt", h("small", "Writes to you"), h("b", toneName(d))), mode === "all" ? null : bars];
    },
    open: () => h("div", h("p", reply(dials())), h("div.wl-prow", h("b", toneName(dials())), h("small", toneWords(dials())))) });
  node({ ...lane("talks", "Talks to you"), at: { all: [29, 29], tone: [44, 47], "tone@center": [87, 50] },
    state: () => { const t = WL.val("tone", "talk"); return WL.isPv("tone", "talk") || WL.isPv("tone", "voice") ? "ghost" : !t ? "empty" : t === "text" ? "later" : WL.has("tone", "voice") ? "set" : "empty"; },
    draw: (q, mode) => {
      const t = WL.val("tone", "talk"), on = t && t !== "text", v = WL.val("tone", "voice");
      return [h("span.wl-ni", { html: '<svg class="wl-ic" viewBox="0 0 24 24"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/></svg>' }), h("span.wl-nt", h("small", "Talks to you"), h("b", !on ? "Text only" : v ? `${voiceOf(v).label} · ${TALK[t].short.toLowerCase()}` : TALK[t].short)),
        on && mode !== "all" ? wave(14, 4) : null];
    },
    open: () => { const t = WL.val("tone", "talk"), on = t && t !== "text", v = WL.val("tone", "voice"), d = talkD();
      return h("div", h("p", !on ? (t ? "Text only. Turn talking on any time in Settings." : "Off until you choose.") : v ? `${voiceOf(v).label}: ${PACE[d.pace][0].toLowerCase()}, ${DETAIL[d.detail].toLowerCase()}.` : TALK[t].sub), h("p.wl-note", "Local voices only in this prototype: nothing is downloaded.")); } });
  node({ ...lane("hears", "Hears you"), at: { all: [29, 45], tone: [44, 74], "tone@center": [87, 82] },
    state: () => { const t = WL.val("tone", "talk"), hr = WL.val("tone", "hear"); return WL.isPv("tone", "hear") ? "ghost" : t !== "talk" ? "later" : hr ? (hr === "system" ? "warm" : "set") : "empty"; },
    draw: (q, mode) => {
      const t = WL.val("tone", "talk"), hr = WL.val("tone", "hear");
      return [h("span.wl-ni", { html: '<svg class="wl-ic" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>' }),
        h("span.wl-nt", h("small", "Hears you"), h("b", t !== "talk" ? "Keyboard" : hr ? HEAR[hr].short : "Microphone ?")), t === "talk" && mode !== "all" ? h("kbd.wt-kbd", "Right Ctrl") : null];
    },
    open: () => { const t = WL.val("tone", "talk"), hr = WL.val("tone", "hear");
      return h("p", t !== "talk" ? "You type; I answer out loud if talking is on." : hr ? `${HEAR[hr].short}: ${HEAR[hr].sub}. Hold Right Ctrl to talk.` : "Hold a key to talk; you choose what hears you."); } });
  const st0 = (ids, warm) => () => (ids.some(i => WL.isPv("tone", i)) ? "ghost" : warm?.() ? "warm" : ids.some(i => WL.has("tone", i)) ? "set" : "faint");
  link({ id: "a-writes", from: "athena", to: "writes", modes: ["all", "tone"], state: st0(["write", "style"]) });
  link({ id: "writes-you", from: "writes", to: "you", modes: ["all", "tone"], state: st0(["write", "style"]) });
  link({ id: "a-talks", from: "athena", to: "talks", modes: ["all", "tone"], state: () => (WL.isPv("tone", "talk") ? "ghost" : talks() ? "set" : "later") });
  link({ id: "talks-you", from: "talks", to: "you", modes: ["all", "tone"], state: () => (WL.isPv("tone", "talk") ? "ghost" : talks() ? "set" : "later") });
  link({ id: "you-hears", from: "you", to: "hears", modes: ["all", "tone"], state: () => (WL.val("tone", "talk") === "talk" ? (WL.val("tone", "hear") === "system" ? "warm" : "set") : "later") });
  link({ id: "hears-a", from: "hears", to: "athena", modes: ["all", "tone"], state: () => (WL.val("tone", "talk") === "talk" ? (WL.val("tone", "hear") === "system" ? "warm" : "set") : "later") });
})();
