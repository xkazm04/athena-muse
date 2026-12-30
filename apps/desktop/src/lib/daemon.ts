// The one way a window talks to the daemon: connection, JSON requests, the turn stream, the event
// stream. Typed by the wire contract (contract.ts); no route knowledge lives here (that is api.ts).

import type { AppEvent, ErrorBody, ErrorWord, Phrase, TurnEvent } from "./contract";
import { isTauri } from "./windows";

export interface Connection {
  url: string;
  token: string;
}

/** A daemon refusal or a daemon that cannot be reached. `status` 0 means no answer at all. `code` is the
 *  reason as a phrase the window words (`lumen/locale/said.ts`), when the daemon gave one. */
export class DaemonError extends Error {
  readonly status: number;
  readonly error: ErrorWord;
  readonly reason: string;
  readonly code?: Phrase;
  /** The refusal as it came, for the few that carry more than words (the computers to choose from). */
  readonly body?: object;

  constructor(status: number, error: ErrorWord, reason: string, code?: Phrase, body?: object) {
    super(reason);
    this.name = "DaemonError";
    this.status = status;
    this.error = error;
    this.reason = reason;
    this.code = code;
    this.body = body;
  }
}

export const UNREACHABLE = "Athena's background service is not reachable";

/** Why the shell has no service to hand over (src-tauri `Refusal`), other than one that is coming back. */
export type ServiceWhy = "folder" | "runtime" | "spawn" | "exited" | "stopped" | "stuck";
const WHYS: readonly string[] = ["folder", "runtime", "spawn", "exited", "stopped", "stuck"];

/** The service is down until the person tries again. The window words `why`, or `code` when the service said
 *  itself why it does not open this data; `words` are its own last lines, shown as they are. */
export class ServiceDown extends DaemonError {
  readonly why: ServiceWhy;
  readonly words: string;

  constructor(why: ServiceWhy, words: string, code?: Phrase) {
    super(0, "engine_unavailable", UNREACHABLE, code);
    this.name = "ServiceDown";
    this.why = why;
    this.words = words;
  }
}

/** The line the service leaves when it does not open the data it was given (`athena.copies.REFUSED`). */
const REFUSED = /athena-refused: (\{.*\})/;

function refusedOf(words: string): Phrase | undefined {
  try {
    const found = JSON.parse(REFUSED.exec(words)?.[1] ?? "null") as Phrase | null;
    return typeof found?.code === "string" ? found : undefined;
  } catch {
    return undefined; // cut short: the lines are shown as they are
  }
}

function downOf(e: unknown): DaemonError {
  const said = e as { why?: unknown; words?: unknown } | null;
  if (said && typeof said.why === "string" && WHYS.includes(said.why)) {
    const words = typeof said.words === "string" ? said.words : "";
    const code = refusedOf(words);
    return new ServiceDown(said.why as ServiceWhy, code ? "" : words, code);
  }
  return new DaemonError(0, "engine_unavailable", UNREACHABLE);
}

const STORE_KEY = "athena.connection";
let pending: Promise<Connection> | null = null;

function fromLocation(): Connection | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const url = q.get("daemon");
    const token = q.get("token");
    if (url && token) {
      const found = { url: url.replace(/\/+$/, ""), token };
      // Kept so in-app navigation (which drops the query) keeps the connection.
      sessionStorage.setItem(STORE_KEY, JSON.stringify(found));
      return found;
    }
    const kept = sessionStorage.getItem(STORE_KEY);
    return kept ? (JSON.parse(kept) as Connection) : null;
  } catch {
    return null;
  }
}

/** Inside Tauri the shell hands over `{url, token}`; in a browser it comes from `?daemon=&token=`. */
export function getConnection(): Promise<Connection> {
  if (!pending) {
    pending = resolveConnection().catch((e: unknown) => {
      pending = null; // let the next call try again (the daemon may have been slow)
      throw e;
    });
  }
  return pending;
}

async function resolveConnection(): Promise<Connection> {
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      return await invoke<Connection>("daemon_info");
    } catch (e) {
      throw downOf(e);
    }
  }
  const found = fromLocation();
  if (!found) throw new DaemonError(0, "bad_request", UNREACHABLE);
  return found;
}

/** Forget the cached connection: a service started again has another port and token. */
export function resetConnection(): void {
  pending = null;
}

async function toError(res: Response): Promise<DaemonError> {
  try {
    const body = (await res.json()) as Partial<ErrorBody>;
    if (body && typeof body.error === "string") {
      return new DaemonError(res.status, body.error, body.reason ?? res.statusText, body.reason_code, body);
    }
  } catch {
    // not a contract body; fall through
  }
  return new DaemonError(res.status, "bad_request", res.statusText || `Request failed (${res.status})`);
}

async function send(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const conn = await getConnection();
  const headers: Record<string, string> = { Authorization: `Bearer ${conn.token}` };
  const init: RequestInit = { method, headers, signal };
  if (body instanceof Blob) {
    // bytes as they are, under their own type: a recording to hear (ADR 0069)
    headers["Content-Type"] = body.type || "application/octet-stream";
    init.body = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(conn.url + path, init);
  } catch (e) {
    if (signal?.aborted) throw e;
    // The next request asks where the service is now. This one is not sent again: a signature or a
    // question must not run twice.
    resetConnection();
    throw new DaemonError(0, "bad_request", UNREACHABLE);
  }
  if (res.status === 401) resetConnection();
  if (!res.ok) throw await toError(res);
  return res;
}

/** JSON in (or a Blob, sent as its bytes), JSON out. An empty body (204) comes back as `undefined`. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await send(method, path, body);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** JSON in, bytes out: audio from the daemon (ADR 0069). A refusal still throws as a DaemonError. */
export async function requestBlob(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Blob> {
  return (await send(method, path, body, signal)).blob();
}

/**
 * Splits a byte stream into NDJSON events. Chunk boundaries fall anywhere, so the unfinished tail
 * of one chunk is held until the next one completes the line.
 */
export function createNdjsonParser<E = TurnEvent>(onEvent: (e: E) => void): {
  push: (chunk: string) => void;
  flush: () => void;
} {
  let tail = "";
  const emit = (line: string) => {
    const text = line.trim();
    if (!text) return;
    try {
      onEvent(JSON.parse(text) as E);
    } catch {
      // A garbled line is dropped; the stream's own done or error event still ends the turn.
    }
  };
  return {
    push(chunk) {
      tail += chunk;
      let nl = tail.indexOf("\n");
      while (nl >= 0) {
        emit(tail.slice(0, nl));
        tail = tail.slice(nl + 1);
        nl = tail.indexOf("\n");
      }
    },
    flush() {
      emit(tail);
      tail = "";
    },
  };
}

/**
 * Any NDJSON route: send the request and hand each event to `onEvent` as it arrives. Resolves when
 * the stream ends; a refusal before the stream starts throws a DaemonError like `request` does.
 */
export async function streamNdjson<E>(
  method: string,
  path: string,
  body: unknown,
  onEvent: (e: E) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await send(method, path, body, signal);
  if (!res.body) throw new DaemonError(0, "bad_request", UNREACHABLE);
  const parser = createNdjsonParser<E>(onEvent);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.flush();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new DaemonError(0, "bad_request", UNREACHABLE);
  }
}

/** POST /run and hand each turn event to `onEvent` as it arrives. Resolves when the stream ends. */
export function streamRun(body: unknown, onEvent: (e: TurnEvent) => void, signal?: AbortSignal): Promise<void> {
  return streamNdjson<TurnEvent>("POST", "/run", body, onEvent, signal);
}

/** A daemon from before a route answers it with a bare 404; one that has it names what it did not find. */
export const isNoRoute = (e: unknown): boolean => e instanceof DaemonError && e.status === 404 && e.error !== "unknown_ref";

export const RECONNECT_MIN_MS = 1000;
export const RECONNECT_MAX_MS = 10000;

/** Next wait after a failed connect: doubles from 1 s up to 10 s. */
export function nextBackoff(ms: number): number {
  return Math.min(RECONNECT_MAX_MS, ms * 2);
}

/** A window's event stream that is not connected: since when, and why when the service is down. */
export interface Link {
  since: number;
  problem: ServiceDown | null;
}

const dropped = new Map<object, Link>();
const kicks = new Set<() => void>();
const linkListeners = new Set<() => void>();
let link: Link | null = null;

function relink(): void {
  const all = [...dropped.values()];
  const since = Math.min(...all.map((l) => l.since));
  const problem = all.find((l) => l.problem)?.problem ?? null;
  if (all.length === 0) link = null;
  else if (!link || link.since !== since || link.problem !== problem) link = { since, problem };
  else return;
  for (const l of linkListeners) l();
}

/** Null while every stream is connected (or none has failed yet). */
export const getLink = (): Link | null => link;

export function onLink(listener: () => void): () => void {
  linkListeners.add(listener);
  return () => linkListeners.delete(listener);
}

/** "Try again" on a stopped service: the shell starts a new one, and the streams look for it at once. */
export async function retryService(): Promise<void> {
  resetConnection();
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("daemon_retry");
  for (const [key, l] of dropped) dropped.set(key, { since: l.since, problem: null });
  relink();
  for (const kick of kicks) kick();
}

const heard = new Set<{ onEvent: (e: AppEvent) => void }>();
let hangUp: (() => void) | null = null;

/** The daemon's events, for as long as it is not undone. Everyone in a window hears one stream: a browser
 *  keeps six connections to an address, and a stream holds one for good. */
export function subscribe(onEvent: (e: AppEvent) => void): () => void {
  const mine = { onEvent };
  heard.add(mine);
  hangUp ??= stream((e) => {
    for (const one of [...heard]) {
      try {
        if (heard.has(one)) one.onEvent(e);
      } catch (problem) {
        console.error("an event was not taken in", e.type, problem); // the others still hear it
      }
    }
  });
  return () => {
    if (!heard.delete(mine) || heard.size) return;
    hangUp?.();
    hangUp = null;
  };
}

/**
 * The one stream, reconnecting with backoff. Each reconnect names the last event heard
 * (`last_event_id`, ADR 0084), so the daemon sends what was missed, or `resync` when it cannot.
 */
function stream(onEvent: (e: AppEvent) => void): () => void {
  let stopped = false;
  let last = "";
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wait = RECONNECT_MIN_MS;
  let again = false;
  const key = {};

  const retry = (problem: ServiceDown | null = null) => {
    if (stopped) return;
    dropped.set(key, { since: dropped.get(key)?.since ?? Date.now(), problem });
    relink();
    timer = setTimeout(connect, wait);
    wait = nextBackoff(wait);
  };

  const connect = () => {
    timer = null;
    getConnection().then(
      (conn) => {
        if (stopped) return;
        const resume = last ? `&last_event_id=${encodeURIComponent(last)}` : "";
        const es = new EventSource(`${conn.url}/events?token=${encodeURIComponent(conn.token)}${resume}`);
        source = es;
        es.onopen = () => {
          wait = RECONNECT_MIN_MS;
          dropped.delete(key);
          relink();
          // With no event heard there is no id to name, and a service started again cannot tell that
          // this window missed anything: read again.
          if (again && !last) onEvent({ type: "resync" });
        };
        es.onmessage = (m: MessageEvent<string>) => {
          if (m.lastEventId) last = m.lastEventId;
          try {
            onEvent(JSON.parse(m.data) as AppEvent);
          } catch {
            // ignore a frame that is not an event
          }
        };
        es.onerror = () => {
          // EventSource retries on its own but never backs off; take over so the wait is ours.
          es.close();
          if (source === es) source = null;
          again = true;
          resetConnection();
          retry();
        };
      },
      (e: unknown) => {
        again = true;
        retry(e instanceof ServiceDown ? e : null);
      },
    );
  };

  const kick = () => {
    if (stopped || !timer) return;
    clearTimeout(timer);
    wait = RECONNECT_MIN_MS;
    connect();
  };
  kicks.add(kick);
  connect();
  return () => {
    stopped = true;
    kicks.delete(kick);
    dropped.delete(key);
    relink();
    if (timer) clearTimeout(timer);
    source?.close();
    source = null;
  };
}
