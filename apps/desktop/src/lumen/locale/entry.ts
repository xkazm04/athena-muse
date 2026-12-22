/** One English entry: plain words, or a form per plural category with "other" always. */
export type Entry = string | { one?: string; other: string };

/**
 * One Arabic entry: plain words, or all six of Arabic's plural forms (CLDR: 0 is zero, 1 one, 2 two,
 * 3 to 10 few, 11 to 99 many, 100 and up other). zero, one and two may leave `{n}` out ("لوحتان");
 * few, many and other keep every slot.
 */
export type ArEntry = string | { zero: string; one: string; two: string; few: string; many: string; other: string };
