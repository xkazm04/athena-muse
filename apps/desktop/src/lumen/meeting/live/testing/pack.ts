// Small recordings for tests: a pack of made-up lines, served as the app serves the real ones.

import type { VoiceId } from "../../types";
import { createRecordings, type PackEntry, type PackIndex } from "../recordings";

/** A line whose words are `each` ms long, one after the other from 100 ms on. The clip is only its number. */
export function entry(text: string, at: number, each = 200): PackEntry {
  const words = text.split(" ").map((_, i): [number, number] => [100 + i * each, 100 + (i + 1) * each - 40]);
  const marks = text.split(" ").flatMap((w, i) => (w.startsWith("^") ? [i] : []));
  return { at, size: 1, text, ms: 100 + words.length * each + 100, sounds: "a".repeat(words.length), times: [...words.map((w) => w[0]), words.at(-1)![1]], words, cues: marks };
}

export function pack(voices: Partial<Record<VoiceId, Record<string, string>>>): { index: PackIndex; clips: ArrayBuffer } {
  let at = 0;
  const index: PackIndex = { size: 0, voices: {} };
  for (const [voice, lines] of Object.entries(voices))
    index.voices[voice as VoiceId] = Object.fromEntries(Object.entries(lines).map(([id, text]) => [id, entry(text, at++)]));
  index.size = at;
  return { index, clips: Uint8Array.from({ length: at }, (_, i) => i).buffer };
}

/** A store that finds these packs; `asked` lists what was fetched. */
export function served(packs: Record<string, { index: PackIndex; clips: ArrayBuffer }>) {
  const asked: string[] = [];
  const store = createRecordings("voices/", (url) => {
    asked.push(url);
    const [name, kind] = url.replace("voices/", "").split(".") as [string, string];
    const found = packs[name];
    if (!found) return Promise.resolve(new Response(null, { status: 404 }));
    return Promise.resolve(new Response(kind === "json" ? JSON.stringify(found.index) : found.clips.slice(0)));
  });
  return { store, asked };
}
