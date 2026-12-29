// The files a page gave to take away, as the window holds them.

import { useCallback, useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { FileItem, PageTakeBody } from "../../lib/contract";
import { saveFile } from "../settings/parts";

export interface Taking {
  files: FileItem[];
  keep: (file: PageTakeBody) => Promise<void>;
  save: (file: FileItem) => Promise<void>;
  leave: (file: FileItem) => Promise<void>;
}

export function useTaking(space: string): Taking {
  const [files, setFiles] = useState<FileItem[]>([]);
  const read = useCallback(async () => setFiles(await api.takenFromPage(space)), [space]);
  useEffect(() => void read().catch(() => undefined), [read]);
  return {
    files,
    keep: async (file) => {
      const kept = await api.takeFromPage(space, file);
      setFiles((was) => [kept, ...was.filter((f) => f.id !== kept.id)]);
    },
    save: async (file) => saveFile(file.name, await api.takenFile(space, file.id), file.mime),
    leave: async (file) => setFiles(await api.leaveTaken(space, file.id)),
  };
}
