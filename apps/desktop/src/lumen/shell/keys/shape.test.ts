// The window and the daemon call the same things a key (tests/test_keydesk_shapes.py reads the same cases).
import { describe, expect, it } from "vitest";
import { keyIn } from "./shape";
import cases from "./testing/shapes.json";

describe("a key among words", () => {
  it.each(cases.keys as [string, string, string][])("is seen in %j", (text, provider, kind) => {
    const found = keyIn(text)!;
    expect(found.ref).toEqual({ provider, kind });
    expect(text).toContain(found.key);
    expect(found.key).not.toMatch(/[\s",=]/);
  });

  it.each(cases.words)("is not seen in %j", (text) => expect(keyIn(text)).toBeNull());
});
