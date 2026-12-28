// What is heard of her: a copy of the sound that plays, and she is heard all the same where no copy can be had.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Heard } from "./heard";

const player = vi.hoisted(() => ({ now: null as unknown }));
vi.mock("../voice/player", () => ({ soundingNow: () => player.now }));

/** The next moment of the sound: every number is this one, up and down. */
let level = 0;
const [connect, disconnect, close] = [vi.fn(), vi.fn(), vi.fn(async () => undefined)];
class Context {
  createAnalyser = () => ({ fftSize: 0, getFloatTimeDomainData: (out: Float32Array) => out.forEach((_, i) => (out[i] = i % 2 ? level : -level)) });
  createMediaStreamSource = () => ({ connect, disconnect });
  close = close;
}
/** A recording that plays. `copy`: a copy of its sound can be had. */
const plays = (copy: "yes" | "not yet" | "never", over: object = {}) => ({
  paused: false,
  currentTime: 1.5,
  readyState: copy === "yes" ? 4 : 1,
  ...(copy === "never" ? {} : { captureStream: vi.fn(() => ({ getAudioTracks: () => (copy === "yes" ? [{}] : []) })) }),
  ...over,
});

beforeEach(() => {
  vi.stubGlobal("AudioContext", Context);
  player.now = null;
  level = 0;
  for (const f of [connect, disconnect, close]) f.mockClear();
});

describe("her voice in the app", () => {
  it("is nothing while nothing of hers plays, or while it waits", () => {
    const heard = new Heard();
    expect(heard.now()).toBeNull();
    player.now = plays("yes", { paused: true });
    expect(heard.now()).toBeNull();
  });

  it("is as loud as it sounds, never louder than all, and at the moment it is at", () => {
    const heard = new Heard();
    player.now = plays("yes");
    expect(heard.now()).toMatchObject({ t: 1.5, loud: 0, talking: true, track: null });
    level = 0.08;
    expect(heard.now()!.loud).toBeCloseTo(0.5);
    level = 0.9;
    const { loud, wave } = heard.now()!;
    expect(loud).toBe(1);
    expect(Math.max(...wave.map(Math.abs))).toBe(1);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("is asked for again while its sound is not there yet, and let go when the next one plays", () => {
    const heard = new Heard();
    const first = plays("not yet");
    player.now = first;
    heard.now();
    heard.now();
    expect((first as { captureStream: ReturnType<typeof vi.fn> }).captureStream).toHaveBeenCalledTimes(2);
    player.now = plays("yes");
    heard.now();
    player.now = plays("yes");
    heard.now();
    expect(disconnect).toHaveBeenCalledTimes(1);
    heard.dispose();
    expect([disconnect.mock.calls.length, close.mock.calls.length]).toEqual([2, 1]);
  });

  it("plays on without a copy: she is still speaking, and her lips are still", () => {
    const heard = new Heard();
    player.now = plays("never");
    expect(heard.now()).toMatchObject({ talking: true, loud: 0 });
    vi.stubGlobal("AudioContext", class {
      constructor() {
        throw new Error("no sound card");
      }
    });
    const other = new Heard();
    player.now = plays("yes");
    expect(other.now()).toMatchObject({ talking: true, loud: 0 });
  });
});
