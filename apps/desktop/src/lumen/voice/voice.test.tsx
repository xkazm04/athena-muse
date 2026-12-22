import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { EngineStatus, SettingsView, SpaceSummary, VoiceNote, VoiceSide, VoiceStatus } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { FIXTURE } from "../../main/report/reportStates";
import { setLocale } from "../locale/t";
import { PREF_KEYS, useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn, runTurn } from "../shell/turn";
import { resetVoice, say } from "../shell/words";
import { resetConversation, setConversation } from "./conversation";
import { beginHold, canHear, cancelHold, finishHold, resetHold, setMicForTest, useHear } from "./hold";
import { ARM_MS, resetHoldKey } from "./holdkey";
import { keyLabel } from "./keys";
import { claim, playBlob, stopSound } from "./player";
import { setDepsForTest } from "./realtime";
import { linesOf, portion, resetReading, sentences, speakable, useReading } from "./readout";
import { MicError, type OpenMic, type Take } from "./recorder";
import { resetVoiceStatus, useVoiceStatus, voiceEvent } from "./status";
import { HEAR_HZ, recordingOf, resampled, wavOf } from "./wav";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

// ---------- the pure parts ----------

const bytesOf = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.readAsArrayBuffer(blob);
  });

async function header(blob: Blob) {
  const v = new DataView(await bytesOf(blob));
  const text = (at: number, n: number) => String.fromCharCode(...Array.from({ length: n }, (_, i) => v.getUint8(at + i)));
  return { riff: text(0, 4), wave: text(8, 4), format: v.getUint16(20, true), channels: v.getUint16(22, true), hz: v.getUint32(24, true), bits: v.getUint16(34, true), bytes: v.getUint32(40, true), first: v.getInt16(44, true) };
}

describe("a recording as hearing on this computer takes it", () => {
  it("is 16 kHz mono 16-bit PCM in a WAV, brought down from the microphone's own rate", async () => {
    const second48k = new Float32Array(48000).fill(0.5);
    const at16 = resampled(second48k, 48000);
    expect(at16.length).toBe(HEAR_HZ);
    expect(at16[100]).toBeCloseTo(0.5);
    const h = await header(wavOf(at16));
    expect(h).toEqual({ riff: "RIFF", wave: "WAVE", format: 1, channels: 1, hz: 16000, bits: 16, bytes: 32000, first: 16383 });
  });

  it("clips what is too loud, and cuts at the longest a recording may be (60 s)", async () => {
    const loud = await header(wavOf(new Float32Array([3, -3])));
    expect(loud.first).toBe(0x7fff);
    const long = recordingOf([new Float32Array(16000 * 61)], 16000);
    expect((await header(long)).bytes).toBe(16000 * 60 * 2);
    // 44.1 kHz is not a whole multiple: the length still follows the rate
    expect(resampled(new Float32Array(44100), 44100).length).toBe(16000);
  });
});

describe("what of her words may be heard", () => {
  it("holds back a quote, a draft, code, an address and anything shaped like a key, and says so", () => {
    const reply = [
      "I drafted the reply to Mara. It waits for your signature.",
      "> Hi Mara, the mix is on its way and the invoice follows on Friday.",
      'She wrote: "Could you send the stems and the final invoice by Friday, before the label call?"',
      "Your key sk-ant-test-0000000000000000 is stored. See https://example.com/x or mail mara@example.com.",
      "```\nrm -rf build\n```",
      "The token 9f8e7d6c5b4a39281706f5e4d3c2b1a0 is in the record. `npm run build` works.",
    ].join("\n");
    const { text, heldBack } = speakable(reply);
    expect(heldBack).toBe(true);
    expect(text).toContain("I drafted the reply to Mara. It waits for your signature.");
    for (const never of ["Hi Mara", "stems", "sk-ant", "example.com", "mara@", "rm -rf", "9f8e7d6c", "npm run"]) expect(text).not.toContain(never);
    expect(speakable("Two cards wait for your signature.")).toEqual({ text: "Two cards wait for your signature.", heldBack: false });
  });

  it("reads as much as the tone says: the first sentence, a short part, or all of it, in lines of a sentence or two", () => {
    const text = "The invoice from Kestrel Print is €412.50, due on Friday. Two cards wait. The report is ready. Nothing else moved.";
    expect(sentences(text)).toEqual(["The invoice from Kestrel Print is €412.50, due on Friday.", "Two cards wait.", "The report is ready.", "Nothing else moved."]);
    expect(portion(text, "gist")).toBe("The invoice from Kestrel Print is €412.50, due on Friday.");
    expect(portion(text, "short")).toBe("The invoice from Kestrel Print is €412.50, due on Friday. Two cards wait.");
    expect(portion(text, "full")).toBe(text);
    expect(linesOf(text, 80)).toEqual(["The invoice from Kestrel Print is €412.50, due on Friday. Two cards wait.", "The report is ready. Nothing else moved."]);
    const long = `${"word ".repeat(400)}end.`;
    expect(linesOf(long).every((l) => l.length <= 1000)).toBe(true);
    expect(linesOf(long).join(" ")).toBe(long.trim());
  });

  it("names the hold key as the person reads it", () => {
    expect([keyLabel("ControlRight"), keyLabel("KeyM"), keyLabel("F8")]).toEqual(["Right Ctrl", "M", "F8"]);
  });
});

// ---------- the dock ----------

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const A: SpaceSummary = {
  id: "spc_a",
  name: "Music channel",
  brief: "A channel that releases a track a week",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-01T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  kinds: [],
};
const settings = (detail = "short", hold_key = "ControlRight") =>
  ({ tone: { writing: { warmth: 1, brevity: 3, challenge: 2, initiative: 1 }, talking: { mode: "talk", speed: 1, detail, delivery: "friendly" }, hearing: { mode: "whisper", hold_key } } }) as unknown as SettingsView;

const OFF: VoiceSide = { engine: "off", state: "off" };
const READY: VoiceSide = { engine: "on_device", state: "ready" };
const voice = (hear: VoiceSide = READY, speak: VoiceSide = OFF): VoiceStatus => ({ hear, speak, voice: speak.engine === "off" ? "" : "af_heart", voices: [], rate: 100 });

/** A microphone that gives `seconds` of a voice at 48 kHz when stopped. */
function fakeMic(seconds = 1.2, fail?: MicError): OpenMic & { opened: number; cancelled: number } {
  const mic = Object.assign(
    async (onLevel: (n: number) => void): Promise<Take> => {
      mic.opened++;
      if (fail) throw fail;
      onLevel(0.4);
      return {
        stream: { getAudioTracks: () => [{ kind: "audio" }] } as unknown as MediaStream,
        stop: () => ({ chunks: [new Float32Array(Math.round(48000 * seconds)).fill(0.2)], hz: 48000 }),
        cancel: () => void mic.cancelled++,
      };
    },
    { opened: 0, cancelled: 0 },
  );
  return mic;
}

async function open(status: VoiceStatus | Error, over: Partial<ReturnType<typeof useMain.getState>> = {}) {
  if (status instanceof Error) vi.mocked(api.voiceStatus).mockRejectedValue(status);
  else vi.mocked(api.voiceStatus).mockResolvedValue(status);
  window.location.hash = "#p/spc_a/use";
  resetMain();
  useMain.setState({ spaces: [A], spacesLoad: "ready", engine, active: "spc_a", waiting: [], settings: settings(), ...over });
  await act(async () => {
    render(<Shell />);
  });
  await waitFor(() => expect(useVoiceStatus.getState().loaded).toBe(true));
}

const mic = () => screen.getByRole("button", { name: "Hold to talk" });
const box = () => screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
const key = (type: "keyDown" | "keyUp", init: KeyboardEventInit, target: Window | Element = window) => act(() => void fireEvent[type](target, init));
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

let played: string[] = [];

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetVoiceStatus();
  resetHold();
  resetHoldKey();
  resetReading();
  resetConversation();
  played = [];
  vi.mocked(api.spaceReport).mockResolvedValue(FIXTURE);
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }));
  // A sound "plays" at once and ends on the next tick, unless paused first.
  vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    played.push(this.src);
    setTimeout(() => this.onended?.(new Event("ended")), 5);
    return Promise.resolve();
  });
  vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    this.onended = null;
  });
});

afterEach(() => {
  cleanup();
  setMicForTest(null);
  setDepsForTest(null);
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setLocale("en");
});

describe("hold to talk in the dock", () => {
  it("records while held, writes it down on this computer, and leaves the words in the box unsent", async () => {
    const m = fakeMic();
    setMicForTest(m);
    vi.mocked(api.hear).mockResolvedValue({ text: "What waits on me here?", heard: true });
    await open(voice());
    act(() => box().focus());
    await act(async () => void fireEvent.change(box(), { target: { value: "Also:" } }));
    // the hold key, in the question box: held alone it opens the microphone after a moment
    await key("keyDown", { key: "Control", code: "ControlRight", ctrlKey: true }, box());
    expect(m.opened).toBe(0);
    await wait(ARM_MS + 30);
    expect(useHear.getState().phase).toBe("listening");
    expect(screen.getByRole("meter", { name: "Microphone level" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Listening");
    await key("keyUp", { key: "Control", code: "ControlRight" }, box());
    await waitFor(() => expect(box().value).toBe("Also: What waits on me here?"));
    const wav = vi.mocked(api.hear).mock.calls[0]![0];
    const h = await header(wav);
    expect([h.hz, h.channels, h.bits, h.bytes]).toEqual([16000, 1, 16, Math.round(16000 * 1.2) * 2]);
    // speaking never sends: no turn ran
    expect(daemon.streamRun).not.toHaveBeenCalled();
    expect(useHear.getState().phase).toBe("idle");
  });

  it("a shortcut is not talking, and Escape cancels a hold: nothing is sent, nothing is kept", async () => {
    const m = fakeMic();
    setMicForTest(m);
    await open(voice());
    // Right Ctrl and C together: a copy, not a hold
    await key("keyDown", { key: "Control", code: "ControlRight", ctrlKey: true });
    await key("keyDown", { key: "c", code: "KeyC", ctrlKey: true });
    await wait(ARM_MS + 30);
    expect(m.opened).toBe(0);
    await key("keyUp", { key: "Control", code: "ControlRight" });
    // held, then Escape
    await key("keyDown", { key: "Control", code: "ControlRight", ctrlKey: true });
    await wait(ARM_MS + 30);
    expect(useHear.getState().phase).toBe("listening");
    await key("keyDown", { key: "Escape", code: "Escape" });
    expect(useHear.getState().phase).toBe("idle");
    expect(m.cancelled).toBe(1);
    await key("keyUp", { key: "Control", code: "ControlRight" });
    expect(api.hear).not.toHaveBeenCalled();
    expect(box().value).toBe("");
  });

  it("the microphone holds the same way, and says when nothing was heard or the hold was too short", async () => {
    setMicForTest(fakeMic(0.1));
    await open(voice());
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    expect(mic().getAttribute("data-state")).toBe("listening");
    await act(async () => void fireEvent.pointerUp(mic(), { button: 0, pointerId: 1 }));
    expect(screen.getByRole("alert").textContent).toContain("Keep it held while you speak");
    expect(api.hear).not.toHaveBeenCalled();

    setMicForTest(fakeMic(2));
    vi.mocked(api.hear).mockResolvedValue({ text: "", heard: false, sound: false });
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    await act(async () => void fireEvent.pointerUp(mic(), { button: 0, pointerId: 1 }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Nothing was heard"));
    vi.mocked(api.hear).mockResolvedValue({ text: "", heard: false, sound: true });
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    await act(async () => void fireEvent.pointerUp(mic(), { button: 0, pointerId: 1 }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("A sound was heard, but no words."));
    // the daemon's refusal, in its own words
    vi.mocked(api.hear).mockRejectedValue(new DaemonError(503, "engine_unavailable", "Its files are not on this computer yet. Download them in Settings."));
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    await act(async () => void fireEvent.pointerUp(mic(), { button: 0, pointerId: 1 }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Its files are not on this computer yet."));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Close" })));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why a microphone that was not allowed cannot hear, and asks for it only when held", async () => {
    const m = fakeMic(1, new MicError("denied"));
    setMicForTest(m);
    await open(voice());
    expect(m.opened).toBe(0); // nothing asks for the microphone before the person holds to talk
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    expect(screen.getByRole("alert").textContent).toContain("The microphone was not allowed.");
  });

  it("off: the key does nothing, the microphone says why and where to choose", async () => {
    const m = fakeMic();
    setMicForTest(m);
    await open(voice(OFF));
    expect(mic().getAttribute("data-state")).toBe("off");
    await key("keyDown", { key: "Control", code: "ControlRight", ctrlKey: true });
    await wait(ARM_MS + 30);
    await key("keyUp", { key: "Control", code: "ControlRight" });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    expect(screen.getByRole("alert").textContent).toContain("Hearing is off.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Choose how she hears you" })));
    expect(window.location.hash).toBe("#setup/tone");
    expect(m.opened).toBe(0);
  });

  it("not downloaded: the size is said before anything is fetched, and the download is the person's to start", async () => {
    const absent: VoiceSide = { engine: "on_device", state: "absent", size_mb: 149 };
    vi.mocked(api.installVoice).mockResolvedValue(voice({ ...absent, state: "installing", progress: 12 }));
    await open(voice(absent));
    expect(mic().getAttribute("data-state")).toBe("absent");
    expect(api.installVoice).not.toHaveBeenCalled();
    await key("keyDown", { key: "Control", code: "ControlRight", ctrlKey: true });
    await wait(ARM_MS + 30);
    expect(screen.getByRole("alert").textContent).toContain("needs a download of 149 MB first");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Download 149 MB" })));
    expect(api.installVoice).toHaveBeenCalledWith({ side: "hear", size_mb: 149 });
    expect(screen.getByRole("alert").textContent).toContain("downloading · 12%");
    // the `voice` event says it is ready: the strip has nothing more to say
    await act(async () => voiceEvent({ type: "voice", voice: voice() }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mic().getAttribute("data-state")).toBe("ready");
  });
});

// ---------- her words read out ----------

describe("her words read out", () => {
  const SPEAK: VoiceSide = { engine: "on_device", state: "ready" };

  it("reads a reply as it settles, a line at a time, never the person's question or what is held back", async () => {
    vi.mocked(api.say).mockImplementation(async (text) => new Blob([text], { type: "audio/wav" }));
    await open(voice(OFF, SPEAK), { settings: settings("full") });
    await act(async () => {
      await say("Two cards wait for your signature. The key sk-ant-test-0000000000000000 is stored. Nothing else moved.", { you: "What waits?" });
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    const lines = vi.mocked(api.say).mock.calls.map((c) => c[0]);
    expect(lines.join(" ")).toContain("Two cards wait for your signature.");
    expect(lines.join(" ")).not.toContain("sk-ant");
    expect(lines.join(" ")).not.toContain("What waits?");
    expect(played.length).toBe(lines.length);
    expect(screen.getByText("Part on screen only")).toBeTruthy();
    // Read again plays the same sound, made once and kept in memory only for this reply
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Read again" })));
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    expect(api.say).toHaveBeenCalledTimes(lines.length);
    expect(played.length).toBe(lines.length * 2);
  });

  it("says her turn's spoken line when it has one, and shows her text whole; the text is read only without one", async () => {
    vi.mocked(api.say).mockImplementation(async (text) => new Blob([text], { type: "audio/wav" }));
    const reply = "Two cards wait for your signature: the brief for the channel and the Bandcamp app. The key sk-ant-test-0000000000000000 is stored.";
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      on({ type: "start", turn_id: "turn_1", seq: 1, engine: "scripted", simulated: false });
      on({ type: "text", turn_id: "turn_1", seq: 2, delta: reply });
      on({ type: "spoken", turn_id: "turn_1", seq: 3, line: "Two cards wait for you." });
      on({ type: "done", turn_id: "turn_1", seq: 4, waiting: true });
    });
    await open(voice(OFF, SPEAK), { settings: settings("full") });
    await act(async () => {
      await runTurn("What waits?", "spc_a");
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    // what is heard is her spoken line; what is shown is her text, whole
    expect(vi.mocked(api.say).mock.calls.map((c) => c[0])).toEqual(["Two cards wait for you."]);
    expect(useReading.getState().heard).toBe("spoken");
    expect(document.querySelector(".lm-line")?.textContent).toContain(reply);
    const mark = screen.getByText("Said in short");
    expect(mark.getAttribute("title")).toBe("What she said aloud, shorter than her text: Two cards wait for you.");
    expect(screen.queryByText("Part on screen only")).toBeNull();
    // Read again says the spoken line again
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Read again" })));
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    expect(played.length).toBe(2);

    // a turn without a spoken line: her text is read as before, as much as the tone's detail says
    vi.mocked(api.say).mockClear();
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      on({ type: "start", turn_id: "turn_2", seq: 1, engine: "scripted", simulated: false });
      on({ type: "text", turn_id: "turn_2", seq: 2, delta: reply });
      on({ type: "done", turn_id: "turn_2", seq: 3, waiting: true });
    });
    await act(async () => {
      await runTurn("And now?", "spc_a");
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    const read = vi.mocked(api.say).mock.calls.map((c) => c[0]).join(" ");
    expect(read).toContain("Two cards wait for your signature");
    expect(read).not.toContain("sk-ant");
    expect(useReading.getState().heard).toBe("text");
    expect(screen.getByText("Part on screen only")).toBeTruthy();
    expect(screen.queryByText("Said in short")).toBeNull();
  });

  it("holds a spoken line to the same rules as her text", async () => {
    vi.mocked(api.say).mockImplementation(async (text) => new Blob([text], { type: "audio/wav" }));
    await open(voice(OFF, SPEAK), { settings: settings("short") });
    await act(async () => {
      await say({ text: "The key is stored, and two cards wait.", spoken: "The key sk-ant-test-0000000000000000 is stored. Two cards wait." });
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("done"));
    const read = vi.mocked(api.say).mock.calls.map((c) => c[0]).join(" ");
    expect(read).not.toContain("sk-ant");
    expect(read).toContain("Two cards wait.");
  });

  it("with replies in the corner, the corner offers Stop while she reads and Read again after", async () => {
    localStorage.setItem(PREF_KEYS.reply, "corner");
    useLocalPrefs.getState().reread();
    let release: () => void = () => undefined;
    vi.mocked(api.say).mockImplementation(() => new Promise((r) => (release = () => r(new Blob(["x"])))));
    await open(voice(OFF, SPEAK), { settings: settings("full") });
    await act(async () => {
      await say("One line to read.");
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("making"));
    const corner = document.querySelector<HTMLElement>(".lm-corner")!;
    expect(corner).toBeTruthy();
    await act(async () => void fireEvent.click(within(corner).getByRole("button", { name: "Stop reading" })));
    expect(useReading.getState().phase).toBe("stopped");
    release();
    expect(within(corner).getByRole("button", { name: "Read again" })).toBeTruthy();
  });

  it("stops when asked, when a new sound takes the voice, and when the person holds to talk", async () => {
    let release: () => void = () => undefined;
    vi.mocked(api.say).mockImplementation(() => new Promise((r) => (release = () => r(new Blob(["x"])))));
    setMicForTest(fakeMic());
    await open(voice(READY, SPEAK), { settings: settings("full") });
    await act(async () => {
      await say("One line to read. Another line to read.");
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("making"));
    expect(screen.getByText("Getting ready to read")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stop reading" })));
    expect(useReading.getState().phase).toBe("stopped");
    release();
    await wait(20);
    expect(played).toEqual([]);

    expect(screen.getByRole("button", { name: "Read again" })).toBeTruthy();

    // a sample, or any other sound, takes the one voice
    vi.mocked(api.say).mockImplementation(() => new Promise(() => undefined));
    await act(async () => {
      await say("A second reply.");
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("making"));
    act(() => void claim(() => undefined));
    expect(useReading.getState().phase).toBe("stopped");

    // holding to talk stops her at once
    await act(async () => {
      await say("A third reply.");
    });
    await waitFor(() => expect(useReading.getState().phase).toBe("making"));
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    expect(useReading.getState().phase).toBe("stopped");
    cancelHold();
  });

  it("reads nothing while speaking is off, and nothing on ChatGPT until conversation is on", async () => {
    await open(voice(OFF, OFF));
    await act(async () => {
      await say("A line.");
    });
    await wait(10);
    expect(api.say).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
    await act(async () => voiceEvent({ type: "voice", voice: voice(OFF, { engine: "chatgpt", state: "ready" }) }));
    await act(async () => {
      await say("Another line.");
    });
    await wait(10);
    expect(api.sayInVoiceSession).not.toHaveBeenCalled();
    expect(api.openVoiceSession).not.toHaveBeenCalled();
  });

  it("plays one sound at a time", async () => {
    const first = playBlob(new Blob(["a"]));
    const second = playBlob(new Blob(["b"]));
    expect(await first).toBe("stopped");
    expect(await second).toBe("ended");
    const third = playBlob(new Blob(["c"]));
    stopSound();
    expect(await third).toBe("stopped");
  });
});

// ---------- ChatGPT ----------

/** A connection that connects as soon as it has its answer. */
function fakePeer() {
  const listeners: Record<string, Array<() => void>> = {};
  const sender = { track: { kind: "audio" }, replaceTrack: vi.fn(async () => undefined) };
  const pc = {
    iceGatheringState: "complete",
    connectionState: "new",
    localDescription: { sdp: "offer-sdp" },
    addTrack: vi.fn(),
    createDataChannel: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer-sdp" })),
    setLocalDescription: vi.fn(async () => undefined),
    setRemoteDescription: vi.fn(async () => {
      setTimeout(() => {
        pc.connectionState = "connected";
        listeners.connectionstatechange?.forEach((f) => f());
      }, 5);
    }),
    addEventListener: (name: string, f: () => void) => void (listeners[name] ??= []).push(f),
    getSenders: () => [sender],
    close: vi.fn(),
  };
  return { pc, sender };
}

describe("conversation on the ChatGPT plan", () => {
  const CHATGPT: VoiceSide = { engine: "chatgpt", state: "ready" };

  beforeEach(() => {
    vi.stubGlobal(
      "AudioContext",
      class {
        createConstantSource = () => ({ connect: (x: unknown) => x, start: () => undefined, stop: () => undefined });
        createGain = () => ({ gain: { value: 1 }, connect: (x: unknown) => x });
        createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => [{ kind: "audio", stop: () => undefined }] } });
        close = async () => undefined;
      },
    );
  });

  it("sends nothing to OpenAI until the person turns conversation on, and says what it costs", async () => {
    const m = fakeMic();
    setMicForTest(m);
    await open(voice(CHATGPT));
    expect(mic().getAttribute("data-state")).toBe("asleep");
    const chip = screen.getByRole("button", { name: /Conversation/ });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    await act(async () => void fireEvent.pointerDown(mic(), { button: 0, pointerId: 1 }));
    expect(screen.getByRole("alert").textContent).toContain("Conversation is off, so nothing goes to ChatGPT.");
    expect(m.opened).toBe(0);
    await act(async () => void fireEvent.click(chip));
    const group = screen.getByRole("group", { name: "Conversation" });
    expect(group.textContent).toContain("no added price");
    expect(group.textContent).toContain("go to OpenAI");
    await act(async () => void fireEvent.click(within(group).getByRole("button", { name: "Turn conversation on" })));
    expect(screen.getByRole("button", { name: /Conversation/ }).getAttribute("aria-pressed")).toBe("true");
    expect(canHear()).toEqual({ ok: true });
  });

  it("hears through a session: listening only once connected, silence after letting go, the words when heard", async () => {
    const { pc, sender } = fakePeer();
    const early: VoiceNote = { session_id: "vs_1", what: "said", say_id: "x", exact: true };
    setDepsForTest({
      peer: () => pc as unknown as RTCPeerConnection,
      open: async () => {
        voiceEvent({ type: "voice_session", session: early }); // a moment before the answer is held, not lost
        voiceEvent({ type: "voice_session", session: { session_id: "vs_other", what: "ended" } });
        return { session_id: "vs_1", sdp: "answer-sdp" };
      },
      end: vi.fn(async () => undefined),
    });
    vi.mocked(api.finishVoiceSession).mockImplementation(async (id) => {
      setTimeout(() => {
        voiceEvent({ type: "voice_session", session: { session_id: id, what: "heard", text: "Move the call to Friday." } });
        voiceEvent({ type: "voice_session", session: { session_id: id, what: "ended" } });
      }, 5);
      return { session_id: id };
    });
    setMicForTest(fakeMic());
    await open(voice(CHATGPT));
    setConversation(true);
    const held = beginHold("button");
    expect(useHear.getState().phase).toBe("opening");
    await act(async () => {
      await held;
    });
    expect(pc.setRemoteDescription).toHaveBeenCalledWith({ type: "answer", sdp: "answer-sdp" });
    expect(useHear.getState().phase).toBe("listening");
    await act(async () => {
      await finishHold();
    });
    expect(sender.replaceTrack).toHaveBeenCalled();
    expect(api.finishVoiceSession).toHaveBeenCalledWith("vs_1");
    await waitFor(() => expect(box().value).toBe("Move the call to Friday."));
    expect(daemon.streamRun).not.toHaveBeenCalled();
  });

  it("a session that ends says why, in the daemon's words", async () => {
    const { pc } = fakePeer();
    setDepsForTest({ peer: () => pc as unknown as RTCPeerConnection, open: async () => Promise.reject(new DaemonError(503, "engine_unavailable", "ChatGPT's voice did not start. OpenAI may have changed it.")), end: vi.fn() });
    setMicForTest(fakeMic());
    await open(voice(CHATGPT));
    setConversation(true);
    await act(async () => {
      await beginHold("button");
    });
    expect(screen.getByRole("alert").textContent).toContain("ChatGPT's voice did not start.");
    expect(pc.close).toHaveBeenCalled();
  });
});
