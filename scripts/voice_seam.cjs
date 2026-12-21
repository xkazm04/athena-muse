// The window's half of the voice seam (voice_seam.py runs it): a page in headless Chrome that opens
// Athena's voice sessions the way her window will. Config is one JSON object on stdin; it prints one JSON
// object per thing measured. The microphone is a WAV file, so nobody has to speak.
//
//   hear:  the microphone's track; the session's own sound is never played or measured.
//   speak: a silent track made in the page (no microphone, no permission), her lines, and what was heard.
const http = require("node:http");
const { readFileSync } = require("node:fs");

const config = JSON.parse(readFileSync(0, "utf8"));
const { chromium } = require(config.playwright);

// Runs in the page.
async function session({ api, token, side, lines, waitMs, spokenMs }) {
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const post = async (path, body) => {
    const r = await fetch(api + path, { method: "POST", headers: auth, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const t0 = performance.now();
  const at = () => Math.round(performance.now() - t0);
  const notes = [];
  let wake = () => {};
  const events = new EventSource(`${api}/events?token=${token}`);
  events.onmessage = (e) => {
    const event = JSON.parse(e.data);
    if (event.type === "voice_session") notes.push({ at: at(), ...event.session });
    wake();
  };
  const until = async (test, ms) => {
    const end = performance.now() + ms;
    while (!test() && performance.now() < end) await new Promise((r) => { wake = r; setTimeout(r, 100); });
    return test();
  };
  await new Promise((r) => { events.onopen = r; });

  const pc = new RTCPeerConnection();
  const sound = new AudioContext();
  const silence = () => {
    // Something has to feed the track: with no source it sends no sound at all, and the voice never starts.
    const [source, gain, out] = [sound.createConstantSource(), sound.createGain(), sound.createMediaStreamDestination()];
    gain.gain.value = 0;
    source.connect(gain).connect(out);
    source.start();
    return out.stream;
  };
  const stream = side === "hear" ? await navigator.mediaDevices.getUserMedia({ audio: true }) : silence();
  pc.addTrack(stream.getAudioTracks()[0], stream);
  pc.createDataChannel("oai-events");
  const loud = [];
  if (side === "hear") {
    const meter = sound.createAnalyser();
    sound.createMediaStreamSource(stream).connect(meter);
    const buf = new Float32Array(meter.fftSize);
    setInterval(() => {
      meter.getFloatTimeDomainData(buf);
      if (Math.max(...buf.map(Math.abs)) > 0.02) loud.push(at());
    }, 20);
  }
  if (side === "speak") {
    pc.ontrack = (e) => {
      const played = new Audio();
      played.srcObject = e.streams[0];
      played.play();
      const meter = sound.createAnalyser();
      sound.createMediaStreamSource(e.streams[0]).connect(meter);
      const buf = new Float32Array(meter.fftSize);
      setInterval(() => {
        meter.getFloatTimeDomainData(buf);
        if (Math.max(...buf.map(Math.abs)) > 0.02) loud.push(at());
      }, 50);
    };
  }
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise((r) => {
    if (pc.iceGatheringState === "complete") r();
    pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && r();
    setTimeout(r, 2500);
  });
  const asked = at();
  const opened = await post("/voice/session", { side, sdp: pc.localDescription.sdp });
  const out = { side, opened: opened.status, open_ms: at() - asked };
  if (opened.status !== 200) return { ...out, reason: opened.body.reason };
  await pc.setRemoteDescription({ type: "answer", sdp: opened.body.sdp });
  await new Promise((r) => {
    if (pc.connectionState === "connected") r();
    pc.onconnectionstatechange = () => pc.connectionState === "connected" && r();
    setTimeout(r, 8000);
  });
  out.connected_ms = at() - asked;
  const id = opened.body.session_id;
  const mine = (what) => notes.filter((n) => n.session_id === id && n.what === what);
  const ended = () => mine("ended").length > 0;

  if (side === "hear") {
    // The person lets go of the key as the last word ends: `spokenMs` after the first sound of the recording.
    await until(() => loud.length > 0 || ended(), waitMs);
    await new Promise((r) => setTimeout(r, Math.max(0, loud[0] + spokenMs - at())));
    out.told_early = mine("heard").length + mine("ended").length;
    const released = at();
    out.finish = (await post(`/voice/session/${id}/finish`, {})).status;
    await until(ended, waitMs);
    out.heard_after_release_ms = (mine("heard")[0]?.at ?? NaN) - released;
    out.heard = mine("heard").map((n) => n.text);
  } else {
    const asked = [];
    for (const text of lines) {
      const sent = at();
      const r = await post(`/voice/session/${id}/say`, { text });
      asked.push({ text, sent, status: r.status, say_id: r.body.say_id, reason: r.body.reason });
    }
    await until(() => ended() || mine("said").length >= lines.length, waitMs);
    await new Promise((r) => setTimeout(r, 1500));
    out.lines = asked.map((line, i) => {
      const said = mine("said").find((n) => n.say_id === line.say_id);
      const from = i === 0 ? line.sent : (mine("said")[i - 1]?.at ?? line.sent);
      const to = said ? said.at : Infinity;
      const heard = loud.filter((t) => t >= from && t < to);
      return {
        text: line.text.slice(0, 90),
        chars: line.text.length,
        status: line.status,
        reason: line.reason,
        exact: said?.exact,
        first_sound_ms: heard.length ? heard[0] - from : null,
        sound_ms: heard.length * 50,
        said_after_last_sound_ms: said && heard.length ? said.at - heard[heard.length - 1] : null,
      };
    });
    out.order = JSON.stringify(mine("said").map((n) => n.say_id)) === JSON.stringify(asked.map((a) => a.say_id));
    out.sound_after_last_said_ms = loud.filter((t) => t > (mine("said").at(-1)?.at ?? 0)).length * 50;
    const gone = await fetch(`${api}/voice/session/${id}`, { method: "DELETE", headers: auth });
    out.deleted = [gone.status, await gone.json()];
    await until(ended, 3000);
  }
  out.ended = mine("ended").map((n) => n.reason ?? "");
  out.after_ended = notes.filter((n) => n.session_id === id).at(-1)?.what === "ended";
  pc.close();
  events.close();
  stream.getTracks().forEach((t) => t.stop());
  return out;
}

(async () => {
  const page_server = http.createServer((_, res) => res.end("<title>voice seam</title>"));
  await new Promise((r) => page_server.listen(config.page_port, "127.0.0.1", r));
  const browser = await chromium.launch({
    executablePath: config.chrome,
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      ...(config.ask ? [`--use-file-for-fake-audio-capture=${config.ask}%noloop`] : []),
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const timer = setTimeout(() => { console.log(JSON.stringify({ failed: "out of time" })); process.exit(1); }, config.limit_ms);
  try {
    await Promise.all(config.sessions.map(async (s) => {
      const page = await (await browser.newContext()).newPage();
      await page.goto(`http://127.0.0.1:${config.page_port}/`);
      const args = { api: config.api, token: config.token, waitMs: config.limit_ms - 12000, ...s };
      console.log(JSON.stringify(await page.evaluate(session, args)));
    }));
  } catch (e) {
    console.log(JSON.stringify({ failed: String(e).slice(0, 300) }));
  }
  clearTimeout(timer);
  await browser.close();
  page_server.close();
  process.exit(0);
})();
