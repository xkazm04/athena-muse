// The drawing words, copied for another program (ADR 0192), and for a moment the word that they were.

import { useCallback, useEffect, useState } from "react";

const STAYS_MS = 2400;

export function useCopied(): [copied: boolean, copy: (words: string) => void] {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!n) return;
    const gone = setTimeout(() => setN(0), STAYS_MS);
    return () => clearTimeout(gone);
  }, [n]);
  const copy = useCallback((words: string) => {
    void navigator.clipboard.writeText(words).then(
      () => setN((v) => v + 1),
      () => undefined,
    );
  }, []);
  return [n > 0, copy];
}
