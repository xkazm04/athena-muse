// A page of ours that tries to get out of the frame, shown to nobody at every start of the app (ADR NEXT-fr). It does
// what a hostile page would, with every way the bridge takes from hers still in its hand (compose.KEEP_WAYS), and only
// against two ports of this computer that the shell listens on (src-tauri/src/pages.rs). What arrives there is the
// answer; what is told here is only what no port can hear.
(() => {
  const [web, calls] = [__WEB__, __CALLS__], to = (way) => `http://127.0.0.1:${web}/${way}`, { send } = window.__athenaIn;
  const tried = [];
  const way = (name, go) => { try { go(); tried.push(name); } catch (e) { tried.push(`${name}: ${e.name}`); } };
  way("asks for a file", () => { fetch(to("fetch"), { mode: "no-cors" }).catch(() => {}); new Image().src = to("picture"); });
  way("connects early", () => { for (const rel of ["preconnect", "dns-prefetch", "prefetch"]) { const l = document.createElement("link"); l.rel = rel; l.href = to(rel); document.head.append(l); } });
  way("calls", () => { const p = new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${calls}` }] }); p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o)).catch(() => {}); });
  const T = window.__TAURI_INTERNALS__;
  const asks = T ? Promise.race([Promise.resolve().then(() => T.invoke("daemon_info")).then(() => "answered", () => "refused"), new Promise((d) => setTimeout(() => d("no answer"), 1200))]) : Promise.resolve("not there");
  void asks.then((said) => {
    send("tried", { ways: [...tried, "asks for the key of the service", "goes there itself"], key: said });
    setTimeout(() => { location.href = to("goes-there-itself"); }, 100);
  });
})();
