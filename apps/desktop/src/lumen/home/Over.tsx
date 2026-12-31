// What is pulled open over Home from her line: everything she did, and everything the two of them said. The keyboard goes
// into it and back to where it was, and Escape closes it.

import "./did.css";
import { type ReactNode, useEffect, useRef } from "react";
import { t } from "../locale/t";
import { typingIn } from "../../ui/keys";

export function Over({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || typingIn(e.target)) return;
      if (box.current?.querySelector('[role="dialog"]')) return; // what is open in it closes first
      e.preventDefault();
      close.current();
    };
    addEventListener("keydown", down);
    return () => {
      removeEventListener("keydown", down);
      // to where it was, if the person did not take it elsewhere meanwhile
      if (!document.activeElement || document.activeElement === document.body) from?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <section ref={box} className="lm-didall" tabIndex={-1} role="dialog" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>
          {t("home.deeds.back")}
        </button>
      </header>
      {children}
    </section>
  );
}
