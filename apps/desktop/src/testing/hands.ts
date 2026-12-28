// What a person does and sees on a page, as the tests do it.

import { act, fireEvent, screen } from "@testing-library/react";

/** The panel of that name. */
export const panel = (name: string) => screen.getByRole("region", { name });

/** The words of the page's own heading. */
export const h1 = () => screen.getByRole("heading", { level: 1 }).textContent;

/** Holds a button down as long as a hold takes under calm motion. */
export async function hold(button: HTMLElement) {
  await act(async () => {
    fireEvent.pointerDown(button);
    await new Promise((r) => setTimeout(r, 40));
  });
}

/** Goes to an address, as a link does. */
export const go = (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

/** The window draws its next frame: words that came together are on screen after it. */
export const frame = () => act(async () => void (await new Promise((r) => requestAnimationFrame(r))));

/** An answer the test gives when it wants to. */
export function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
