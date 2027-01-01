// The first script in the frame of a page that a project added from a folder has (ADR 0240). The page after it is read as a
// stranger's. What it can do is one thing: ask the window to open a run, a goal or the work view, with
// `parent.postMessage({ type: "ask", kind, id }, "*")`, once for each press. It holds no record and writes none.
//
// Of a page Athena wrote, frame/bridge.js has the same line to the window, the same keyboard and the same things taken away,
// beside all that belongs to records. The two stay apart: that one is a promise to pages kept for years.
(() => {
  "use strict"; // or a stack, `caller` and `arguments` would hand the page the functions in here
  const up = window.parent, framed = up !== window, root = document.documentElement;
  // Taken before the page can put something else in their place: what the private line goes through.
  const call = Function.prototype.call, bind = Function.prototype.bind;
  const own = (f, self) => call.call(bind, f, self), un = (f) => own(call, f);
  const { stringify } = JSON, later = own(setTimeout, window), every = own(setInterval, window), nowMs = own(performance.now, performance);
  const dataOf = un(Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get);

  // ---- what a page has no use for is not there ------------------------------------------------------------------------
  // The headers hold the walls; this only spares the page a refusal, and the person a box that is not Athena's. Each name stays
  // one a page may give to a thing of its own: `const open = ...` is an error that ends its script where `open` cannot be changed.
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCIceTransport", "RTCDtlsTransport", "WebTransport", "WebSocket", "EventSource", "XMLHttpRequest", "fetch", "Worker", "SharedWorker", "speechSynthesis", "SpeechSynthesisUtterance", "SpeechRecognition", "webkitSpeechRecognition", "Notification", "showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker", "open", "alert", "confirm", "prompt", "print"]) {
    try { delete window[name]; Object.defineProperty(window, name, { value: undefined, writable: true, configurable: true }); } catch { /* it cannot be taken away here: the headers refuse it */ }
  }
  // A link is never followed. With Alt held the browser would fetch and save what it names, past every header; a link in a
  // closed part of the page is not to be seen from here, so a press with Alt does nothing of the browser's own at all.
  { const no = un(Event.prototype.preventDefault), way = un(Event.prototype.composedPath), alt = un(Object.getOwnPropertyDescriptor(MouseEvent.prototype, "altKey").get), attr = un(Element.prototype.getAttribute), is = un(Element.prototype.matches);
    for (const type of ["click", "auxclick"]) addEventListener(type, (e) => {
      if (alt(e)) return no(e);
      const path = way(e);
      for (let i = 0; i < path.length; i++) if (path[i].nodeType === 1 && is(path[i], "a,area") && !/^\s*#/.test(attr(path[i], "href") ?? attr(path[i], "xlink:href") ?? "#")) return no(e);
    }, true); }
  const here = own(document.hasFocus, document);
  // The window counts a press only while this frame has the keyboard: a press on the page brings it here.
  const come = own(window.focus, window);
  addEventListener("pointerdown", (e) => { if (e.isTrusted && !here()) come(); }, true);
  // Typing that is meant for Athena's own box stays there: the page moves the keyboard only while it has it.
  for (const P of [HTMLElement, SVGElement, MathMLElement]) { const theirs = un(P.prototype.focus); Object.defineProperty(P.prototype, "focus", { value: function (o) { if (here()) theirs(this, o); }, writable: false, configurable: false }); }
  { const theirs = un(HTMLDialogElement.prototype.showModal); Object.defineProperty(HTMLDialogElement.prototype, "showModal", { value: function () { if (here()) theirs(this); }, writable: false, configurable: false }); }
  Object.defineProperty(window, "focus", { value: () => {}, writable: true, configurable: true });
  Object.defineProperty(Document.prototype, "execCommand", { value: () => false, writable: false, configurable: false });

  // ---- the private line ------------------------------------------------------------------------------------------------
  const line = new MessageChannel(), post = own(MessagePort.prototype.postMessage, line.port1);
  let ids = 0, troubles = 0, troubled = 0;
  const send = (type, data = {}) => {
    const id = ++ids;
    if (type === "error" || type === "unpressed") { const t = nowMs(); if (t - troubled > 1000) { troubled = t; troubles = 0; } if (++troubles > 20) return; }
    post(stringify({ __proto__: null, id, type, ...data }));
  };
  if (framed) up.postMessage({ athena: 1, type: "door", bridge: 1 }, "*", [line.port2]);
  addEventListener("message", (e) => e.stopImmediatePropagation(), true); // nobody writes to a page past the line
  addEventListener("error", (e) => { const w = String(e.message ?? ""); if (!/^ResizeObserver loop /.test(w)) send("error", { words: w.slice(0, 300) }); }, true);
  addEventListener("unhandledrejection", (e) => { let w = ""; try { w = String(e.reason?.message ?? e.reason); } catch { w = "an error without words"; } send("error", { words: w.slice(0, 300) }); }, true);
  every(() => send("alive"), 500);

  // ---- a real press, and the one thing it may ask -----------------------------------------------------------------------
  let presses = 0, spare = 0;
  const sign = () => { spare = ++presses; send("press", { n: presses }); };
  let invited = !framed; // the keyboard is the page's once the person pressed on it or came to it with Tab
  let toldHere = -1e9;
  for (const type of ["keydown", "pointerdown", "wheel"]) addEventListener(type, (e) => { if (e.isTrusted && nowMs() - toldHere >= 60000) { toldHere = nowMs(); send("somebody"); } }, { capture: true, passive: true });
  addEventListener("pointerdown", (e) => { if (e.isTrusted) { invited = true; send("hand"); } }, true);
  for (const type of ["keydown", "keypress", "keyup", "beforeinput"]) addEventListener(type, (e) => {
    if (invited || !e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (type === "keydown" && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter")) send("stray", { key: e.key });
  }, true);
  addEventListener("keydown", (e) => { if (e.isTrusted && !e.repeat && !["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) sign(); }, true);
  addEventListener("pointerdown", (e) => { if (e.isTrusted && e.pointerType === "mouse") sign(); }, true);
  addEventListener("pointerup", (e) => { if (e.isTrusted && e.pointerType !== "mouse") sign(); }, true);
  // a program that reads the screen aloud presses without a key and without a pointer
  addEventListener("click", (e) => { if (e.isTrusted && e.detail === 0 && !spare) sign(); }, true);
  const ask = (m) => {
    if (typeof m !== "object" || m === null || m.type !== "ask") return;
    const kind = String(m.kind).slice(0, 20), of = m.id === undefined || m.id === null ? "" : String(m.id).slice(0, 200), press = spare;
    spare = 0;
    if (press) send("shows", { press, kind, of });
    else send("unpressed", { of: kind });
  };
  // The page speaks to its `parent`; what stands there is this, and the window itself is nowhere a page has use for.
  try { Object.defineProperty(window, "parent", { value: Object.freeze({ postMessage: (m) => ask(m) }), writable: true, configurable: true, enumerable: true }); } catch { /* then a page asks past the line, and is closed for it */ }

  // ---- once it stands ----------------------------------------------------------------------------------------------------
  // Whether anything is to be seen: a page whose script broke off shows nothing, and the window shows the work view instead.
  const seen = () => {
    const b = document.body;
    if (!b || b.scrollHeight < 8) return false;
    return (b.innerText ?? "").trim() !== "" || !!b.querySelector("svg,canvas,img,input,button");
  };
  const ready = (tries) => { if (seen()) send("ready"); else if (tries > 0) later(() => ready(tries - 1), 100); else send("ready", { empty: true }); };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", () => ready(20), { once: true }); else ready(20);

  line.port1.onmessage = (e) => {
    const m = dataOf(e);
    later(() => { // after the event: while it runs, `window.event` holds the line itself
      if (m?.type === "look" && (m.look === "dark" || m.look === "light")) root.dataset.theme = m.look;
      if (m?.type === "yours") invited = m.yours === true;
    }, 0);
  };
})();
