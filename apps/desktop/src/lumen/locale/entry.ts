/** One English entry: plain words, or a form per plural category with "other" always. */
export type Entry = string | { one?: string; other: string };
