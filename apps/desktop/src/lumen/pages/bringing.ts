// What the person brings into the project on the stage: what is on its way, what was not kept and why, what is
// being left out and can still stay, and which file is open and where. Outside React, so that a file goes on
// coming in, or goes, when the panel is closed.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { FileItem } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { usePop } from "../shell/state";

/** How long a file that is being left out can still stay. */
export const UNDO_MS = 8000;

export interface Coming {
  key: number;
  space: string;
  name: string;
  /** Why it was not kept; omitted while it is on its way. */
  why?: string;
}

interface Bringing {
  coming: Coming[];
  /** The files being left out: until the time runs out they stay whole. */
  leaving: Record<string, number>;
  /** The file that is open, and the place in it a line of the project came from. */
  open: { file: string; at?: string } | null;
  /** Moves when a project's files changed here. */
  rev: number;
}

export const useBringing = create<Bringing>()(() => ({ coming: [], leaving: {}, open: null, rev: 0 }));

const changed = () => useBringing.setState((s) => ({ rev: s.rev + 1 }));
let last = 0;

export const openFiles = () => usePop.setState({ open: "files" });

/** Opens a file, at the place a line of the project came from (`OwnSource.at`) when it is known. */
export function showFile(file: string, at?: string): void {
  useBringing.setState({ open: { file, at } });
  openFiles();
}

export const forget = (key: number) => useBringing.setState((s) => ({ coming: s.coming.filter((c) => c.key !== key) }));

/** One file into the project, said at once and again when it is kept or not. */
export async function bring(space: string, file: File): Promise<FileItem> {
  const key = ++last;
  useBringing.setState((s) => ({ coming: [...s.coming, { key, space, name: file.name }] }));
  try {
    const kept = await api.bringFile(space, file.name, file);
    forget(key);
    changed();
    return kept;
  } catch (e) {
    const why = reasonOf(e, t("bring.refused"));
    useBringing.setState((s) => ({ coming: s.coming.map((c) => (c.key === key ? { ...c, why } : c)) }));
    throw e;
  }
}

/** Several, one after the other, with the panel open on them. Never rejects: each says on its line what came of it. */
export async function bringAll(space: string, files: File[], folders = 0): Promise<void> {
  if (folders)
    useBringing.setState((s) => ({ coming: [...s.coming, { key: ++last, space, name: t("bring.folder"), why: t("bring.folder.why") }] }));
  if (!files.length && !folders) return;
  useBringing.setState({ open: null });
  openFiles();
  for (const file of files) await bring(space, file).catch(() => undefined);
}

const timers = new Map<string, { timer: ReturnType<typeof setTimeout>; settle: () => void }>();

/** Leaves a file out, with everything made from it, once it could have been kept; resolves then, or when it stays. */
export function leaveOut(space: string, file: FileItem): Promise<void> {
  return new Promise((resolve) => {
    const settle = () => {
      timers.delete(file.id);
      useBringing.setState((s) => ({ leaving: Object.fromEntries(Object.entries(s.leaving).filter(([id]) => id !== file.id)) }));
      resolve();
    };
    const go = () =>
      void api.leaveFileOut(space, file.id).then(
        () => {
          changed();
          settle();
        },
        (e: unknown) => {
          useBringing.setState((s) => ({ coming: [...s.coming, { key: ++last, space, name: file.name, why: reasonOf(e, t("bring.leave.refused")) }] }));
          settle();
        },
      );
    timers.set(file.id, { timer: setTimeout(go, UNDO_MS), settle });
    useBringing.setState((s) => ({ leaving: { ...s.leaving, [file.id]: Date.now() } }));
  });
}

/** It stays after all: nothing was taken away yet. */
export function keepIt(id: string): void {
  const going = timers.get(id);
  if (!going) return;
  clearTimeout(going.timer);
  going.settle();
}

/** What a drop or the clipboard holds: its files, and how many folders, which cannot be read as one. */
export function filesOf(data: DataTransfer): { files: File[]; folders: number } {
  const files: File[] = [];
  let folders = 0;
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file") continue;
    if (item.webkitGetAsEntry?.()?.isDirectory) folders++;
    else {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files.length || folders ? { files, folders } : { files: Array.from(data.files ?? []), folders: 0 };
}
