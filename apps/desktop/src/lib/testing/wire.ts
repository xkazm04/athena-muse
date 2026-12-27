// A client function's request, caught before it leaves.

import { afterEach, beforeEach, vi } from "vitest";
import { resetConnection } from "../daemon";

const URL = "http://127.0.0.1:1";

export let fetchMock: ReturnType<typeof vi.fn>;

/** Around each test: a connection to nobody, and a `fetch` that answers `{}`. */
export function caught(): void {
  beforeEach(() => {
    resetConnection();
    sessionStorage.setItem("athena.connection", JSON.stringify({ url: URL, token: "t" }));
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
}

/** The last request `run` made: its method, path and body. */
export async function called(run: () => Promise<unknown>): Promise<{ method: string; url: string; body?: unknown }> {
  await run();
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return {
    method: init.method ?? "GET",
    url: url.replace(URL, ""),
    body: init.body ? JSON.parse(init.body as string) : undefined,
  };
}
