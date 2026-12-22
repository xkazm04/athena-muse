// The window's half of a session on the person's ChatGPT voice (ADR 0069, docs/features/voice.md "What a
// window has to do"; ADR 0096). The window makes the WebRTC connection, the daemon passes its offer on and
// reads the transcript, and the session's moments come on `/events` as `voice_session`:
//
// - moments that come before `POST /voice/session` has answered are held: they may be its own;
// - "listening" shows only once the connection is up: words spoken earlier are lost;
// - a `hear` session's own sound is never played; when the person lets go the window sends `finish` and goes
//   on sending silence until `heard` comes;
// - a `speak` session sends a silent track that a source feeds (a track with no source sends nothing);
// - at `exact: false` the sound stops at once and the line shows as text; the next line opens a new session.
//
// Written against the daemon's fakes and the seam's own page (scripts/voice_seam.cjs); the real voice waits
// for a run on the owner's machine (ADR 0096).

import * as api from "../../lib/api";
import type { VoiceDirection, VoiceMoment, VoiceNote, VoiceSession, VoiceSessionNew } from "../../lib/contract";
import { onSessionNote } from "./status";

/** The longest the window gathers its connection's addresses before it sends the offer. */
export const GATHER_MS = 2500;
/** The longest a session may take to connect: 11 s was seen (docs/features/voice.md, "Opening a session"). */
export const CONNECT_MS = 15000;

export interface Deps {
  peer: () => RTCPeerConnection;
  open: (body: VoiceSessionNew) => Promise<VoiceSession>;
  end: (id: string) => Promise<unknown>;
}

const LIVE: Deps = {
  peer: () => new RTCPeerConnection(),
  open: (body) => api.openVoiceSession(body),
  end: (id) => api.endVoiceSession(id),
};

let deps: Deps = LIVE;

/** For tests: a stand-in for the connection and the routes. */
export function setDepsForTest(over: Partial<Deps> | null): void {
  deps = over ? { ...LIVE, ...over } : LIVE;
}

/** A session that ended, or would not open, with the daemon's reason when it gave one. */
export class SessionEnded extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.name = "SessionEnded";
    this.reason = reason;
  }
}

type Waiter = { test: (n: VoiceNote) => boolean; resolve: (n: VoiceNote | null) => void };

/** One open session: its connection, its moments, and its end. */
export class Session {
  readonly notes: VoiceNote[] = [];
  private waiters: Waiter[] = [];
  private listeners = new Set<(n: VoiceNote) => void>();
  private closed = false;

  constructor(
    readonly id: string,
    readonly side: VoiceDirection,
    readonly pc: RTCPeerConnection,
    private readonly off: () => void,
  ) {}

  get ended(): VoiceNote | undefined {
    return this.notes.find((n) => n.what === "ended");
  }

  /** A moment from the event stream; one of another session is not this one's. */
  take(note: VoiceNote): void {
    if (note.session_id !== this.id) return;
    this.notes.push(note);
    for (const w of [...this.waiters]) {
      if (w.test(note)) {
        this.waiters = this.waiters.filter((x) => x !== w);
        w.resolve(note);
      }
    }
    for (const listen of [...this.listeners]) listen(note);
  }

  /** Each later moment. */
  onNote(listen: (n: VoiceNote) => void): () => void {
    this.listeners.add(listen);
    return () => void this.listeners.delete(listen);
  }

  /** The first moment (already come or still to come) that passes `test`, or null after `ms`. */
  wait(test: (n: VoiceNote) => boolean, ms: number): Promise<VoiceNote | null> {
    const had = this.notes.find(test);
    if (had) return Promise.resolve(had);
    return new Promise((resolve) => {
      const w: Waiter = { test, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        if (!this.waiters.includes(w)) return;
        this.waiters = this.waiters.filter((x) => x !== w);
        resolve(null);
      }, ms);
    });
  }

  /** The next `what`, or the end if it comes first. */
  next(what: VoiceMoment, ms: number, also: (n: VoiceNote) => boolean = () => true): Promise<VoiceNote | null> {
    return this.wait((n) => (n.what === what && also(n)) || n.what === "ended", ms);
  }

  /** Ends it: the daemon is told (nothing heard is told after it), the connection closes. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.off();
    for (const w of this.waiters) w.resolve(null);
    this.waiters = [];
    try {
      this.pc.close();
    } catch {
      // closed already
    }
    await deps.end(this.id).catch(() => undefined);
  }
}

function gathered(pc: RTCPeerConnection, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => {
      if (pc.iceGatheringState === "complete") resolve();
    };
    pc.addEventListener("icegatheringstatechange", done);
    setTimeout(resolve, ms);
  });
}

function connected(pc: RTCPeerConnection, session: Session, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (pc.connectionState === "connected") return resolve();
    const stop = session.onNote((n) => {
      if (n.what !== "ended") return;
      stop();
      reject(new SessionEnded(n.reason ?? ""));
    });
    const change = () => {
      if (pc.connectionState === "connected") {
        stop();
        resolve();
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        stop();
        reject(new SessionEnded(""));
      }
    };
    pc.addEventListener("connectionstatechange", change);
    setTimeout(() => {
      stop();
      if (pc.connectionState === "connected") resolve();
      else reject(new SessionEnded(""));
    }, ms);
  });
}

/**
 * Opens a session that sends `track` (the microphone to hear, a silent track to speak) and resolves once its
 * connection is up. `onTrack` gets a `speak` session's sound; a `hear` session's is never played.
 */
export async function openSession(side: VoiceDirection, track: MediaStreamTrack, stream: MediaStream, onTrack?: (s: MediaStream) => void): Promise<Session> {
  const early: VoiceNote[] = [];
  let session: Session | null = null;
  const off = onSessionNote((n) => (session ? session.take(n) : early.push(n)));
  const pc = deps.peer();
  try {
    pc.addTrack(track, stream);
    pc.createDataChannel("oai-events");
    if (side === "speak" && onTrack) pc.addEventListener("track", (e: RTCTrackEvent) => onTrack(e.streams[0] ?? new MediaStream([e.track])));
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc, GATHER_MS);
    const opened = await deps.open({ side, sdp: pc.localDescription?.sdp ?? "" });
    const mine = new Session(opened.session_id, side, pc, off);
    session = mine;
    for (const n of early) mine.take(n);
    if (mine.ended) throw new SessionEnded(mine.ended.reason ?? "");
    await pc.setRemoteDescription({ type: "answer", sdp: opened.sdp });
    await connected(pc, mine, CONNECT_MS);
    return mine;
  } catch (e) {
    const opened: Session | null = session;
    if (opened) await opened.close();
    else {
      off();
      try {
        pc.close();
      } catch {
        // closed already
      }
    }
    throw e;
  }
}

/** A track that sends silence, fed by a source so it sends at all (measured: a bare track never starts). */
export function silentTrack(): { track: MediaStreamTrack; stream: MediaStream; stop: () => void } {
  const ctx = new AudioContext();
  const source = ctx.createConstantSource();
  const gain = ctx.createGain();
  const out = ctx.createMediaStreamDestination();
  gain.gain.value = 0;
  source.connect(gain).connect(out);
  source.start();
  const track = out.stream.getAudioTracks()[0]!;
  return {
    track,
    stream: out.stream,
    stop: () => {
      try {
        source.stop();
      } catch {
        // stopped already
      }
      track.stop();
      void ctx.close().catch(() => undefined);
    },
  };
}
