"use strict";
// Setup · Twin (optional), after Athena's tone so she guides it in the voice you just chose. A twin is set up per
// channel: chat and email each learn from their own account and examples, so a chat reply never sounds like a
// letter. Limits are set per channel and signed in the trusted frame; it drafts, you send.
// Behind the question, the mirror (chosen over a pipeline and a voiceprint): per channel, an incoming message and
// your twin's draft for it, the voice in words and the messages it learned from. Accounts carry their brand marks.
// Fictional accounts and messages. Simulated: no account is read, nothing is sent.
(() => {
  const { h, IC, icon, LOCK, phase, node, link, view, kind, opt, part } = WL;
  const S = () => WL.st, A = () => WL.st.a.twin, save = () => WL.save();
  const val = id => WL.val("twin", id), isPv = id => WL.isPv("twin", id);

  // ---------- channels, accounts, examples ----------
  const CH = {
    chat: { label: "Chat", icon: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/>', sub: "Slack or WhatsApp · short, quick replies" },
    email: { label: "Email", icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>', sub: "Outlook or Gmail · longer, with greetings" },
  };
  const ACCT = {
    chat: { slack: ["Slack · Northwind", "Work · est. 4,900 messages this year", "slack"], whatsapp: ["WhatsApp", "Personal · family and friends", null] },
    email: { work: ["Outlook · Northwind", "Work · 1,240 sent this year", "outlook"], gmail: ["Gmail", "Personal · 312 sent this year", "gmail"] },
  };
  const ACCT_REC = { chat: "slack", email: "work" };
  const MSG = {
    chat: [
      { v: "c1", to: "#release", when: "Mon", text: "build's green again 🎉 notes after lunch" },
      { v: "c2", to: "Mara", when: "Mon", text: "yep, on it. 10 min" },
      { v: "c3", to: "Jonas", when: "Tue", text: "slides are in the folder. short version: we're on track" },
      { v: "c4", to: "#design", when: "Wed", text: "can we push the review to thu? need the build first" },
      { v: "c5", to: "Ondřej", when: "Thu", text: "numbers attached, ping me if anything looks off 🙂" },
      { v: "c6", to: "Mum", when: "Sat", text: "Will call you tonight. Love, A. ❤️", personal: true },
    ],
    email: [
      { v: "m1", to: "Mara", when: "Mon", text: "Hi Mara,\n\nThe build is green again. I'll send the notes after lunch.\n\nThanks, A." },
      { v: "m2", to: "Jonas", when: "Tue", text: "Hi Jonas,\n\nSlides are in the shared folder. Short version: we're on track.\n\nThanks, A." },
      { v: "m3", to: "Landlord", when: "Thu", text: "Hello Mr Dvořák,\n\nThe kitchen heating is broken again. Could someone come this week?\n\nKind regards,\nAlex", personal: true },
      { v: "m4", to: "Team", when: "Fri", text: "Hi all,\n\nQuick update: the review moves to Thursday. Nothing else changes.\n\nThanks, A." },
      { v: "m5", to: "Mum", when: "Sat", text: "Will call you tonight. Love, A.", personal: true },
      { v: "m6", to: "Ondřej", when: "Mon", text: "Hi Ondřej,\n\nNumbers attached. Ping me if anything looks off.\n\nThanks, A." },
    ],
  };
  const MSG_REC = { chat: ["c1", "c2", "c3", "c5"], email: ["m1", "m2", "m4", "m6"] };
  const INCOMING = {
    chat: { from: "Jonas", when: "10:31", where: "Slack", text: "can you send the slides from tue? and could we move our call to fri at 3?" },
    email: { from: "Jonas Weber", when: "10:31", where: "Work mail", text: "Hi! Could you send me the slides from Tuesday's review? And could we move our call to Friday at 3?" },
  };
  const TRAIT = {
    chat: { len: ["Length", { one: "One line", few: "A few lines" }], case: ["Capitals", { lower: "lowercase starts", sentence: "Sentence case" }], emoji: ["Emoji", { some: "Now and then", none: "None" }], greet: ["Greeting", { none: "None", hey: "“hey” first" }] },
    email: { greet: ["Greeting", { hi: "Hi Jonas,", hello: "Hello Jonas,", none: "None" }], len: ["Length", { short: "Short", long: "A bit longer" }], form: ["Formality", { plain: "Plain, friendly", formal: "Formal" }], sign: ["Sign-off", { thanks: "Thanks, A.", best: "Kind regards, Alex", none: "None" }] },
  };
  const LIMITS = [
    { id: "send", label: "Send on its own", lock: "Locked at the start: every draft waits for you" },
    { id: "new", label: "Write to someone new", lock: "A new recipient always pauses" },
    { id: "meet", label: "Accept or move a meeting", short: "Meetings" },
    { id: "money", label: "Mention money or prices", short: "Money" },
    { id: "personal", label: "Answer personal messages", short: "Personal" },
  ];
  const LIM0 = { meet: "ask", money: "ask", personal: "ask" };

  const chans = () => { const c = val("channels"); return c === "both" ? ["chat", "email"] : c === "chat" || c === "email" ? [c] : []; };
  const acctOf = ch => val(ch + ".acct");
  const picksOf = ch => (Array.isArray(val(ch + ".ex")) ? val(ch + ".ex") : null);
  const pickedMsgs = ch => MSG[ch].filter(m => (picksOf(ch) || MSG_REC[ch]).includes(m.v));
  const EMOJI = /\p{Extended_Pictographic}/u;
  function derive(ch, picks = picksOf(ch) || MSG_REC[ch]) {
    const ms = MSG[ch].filter(m => picks.includes(m.v)), n = ms.length || 1;
    const words = ms.reduce((t, m) => t + m.text.split(/\s+/).length, 0) / n;
    if (ch === "chat") {
      const lower = ms.filter(m => /^[a-z#]/.test(m.text)).length, emo = ms.filter(m => EMOJI.test(m.text)).length, hey = ms.filter(m => /^(hey|hi)\b/i.test(m.text)).length;
      return { len: words < 10 ? "one" : "few", case: lower >= n / 2 ? "lower" : "sentence", emoji: emo ? "some" : "none", greet: hey > n / 2 ? "hey" : "none",
        ev: { len: `About ${Math.round(words)} words each`, case: `${lower} of ${ms.length} start lowercase`, emoji: `${emo} of ${ms.length} have an emoji`, greet: `${hey} of ${ms.length} open with a greeting` } };
    }
    const hi = ms.filter(m => /^Hi\b/.test(m.text)).length, hello = ms.filter(m => /^Hello\b/.test(m.text)).length;
    const thanks = ms.filter(m => /Thanks, A\.$/.test(m.text)).length, regards = ms.filter(m => /regards/i.test(m.text)).length;
    return { greet: hi || hello ? (hi >= hello ? "hi" : "hello") : "none", len: words < 30 ? "short" : "long", form: regards > n / 2 ? "formal" : "plain", sign: thanks >= regards ? (thanks ? "thanks" : "none") : "best",
      ev: { greet: `${Math.max(hi, hello)} of ${ms.length} start with “${hi >= hello ? "Hi" : "Hello"}”`, len: `About ${Math.round(words)} words each`, form: regards ? `${regards} of ${ms.length} close formally` : `None of ${ms.length} close formally`, sign: `${Math.max(thanks, regards)} of ${ms.length} end “${thanks >= regards ? "Thanks, A." : "Kind regards"}”` } };
  }
  const traitsOf = ch => { const d = derive(ch), t = val(ch + ".voice"); return { ...Object.fromEntries(Object.keys(TRAIT[ch]).map(k => [k, d[k]])), ...(t && typeof t === "object" ? t : {}), ...(S().x["tw." + ch] || {}) }; };
  const matchOf = ch => { const d = derive(ch), t = traitsOf(ch), ks = Object.keys(TRAIT[ch]); return [ks.filter(k => d[k] === t[k]).length, ks.length]; };
  const traitWords = ch => { const t = traitsOf(ch); return Object.entries(TRAIT[ch]).map(([k, [, o]]) => o[t[k]]).filter(x => x && x !== "None").map(x => x.replace(/,$/, "")); };
  const limitsOf = () => { const v = val("limits"); return v && typeof v === "object" ? v : Object.fromEntries(["chat", "email"].map(ch => [ch, { ...LIM0, ...(S().x.lim?.[ch] || {}) }])); };
  const asksOf = ch => ["New people", ...LIMITS.filter(l => !l.lock && limitsOf()[ch]?.[l.id] === "ask").map(l => l.short)];

  // The twin's draft for the incoming message, in that channel's voice; a held part waits for you.
  function draft(ch) {
    const t = traitsOf(ch), hold = limitsOf()[ch]?.meet === "ask";
    if (ch === "chat") {
      const cap = s => (t.case === "lower" ? s : s[0].toUpperCase() + s.slice(1));
      const a1 = cap(t.len === "one" ? "here are the slides from tue" : "here are the slides from tue, added the two charts we talked about") + (t.emoji === "some" ? " 🙂" : "");
      const a2 = cap(hold ? "fri 3: let me check and get back to you" : "fri 3 works");
      return { g: t.greet === "hey" ? cap("hey jonas") : "", parts: [a1, a2], held: hold ? 1 : -1, s: "" };
    }
    const formal = t.form === "formal", long = t.len === "long";
    const a1 = formal ? (long ? "Thank you for your message. Please find attached the slides from Tuesday's review, including the two charts we discussed." : "Please find the slides from Tuesday attached.")
      : (long ? "Thanks for the nudge, here are the slides from Tuesday's review. I added the two charts we talked about." : "Here are the slides from Tuesday.");
    const a2 = hold ? (formal ? "Regarding Friday at 3, I will confirm shortly." : "About Friday at 3: let me check and come back to you today.") : (formal ? "Friday at 3 suits me." : "Friday at 3 works for me.");
    return { g: t.greet === "none" ? "" : TRAIT.email.greet[1][t.greet], parts: [a1, a2], held: hold ? 1 : -1, s: t.sign === "none" ? "" : TRAIT.email.sign[1][t.sign] };
  }
  const draftEl = (ch, cls = "") => {
    const d = draft(ch);
    return h("div.tw-draft", { class: ch + " " + cls }, d.g ? h("p", d.g) : null,
      h("p", d.parts.map((p, i) => h("span", { class: i === d.held ? "held" : "", title: i === d.held ? "Held: meetings ask you first" : null }, p + (i < d.parts.length - 1 ? " " : "")))), d.s ? h("p", d.s) : null);
  };

  // ---------- kinds ----------
  kind("tw-examples", (s, a) => {
    const ch = s.ch, cur = Array.isArray(a.cur) ? a.cur : null;
    const sel = a.x.sel ||= [...(cur || MSG_REC[ch])];
    const count = h("span.wl-hint");
    const ok = h("button.btn.primary", { type: "button", data: { enter: "1" } }, "Learn from these");
    const sync = () => { const n = sel.length; count.textContent = `${n} picked · 3 to 5`; ok.disabled = n < 3 || n > 5; S().x["tw.sel." + ch] = sel.slice(); WL.st.x["tw." + ch] = null; WL.draw(); };
    ok.addEventListener("click", () => { a.x.sel = null; a.pick(sel.slice(), ok); });
    const list = h("div.tw-msgs", { class: ch }, MSG[ch].map(m => {
      const b = h("button.wl-opt.tw-msg", { type: "button", class: sel.includes(m.v) ? "on" : "", data: { v: m.v } },
        h("span.tw-chk", { html: icon(IC.check) }), h("span.wl-ot", h("small", `To ${m.to} · ${m.when}${m.personal ? " · personal" : ""}`), h("b", ch === "email" ? m.text.split("\n\n")[1] || m.text : m.text)));
      b.addEventListener("click", () => { const i = sel.indexOf(m.v); if (i >= 0) sel.splice(i, 1); else if (sel.length < 5) sel.push(m.v); b.classList.toggle("on", sel.includes(m.v)); sync(); });
      return b;
    }));
    queueMicrotask(sync);
    return h("div.tw-ex", list, h("div.wl-row", ok, count));
  });
  kind("tw-voice", (s, a) => {
    const ch = s.ch, d = derive(ch);
    const t = (WL.st.x["tw." + ch] ||= { ...traitsOf(ch) });
    const rows = Object.entries(TRAIT[ch]).map(([k, [label, o]]) => h("div.tw-trait",
      h("span", h("b", label), h("small", d.ev[k])),
      h("span.tw-seg", Object.entries(o).map(([v, l]) => h("button", { type: "button", class: t[k] === v ? "on" : "", on: { click: () => { t[k] = v; save(); WL.draw(); a.rerender(); } } }, l)))));
    return h("div.tw-voice", rows, h("div.wl-row", h("button.btn.primary", { type: "button", data: { enter: "1" }, on: { click: e => a.pick({ ...t }, e.currentTarget) } }, "That's how I write"),
      h("span.wl-hint", `${matchOf(ch)[0]} of ${matchOf(ch)[1]} match your examples`)));
  });
  kind("tw-limits", (s, a) => {
    const cs = chans(), L = (S().x.lim ||= {});
    cs.forEach(ch => (L[ch] ||= { ...LIM0 }));
    const cell = (l, ch) => l.lock ? h("span.tw-lock", { title: l.lock, html: LOCK }) : h("button.tw-tog", { type: "button", class: L[ch][l.id] === "ask" ? "ask" : "", on: { click: e => { L[ch][l.id] = L[ch][l.id] === "ask" ? "draft" : "ask"; save(); WL.draw(); e.currentTarget.classList.toggle("ask"); e.currentTarget.textContent = L[ch][l.id] === "ask" ? "Asks you" : "Drafts"; } } }, L[ch][l.id] === "ask" ? "Asks you" : "Drafts");
    return h("div.tw-limits",
      h("div.tw-lim", { style: { "--n": cs.length } }, h("span"), cs.map(ch => h("b", CH[ch].label)),
        LIMITS.map(l => [h("span", { title: l.lock || "" }, l.label), cs.map(ch => h("span.tw-c", cell(l, ch)))])),
      h("div.wl-row", h("button.btn.primary", { type: "button", data: { enter: "1" }, on: { click: e => a.pick(JSON.parse(JSON.stringify(Object.fromEntries(cs.map(ch => [ch, L[ch]])))), e.currentTarget) } }, "Set these limits"), h("span.wl-hint", "Click a cell to switch")));
  });

  function twinSign() {
    const cs = chans();
    return {
      id: "wl-twin", title: "Sign your twin's limits", meta: `${cs.map(c => CH[c].label).join(" and ") || "No channel"} · drafts only`,
      fields: [["Channels", cs.map(c => CH[c].label).join(", ") || "None"], ...cs.map(ch => [CH[ch].label, `${(ACCT[ch][acctOf(ch) || ACCT_REC[ch]] || [""])[0]} · read-only · ${traitWords(ch).slice(0, 3).join(", ")}`]),
        ["Asks you", cs.map(ch => `${CH[ch].label}: ${asksOf(ch).join(", ").toLowerCase()}`).join(" · ")], ["Sends", "Never on its own · locked"]],
      checks: [{ t: "Drafts wait for you. Signing sends nothing." }, ...cs.map(ch => ({ t: `Read-only access to ${(ACCT[ch][acctOf(ch) || ACCT_REC[ch]] || [""])[0]}` })),
        { t: "Automatic sending stays locked until 20 drafts in a channel are approved unchanged" }, { t: "Remove the twin, or one channel, any time; its examples are deleted with it" }],
      action: "Hold to set limits", note: "Only you can sign this. Simulated: no account is read.", after: "Limits set (simulated). The twin drafts only; nothing was sent.",
    };
  }

  // ---------- steps: channels, then per channel account → examples → voice, then limits and signature ----------
  const per = ch => [
    { id: ch + ".acct", ch, short: `${CH[ch].label} account`, kind: "choice", slot: ch + ".acct", when: a => chans0(a).includes(ch),
      q: `Which ${ch} account should it learn from?`, why: `It reads only what you sent there, to learn how you write in ${ch}.`,
      opts: () => Object.entries(ACCT[ch]).map(([v, [label, sub, br]]) => ({ v, label, sub, short: label, brand: br || undefined, icon: br ? undefined : CH[ch].icon })), rec: ACCT_REC[ch],
      because: ch === "chat" ? "Most chat you'd hand over is work chat; family chats stay yours." : "Most replies you'd hand over are work mail (est. 31 a day).",
      said: () => WL.phrase({ brief: "Pick three to five messages that sound like you.", plain: "Now pick three to five messages that sound like you. I preselected four." }) },
    { id: ch + ".ex", ch, short: `${CH[ch].label} examples`, kind: "tw-examples", slot: ch + ".ex", when: a => chans0(a).includes(ch),
      q: `Pick 3 to 5 ${ch === "chat" ? "chat messages" : "emails"} that sound like you`, why: "Its voice comes from these. Personal ones would mix two voices.",
      rec: () => MSG_REC[ch].slice(), decide: a => a.R.answer(a.s, MSG_REC[ch].slice(), "athena"), assume: () => MSG_REC[ch].slice(),
      val: v => `${v.length} ${ch === "chat" ? "messages" : "emails"}`, said: () => "Here's what I read from them. Change anything that's off.",
      more: a => [h("p.lead", "Each message teaches a trait."), h("div.rows", MSG[ch].map(m => h("div.row", h("span", h("b", `To ${m.to} · ${m.when}`), h("small", m.personal ? "Personal · left out by default" : "Work")))))] },
    { id: ch + ".voice", ch, short: `${CH[ch].label} voice`, kind: "tw-voice", slot: ch + ".voice", when: a => chans0(a).includes(ch),
      q: `Is this how you write in ${ch}?`, why: "Each trait comes from your examples. Click another value to change it.",
      rec: () => ({ ...traitsOf(ch) }), decide: a => a.R.answer(a.s, { ...traitsOf(ch) }, "athena"), assume: () => ({ ...traitsOf(ch) }),
      val: () => traitWords(ch).slice(0, 2).join(" · "), said: () => (ch === "chat" && chans().includes("email") ? WL.phrase({ brief: "Chat done. Now email.", warm: "That's your chat voice. Email next: it's usually quite different.", plain: "That's chat. Now email, which usually reads differently." }) : WL.phrase({ brief: "Now the limits.", plain: "Now the limits: what it should never do alone." })) },
  ];
  const chans0 = a => (a.channels === "both" ? ["chat", "email"] : a.channels === "chat" || a.channels === "email" ? [a.channels] : []);

  phase({
    id: "twin", label: "Twin", need: "Optional", icon: IC.twin, mode: "twin", signId: "wl-twin",
    head: () => ({ kicker: ["Setup", "First run", "Twin · optional"], title: "A <em>twin</em>, per channel" }),
    sub: () => (S().done.twin ? chans().map(c => CH[c].label).join(" + ") : S().x.twinSkipped ? "Not now" : "Optional"),
    summary: () => `Drafts in ${chans().map(c => CH[c].label.toLowerCase()).join(" and ")}`,
    summary2: () => `Never sends alone · limits signed ${S().signed.twin || ""}`.trim(),
    signItem: () => twinSign(),
    reset: x => { for (const k of Object.keys(x)) if (/^tw[.]|^twin[.]/.test(k)) delete x[k]; x.lim = null; x.twinSkipped = false; },
    hi: R => (R.cur?.id === "channels" ? WL.phrase({ brief: "Your twin, per channel. It drafts; you send.", warm: "Let's set up your twin. Chat and email each get their own voice, and nothing goes out without you.", plain: "A twin drafts in your voice, set up per channel. It never sends on its own." }) : `Picking up where you left off: ${R.cur.short.toLowerCase()}.`),
    skip: { label: "Not now", run: R => { if (!S().done.twin) S().x.twinSkipped = true; save(); R.c.stepper(); R.c.go("ready"); } },
    more: () => [h("p.lead", "A twin is optional."), h("p", "Without one, Athena never writes in your voice. With one, every draft waits for you, per channel.")],
    steps: [
      { id: "channels", short: "Channels", kind: "choice", slot: "tw.channels", q: "Where should your twin draft for you?",
        why: "You write differently in each. I learn each channel separately, so a chat reply never sounds like a letter.",
        opts: () => [{ v: "email", label: "Email", sub: CH.email.sub, icon: CH.email.icon }, { v: "chat", label: "Chat", sub: CH.chat.sub, icon: CH.chat.icon }, { v: "both", label: "Both, one after the other", sub: "Each learns its own voice · about 3 minutes (est.)", icon: IC.twin }],
        rec: "both", because: "Your chat and email voices differ; setting both shows the twin where each belongs.",
        resets: ["limits", "store"], val: v => ({ both: "Chat and email", chat: "Chat", email: "Email" })[v],
        said: v => (v === "both" ? WL.phrase({ brief: "Both. Chat first.", plain: "Both, then. Chat first, then email." }) : `${v === "chat" ? "Chat" : "Email"} only, then.`) },
      ...per("chat"), ...per("email"),
      { id: "limits", short: "Limits", kind: "tw-limits", slot: "limits", q: "What should it never do alone?",
        why: "Per channel. A limit holds that part of a draft for you; locked ones can't be switched off.",
        rec: () => limitsOf(), decide: a => a.R.answer(a.s, limitsOf(), "athena"), assume: () => limitsOf(),
        val: () => "Limits set", said: () => WL.phrase({ brief: "Last step: sign the limits. Signing sends nothing.", plain: "Last step: set these limits in the trusted frame. Signing sends nothing." }) },
      { id: "store", short: "Signed", kind: "sign", slot: "sign", noDecide: "Only you can sign this.", show: 3, button: "Review and sign",
        q: "Sign your twin's limits", why: "It may write as you, so its limits wait for your signature.", item: () => twinSign(), val: v => `Signed ${v}` },
    ],
    finish(R) {
      S().done.twin = true; save(); R.c.stepper();
      R.c.say(WL.phrase({ brief: "Your twin is set. It drafts; you send.", warm: "Your twin is ready. It drafts in your voice, and you always send.", plain: "Your twin is set: it drafts in each channel's voice, and you send." }));
      R.c.later(() => R.c.go("ready"), 1500);
    },
    prompts: R => [
      { label: "What can a twin never do?", match: /never|can't|cannot|limit/i, run: (c, q) => c.say("Send on its own at the start, write to someone new without you, or move money. Topics you hold, like meetings, wait for you.", { you: q }) },
      { label: "Not now", match: /not now|skip|no twin/i, run: () => R.P.skip.run(R) },
    ],
  });

  // ---------- the twin in the full blueprint ----------
  const acctBrand = ch => { const a = acctOf(ch); return a ? ACCT[ch][a][2] || CH[ch].icon : CH[ch].icon; };
  node({ id: "twin", cls: "big", ph: "twin", at: { all: [50, 82] }, title: "Your twin",
    state: () => (S().done.twin ? "live" : "later"),
    draw: () => (S().done.twin ? part(IC.twin, "Twin · you send", `Drafts in ${chans().map(c => CH[c].label.toLowerCase()).join(" and ")}`) : part(IC.twin, "Twin · optional", "Not set")),
    open: () => h("div", h("p", S().done.twin ? `Drafts in ${chans().map(c => CH[c].label.toLowerCase()).join(" and ")}; every draft waits for you. Limits signed at ${S().signed.twin} (simulated).` : "Not set. A twin drafts in your voice, set up per channel; it never sends alone."), S().done.twin ? h("p.wl-note", chans().map(ch => `${CH[ch].label} asks you about: ${asksOf(ch).join(", ").toLowerCase()}`).join(" · ")) : null) });
  for (const ch of ["chat", "email"]) node({ id: "tw-" + ch, cls: "sm", ph: "twin", at: { all: [76, ch === "chat" ? 75 : 89] }, title: CH[ch].label,
    state: () => (S().done.twin && chans().includes(ch) ? "set" : "later"),
    draw: () => { const on = S().done.twin && chans().includes(ch); return part(on ? acctBrand(ch) : CH[ch].icon, CH[ch].label, on ? (ACCT[ch][acctOf(ch)] || [""])[0] : "Not set"); },
    open: () => h("p", S().done.twin && chans().includes(ch) ? `Learns from ${(ACCT[ch][acctOf(ch)] || [""])[0]}, read-only. Voice: ${traitWords(ch).join(", ").toLowerCase()}.` : "Not set.") });
  link({ id: "a-twin", from: "privacy", to: "twin", modes: ["all"], state: () => (S().done.twin ? "set" : "later") });
  for (const ch of ["chat", "email"]) link({ id: "twin-" + ch, from: "twin", to: "tw-" + ch, modes: ["all"], state: () => (S().done.twin && chans().includes(ch) ? "set" : "later") });

  // ---------- the preview behind the question: the mirror ----------
  // Each channel's column: the incoming message, your twin's draft in that channel's voice, the voice in words, and
  // the messages it learned from. Before a channel is chosen both columns show; after, only the chosen ones.
  const pvCls = (...ids) => (ids.some(isPv) ? "pv" : "");
  const cols = () => (chans().length ? chans() : ["chat", "email"]);
  const head = ch => {
    const a = acctOf(ch);
    return h("div.tw-mh", { "data-slot": ch + ".acct", class: pvCls(ch + ".acct") }, WL.glyph(acctBrand(ch)), h("b", CH[ch].label), h("small", a ? ACCT[ch][a][0] : chans().includes(ch) ? "Account ?" : "Learns from your account"));
  };
  function mirror() {
    const col = ch => {
      const on = chans().includes(ch), ex = picksOf(ch), v = val(ch + ".voice"), [m, n] = matchOf(ch), inc = INCOMING[ch], live = on && (v || ex);
      return h("div.tw-mcol", { class: ch, data: { ch } },
        head(ch),
        h("div.tw-in", h("small", `${inc.from} · ${inc.when} · ${inc.where}`), h("p", inc.text)),
        h("div.tw-out", { "data-slot": ch + ".voice", class: (v ? "set " : "") + pvCls(ch + ".voice") }, h("small", v ? "Your twin's draft" : ex ? "Draft, from your examples" : "Your twin's draft · not yet"), live ? draftEl(ch) : h("p.tw-empty", on ? "Pick examples and the draft appears here." : "Choose this channel and its draft appears here.")),
        h("div.tw-mvoice", (live ? traitWords(ch) : []).map(t => h("i", t)), live ? null : h("span.tw-empty", `Your ${ch} voice appears here`)),
        h("div.tw-learn", { "data-slot": ch + ".ex", class: pvCls(ch + ".ex") }, h("small", ex ? `Learned from ${ex.length} of your ${ch === "chat" ? "messages" : "emails"}` : "Learns from 3 to 5 of yours"),
          h("div", pickedMsgs(ch).map(x => h("q", (ch === "email" ? (x.text.split("\n\n")[1] || x.text) : x.text))))),
        h("div.tw-mf", h("span.tw-match", Array.from({ length: n }, (_, i) => h("i", { class: i < m && live ? "on" : "" })), h("span", { title: "Traits that match your examples" }, live ? `Matches ${m} of ${n} traits` : "No examples yet")),
          h("span.tw-send", h("span", { html: LOCK }), "Send · waits for you")));
    };
    return h("div.tw-mirror", { data: { n: String(cols().length) } }, cols().map(col));
  }
  // What is set so far, as chips the answers land on: channels, limits, the signature.
  function status() {
    const c = val("channels"), L = val("limits"), asks = L ? [...new Set(chans().flatMap(ch => asksOf(ch)))].length : 0;
    const chip = (slot, ic, txt, on) => h("span.tw-chip", { "data-slot": slot, class: (on ? "set " : "") + pvCls(slot === "tw.channels" ? "channels" : slot) }, h("span", { html: ic }), txt);
    return h("div.tw-status",
      chip("tw.channels", icon(IC.twin), c ? ({ both: "Chat and email", chat: "Chat", email: "Email" })[c] : "Channels ?", !!c),
      chip("limits", LOCK, L ? `${asks} things ask you` : "Limits ?", !!L),
      chip("sign", icon(IC.check), S().signed.twin ? `Signed ${S().signed.twin}` : "Signature", !!S().signed.twin));
  }
  view({ id: "twin", box: { twin: [0, 0, 100, 100] },
    render(el) {
      el.replaceChildren(h("div.tw-head", h("small", "Your twin · preview"), h("span", "Its draft beside the message it answers"), h("span.sp"), status()), mirror());
    } });
})();
