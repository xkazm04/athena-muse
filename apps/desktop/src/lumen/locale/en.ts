// Lumen's English catalog: every word Lumen shows. Another locale's catalog may leave a key out and reads
// this one. Each wave 1 track keeps its words in its own file so parallel work never edits one list; a
// key prefixed with the track's name ("setup.", "journey.", ...) belongs to that file.

import { develop } from "./en.develop";
import { journey } from "./en.journey";
import { locale } from "./en.locale";
import { setup } from "./en.setup";
import { shell } from "./en.shell";
import { use } from "./en.use";
import { voice } from "./en.voice";

export const en = { ...shell, ...setup, ...journey, ...use, ...develop, ...voice, ...locale } as const;

export type MessageKey = keyof typeof en;
/** One English entry: plain words, or a form per plural category with "other" always. */
export type Entry = string | { one?: string; other: string };
