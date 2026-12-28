// A page of 1000 by 800 px for a test, and a pointer on it: a page in a test has no size of its own.

import { act } from "@testing-library/react";
import { afterAll, beforeEach, vi } from "vitest";

export const WIDE = 1000;
export const HIGH = 800;

/** A test's page has no pointer of its own: a mouse with an id. */
class Pointer extends MouseEvent {
  readonly pointerId: number;
  readonly movementX: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.movementX = init.movementX ?? 0;
    this.pointerType = init.pointerType ?? "";
  }
}

/** Gives the page its size for one test file. */
export function onAPage(): void {
  const was = ["clientWidth", "clientHeight"].map((k) => Object.getOwnPropertyDescriptor(Element.prototype, k)!);
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", Pointer);
    // words are measured by their letters here (text.ts)
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => WIDE });
    Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: () => HIGH });
  });
  afterAll(() => ["clientWidth", "clientHeight"].forEach((k, i) => Object.defineProperty(Element.prototype, k, was[i]!)));
}

export const frame = () => act(async () => void (await new Promise((r) => requestAnimationFrame(() => r(null)))));
/** Until the camera rests and React has drawn it. */
export const rest = () => act(async () => void (await new Promise((r) => setTimeout(r, 170))));
