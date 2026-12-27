// The conversation as one part of the page sees it: it writes down what the page tells it, and does nothing.

import { vi } from "vitest";
import type { Meeting } from "../talk";
import { createView, type Deck, type Hanging, type View } from "../view";

export function quietMeeting(first: Partial<View> = {}) {
  const view = createView(first);
  const meeting = {
    view,
    hands: { move: vi.fn(), leave: vi.fn(), down: vi.fn(), typed: vi.fn(), send: vi.fn(), pasted: vi.fn(() => false), dot: vi.fn() },
    keys: { down: vi.fn(), up: vi.fn(), gone: vi.fn() },
    pen: { sign: vi.fn(), called: vi.fn(), down: vi.fn(), move: vi.fn(), up: vi.fn(), hold: vi.fn(), holding: false, reset: vi.fn() },
    start: vi.fn(),
    press: vi.fn(),
    over: vi.fn(),
    step: vi.fn(),
    act: vi.fn(),
    deck: vi.fn(),
    sound: vi.fn(),
    light: vi.fn(),
    blueprint: vi.fn(),
    label: vi.fn(),
    leave: vi.fn(),
    touched: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  } satisfies Meeting;
  return { view, meeting };
}

/** A deck as it hangs there, open for an answer. */
export const hung = (deck: Deck, more: Partial<Hanging> = {}): Hanging => ({ n: 1, step: "engine", deck, at: "down", took: null, near: null, stirred: true, ...more });
