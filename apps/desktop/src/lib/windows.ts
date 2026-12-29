// Window helpers for the Tauri shell. Outside Tauri (a plain browser tab, tests)
// every one of them quietly does nothing, so a page never needs to ask where it is running.

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Show or hide her window (same as Ctrl+Shift+Space). */
export async function toggleAthena(): Promise<void> {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_athena");
}

/** Put the window this code runs in away. Her window is hidden, never destroyed. */
export async function hideThisWindow(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().hide();
}

/** Begin dragging the window; call from a pointerdown on the drag handle (her window has no frame). */
export async function startDrag(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().startDragging();
}

/** What the main window's own controls do (ADR 0129). */
export interface WindowFrame {
  minimize(): Promise<void>;
  /** The whole screen, or back to where it was. */
  toggle(): Promise<void>;
  /** The same as the system's cross: a schedule that is on keeps her in the tray (tray.rs). */
  close(): Promise<void>;
  maximized(): Promise<boolean>;
  /** Called whenever its size changes. Resolves to the unlisten. */
  sized(fn: () => void): Promise<() => void>;
}

/** The controls of a window the system draws no frame around; null where it has one, and outside Tauri. */
export async function ownFrame(): Promise<WindowFrame | null> {
  if (!isTauri()) return null;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const here = getCurrentWindow();
  if (await here.isDecorated()) return null;
  return {
    minimize: () => here.minimize(),
    toggle: () => here.toggleMaximize(),
    close: () => here.close(),
    maximized: () => here.isMaximized(),
    sized: (fn) => here.onResized(fn),
  };
}

/** Open a web page in the person's browser. Outside Tauri, a new tab. */
export async function openExternal(url: string): Promise<void> {
  if (!isTauri()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_link", { url });
}

/** The event that tells her window to open the setup conversation (ADR 0017). */
export const SETUP_EVENT = "athena://setup";
/** The main window asks what her window hears, and her window says it, an event at a time. */
export const THERE_EVENT = "athena://there";
export const HEARS_EVENT = "athena://hears";
/** How long a window just made has to start listening. */
const HEARS_MS = 15_000;

/**
 * Shows her window and hands it an event. It is made the first time it is called for (`lib.rs`), so its
 * page may not listen yet: what is handed over waits until her window says it hears that event, which it
 * does when it starts listening and whenever it is asked. Outside Tauri there is no window: `false`.
 */
async function handOver(event: string, payload: object): Promise<boolean> {
  if (!isTauri()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  const { emitTo, listen } = await import("@tauri-apps/api/event");
  let heard = () => {};
  const hears = new Promise<boolean>((done) => (heard = () => done(true)));
  const off = await listen<{ event: string }>(HEARS_EVENT, (e) => e.payload.event === event && heard());
  try {
    await invoke("show_athena");
    await emitTo("athena", THERE_EVENT, {});
    const late = new Promise<boolean>((done) => setTimeout(() => done(false), HEARS_MS));
    if (!(await Promise.race([hears, late]))) throw new Error("Her window did not open in time. Try again.");
    await emitTo("athena", event, payload);
    return true;
  } finally {
    off();
  }
}

/** Her window's side of `handOver`: `fn` for each one, and the word that it is heard. */
async function hear<T>(event: string, fn: (payload: T) => void): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const { emitTo } = await import("@tauri-apps/api/event");
  const here = getCurrentWindow();
  const say = () => void emitTo("main", HEARS_EVENT, { event });
  const offs = [await here.listen<T>(event, (e) => fn(e.payload)), await here.listen(THERE_EVENT, say)];
  say();
  return () => offs.forEach((off) => off());
}

/** Show her window and tell it to open the setup conversation, where she speaks first. */
export const startSetupInAthena = (): Promise<boolean> => handOver(SETUP_EVENT, {});

/** Her window's side: called when the person pressed "Set up with Athena". Resolves to the unlisten. */
export const onSetupStart = (fn: () => void): Promise<() => void> => hear(SETUP_EVENT, fn);

/** What the shell calls a folder that was dropped, and what the page puts beside it (`src-tauri/src/folders.rs`). */
export const DROPPED_EVENT = "athena://dropped";
const DROP_MARK = "athena-folder";

/** The system's dialog for one folder; null when it was closed, and outside Tauri. */
export async function pickFolder(title: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("pick_folder", { title });
}

interface Webview {
  postMessageWithAdditionalObjects?: (message: unknown, objects: ArrayLike<unknown>) => void;
}
const webview = (): Webview | undefined => (window as { chrome?: { webview?: Webview } }).chrome?.webview;

/** Whether a folder let go of over the window can be told from its name: only the shell on Windows can. */
export const takesDrops = (): boolean => isTauri() && !!webview()?.postMessageWithAdditionalObjects;

/** The path of the folder among what was dropped; null when there is none. The page itself is told only its name. */
export async function droppedFolder(files: FileList): Promise<string | null> {
  const view = webview();
  if (!isTauri() || !view?.postMessageWithAdditionalObjects) return null;
  const { listen } = await import("@tauri-apps/api/event");
  let heard: (path: string | null) => void = () => {};
  const answer = new Promise<string | null>((done) => (heard = done));
  const late = setTimeout(() => heard(null), HEARS_MS);
  const off = await listen<string | null>(DROPPED_EVENT, (e) => heard(e.payload));
  try {
    view.postMessageWithAdditionalObjects(DROP_MARK, files);
    return await answer;
  } finally {
    clearTimeout(late);
    off();
  }
}
