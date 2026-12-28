// Window helpers for the Tauri shell. Outside Tauri (a plain browser tab, the preview page, tests)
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

/** What the main window's own controls do (ADR 0124). */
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
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

/** The event that carries the surface's ask to her window (ADR 0016). */
export const ASK_EVENT = "athena://ask";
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

/**
 * Hand words to her window, the way "Talk to Athena" opens it: her window is shown and focused, and
 * she takes the words as the person's next turn. `false` outside the app.
 */
export const handToAthena = (text: string): Promise<boolean> => handOver(ASK_EVENT, { text });

/** Her window's side: called with the words the surface handed over. Resolves to the unlisten. */
export const onHanded = (fn: (text: string) => void): Promise<() => void> => hear<{ text: string }>(ASK_EVENT, (p) => fn(p.text));

/** Show her window and tell it to open the setup conversation, where she speaks first. */
export const startSetupInAthena = (): Promise<boolean> => handOver(SETUP_EVENT, {});

/** Her window's side: called when the person pressed "Set up with Athena". Resolves to the unlisten. */
export const onSetupStart = (fn: () => void): Promise<() => void> => hear(SETUP_EVENT, fn);
