// The worker that unpacks her films (unpack.ts says why).

import { type Done, type Job, unpack } from "./unpack";

const side = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(done: Done, give: Transferable[]): void };

side.onmessage = async ({ data: { id, file, how } }) => {
  const got = await unpack(file, how).catch(() => null);
  side.postMessage({ id, got }, got ? [got.cut, got.film].filter((p) => p !== null) : []);
};
