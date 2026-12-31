// Window helpers for the Tauri shell. Outside Tauri (a plain browser tab, tests)
// every one of them quietly does nothing, so a page never needs to ask where it is running.

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** The shortcut that calls her small window from anywhere on this computer (`src-tauri/src/small.rs`). */
export interface SmallShortcut {
  /** As `KeyboardEvent.code` names the key: "Ctrl+Shift+Space". Null: the person wants none. */
  keys: string | null;
  usual: string;
  /** Another program has it, so it does not open her. */
  taken: boolean;
  /** One that nobody has, when theirs is taken. */
  free: string | null;
}

/** How the shortcut stands; null outside Tauri, where there is none. */
export async function smallShortcut(): Promise<SmallShortcut | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<SmallShortcut>("small_shortcut");
}

/** Another shortcut, or none. Rejects with "taken" or "unfit", and the one before stays. */
export async function chooseSmallShortcut(keys: string | null): Promise<SmallShortcut | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<SmallShortcut>("choose_small_shortcut", { keys });
}

/** What her small window asks the main one to open: something that waits, their talk outside any project, or an item of
 *  Settings. */
export type OpenInMain = { thing: { kind: string; space_id: string; ref: string } } | { talk: true } | { settings: string };

/** Brings the main window to the front at `what`, and puts her small one away. */
export async function openInMain(what: OpenInMain): Promise<void> {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_in_main", { what: JSON.stringify(what) });
}

/** So high is what her small window draws by now. */
export async function smallHeight(height: number): Promise<void> {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("small_height", { height });
}

/** Show her small window, or put it away: the same as the shortcut. */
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

/** What the shell calls a folder that was dropped, and what the page puts beside it (`src-tauri/src/folders.rs`). */
export const DROPPED_EVENT = "athena://dropped";
const DROP_MARK = "athena-folder";
/** How long the shell has to say which folder it was. */
const HEARS_MS = 15_000;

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
