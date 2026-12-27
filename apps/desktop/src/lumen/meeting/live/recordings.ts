// Her recorded lines as the app ships them: a pack of clips for each of her five voices, and a small one with
// the previews of all five. scripts/meeting_voice.py writes them. The index beside a pack holds the words that
// were really spoken, so a recording that no longer fits the page can be found.
//
// A voice says only what was recorded in that voice. A line that is missing is missing: nobody hears another
// person finish her sentence.

import type { Track, VoiceId } from "../types";

export type PackName = VoiceId | "previews";

/** The voice she has until another one is chosen. Only her pack holds the lines before that. */
export const FIRST_VOICE: VoiceId = "af_heart";

/** One line in an index: where its clip lies in the pack, and its sounds and words with their times. */
export interface PackEntry {
  at: number;
  size: number;
  /** As the page's words had it when it was recorded, with a `^` before a word on which something appears. */
  text: string;
  ms: number;
  sounds: string;
  times: number[];
  words: [number, number][];
  cues: number[];
}

/** What stands beside a pack. `size` is the pack's, so that an index never cuts a pack it does not belong to. */
export interface PackIndex {
  size: number;
  voices: Partial<Record<VoiceId, Record<string, PackEntry>>>;
}

/** A recorded line, ready to be played. */
export interface Recording extends Track {
  text: readonly string[];
  ms: number;
  /** The clip, an mp3 of its own. A new copy each time: decoding takes the bytes away. */
  mp3(): ArrayBuffer;
}

export interface Recordings {
  /** Brings a pack into the window, once. Rejects when there is none. */
  load(pack: PackName): Promise<void>;
  get(id: string, voice: VoiceId): Recording | null;
  /** The exact words of a recording, marks included; null when there is none. */
  spoken(id: string, voice: VoiceId): string | null;
  /** Gives everything back. A pack can be loaded again. */
  drop(): void;
}

export const plainText = (text: string) => text.replace(/\^/g, "");

export function createRecordings(base: string, get: (url: string) => Promise<Response> = (url) => fetch(url)): Recordings {
  const coming = new Map<PackName, Promise<void>>();
  const lines = new Map<string, { entry: PackEntry; clips: ArrayBuffer }>();

  const file = async (name: string) => {
    const answer = await get(base + name);
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    return answer;
  };

  const fetchPack = async (pack: PackName) => {
    const [index, clips] = await Promise.all([
      file(`${pack}.json`).then((r) => r.json() as Promise<PackIndex>),
      file(`${pack}.bin`).then((r) => r.arrayBuffer()),
    ]);
    if (clips.byteLength !== index.size) throw new Error(`${pack}: ${clips.byteLength} bytes, its index says ${index.size}`);
    for (const [voice, entries] of Object.entries(index.voices))
      for (const [id, entry] of Object.entries(entries)) lines.set(`${voice}/${id}`, { entry, clips });
  };

  return {
    load(pack) {
      let on = coming.get(pack);
      if (!on) {
        on = fetchPack(pack).catch((e: unknown) => {
          coming.delete(pack); // it may be there the next time
          throw e;
        });
        coming.set(pack, on);
      }
      return on;
    },
    get(id, voice) {
      const found = lines.get(`${voice}/${id}`);
      if (!found) return null;
      const { entry, clips } = found;
      return {
        text: plainText(entry.text).split(" "),
        ms: entry.ms,
        ph: entry.sounds,
        at: entry.times,
        w: entry.words,
        c: entry.cues,
        mp3: () => clips.slice(entry.at, entry.at + entry.size),
      };
    },
    spoken: (id, voice) => lines.get(`${voice}/${id}`)?.entry.text ?? null,
    drop() {
      coming.clear();
      lines.clear();
    },
  };
}

/** The app's own packs, one store for the window. */
export const recordings = createRecordings(`${import.meta.env.BASE_URL}meeting/voices/`);

/**
 * The exact words of a recording, as `en.meeting.ts` had them when it was made, marks included. Words that
 * differ from today's mean that the recording is stale. Null when that voice has no recording of the line, or
 * its pack is not loaded.
 */
export const spokenText = (id: string, voice: VoiceId = FIRST_VOICE) => recordings.spoken(id, voice);
