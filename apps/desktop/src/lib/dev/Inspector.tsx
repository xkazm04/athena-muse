// Inspect mode (ADR 0065): the overlay each window mounts when the dev server runs with
// vite.inspect.config.mjs. Press `;` then `i` to arm it, and Esc to leave. While armed, hovering
// outlines what a right-click copies, and left clicks still reach the app:
//   right-click        the file that used the element (past shared parts), as `path:line`
//   Alt+right-click    the element itself, often inside a shared part
//   Shift+right-click  the same, with the element named: `path:line <button> "Send"`
//   a row of the panel copies that file.
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { typingIn } from "../../ui/keys";
import { ATTR, callSite, chainOf, distinct, reference, type Loc } from "./locate";

const Z = 2147483646;
/** How long after `;` an `i` still arms. */
export const CHORD_MS = 1500;
const OWN = "data-inspector";

interface Hover {
  chain: Loc[];
  site: number;
  pointer: DOMRect;
  target: DOMRect;
}

interface Copied {
  text: string;
  ok: boolean;
}

/** Puts `text` on the clipboard; false when neither the clipboard nor the copy command took it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

const ownPart = (t: EventTarget | null) => t instanceof Element && t.closest(`[${OWN}]`) !== null;

export function Inspector() {
  const [armed, setArmed] = useState(false);
  const [hover, setHover] = useState<Hover | null>(null);
  const [copied, setCopied] = useState<Copied | null>(null);
  const chord = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const copy = useCallback(async (text: string) => {
    const ok = await copyText(text);
    setCopied({ text, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2400);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Captured on the window, so the chord's `i` never reaches the app's own keys (the stage inks on `i`).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && armed) {
        e.stopPropagation();
        setArmed(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return;
      if (e.key === ";") {
        chord.current = Date.now();
        return;
      }
      if ((e.key === "i" || e.key === "I") && Date.now() - chord.current < CHORD_MS) {
        chord.current = 0;
        e.preventDefault();
        e.stopPropagation();
        setArmed((a) => !a);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [armed]);

  useEffect(() => {
    if (!armed) return;
    const cursor = document.body.style.cursor;
    document.body.style.cursor = "crosshair";
    const onMove = (e: MouseEvent) => {
      if (ownPart(e.target)) return; // keep the last outline while over the panel
      const chain = chainOf(e.target as Element | null);
      const first = chain[0];
      if (!first) {
        setHover(null);
        return;
      }
      const site = callSite(chain);
      const target = (chain[site] ?? first).el.getBoundingClientRect();
      setHover({ chain, site, pointer: first.el.getBoundingClientRect(), target });
    };
    const onMenu = (e: MouseEvent) => {
      if (ownPart(e.target)) return;
      const chain = chainOf(e.target as Element | null);
      const first = chain[0];
      if (!first) return;
      e.preventDefault();
      e.stopPropagation();
      const pick = e.altKey ? first : (chain[callSite(chain)] ?? first);
      void copy(reference(pick, e.target as Element, e.shiftKey));
    };
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("contextmenu", onMenu, true);
    return () => {
      document.body.style.cursor = cursor;
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("contextmenu", onMenu, true);
      setHover(null);
    };
  }, [armed, copy]);

  if (!armed) return null;

  const mapped = document.querySelector(`[${ATTR}]`) !== null;
  const rows = hover ? distinct(hover.chain) : [];
  const siteRef = hover ? (hover.chain[hover.site] ?? hover.chain[0])?.ref : undefined;

  return (
    <div {...{ [OWN]: "" }} style={{ position: "fixed", inset: 0, zIndex: Z, pointerEvents: "none" }}>
      {hover && hover.site !== 0 && <Box rect={hover.pointer} dashed />}
      {hover && <Box rect={hover.target} />}
      {hover && siteRef && <Label rect={hover.pointer} text={siteRef} />}
      <div role="status" aria-label="Inspector" style={panel}>
        <div style={{ fontWeight: 600 }}>Inspect</div>
        <div style={dim}>Right-click copies the file · Alt: the element itself · Shift: with its name · Esc leaves</div>
        {!mapped && (
          <div style={{ color: "#ffb4a2" }}>No element carries its source. Start with pnpm app:inspect (or dev:inspect).</div>
        )}
        {rows.map((r, i) => (
          <button
            key={`${i}-${r.ref}`}
            type="button"
            onClick={() => void copy(r.ref)}
            style={{ ...row, color: r.ref === siteRef ? "#8be9fd" : "#e6e6e6" }}
            title="Copy this file"
          >
            {r.ref}
          </button>
        ))}
        {copied && (
          <div style={{ color: copied.ok ? "#a6e3a1" : "#ffb4a2" }}>
            {copied.ok ? `Copied ${copied.text}` : `Could not copy; select it: ${copied.text}`}
          </div>
        )}
      </div>
    </div>
  );
}

function Box({ rect, dashed = false }: { rect: DOMRect; dashed?: boolean }) {
  return (
    <div
      style={{
        position: "fixed",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        outline: dashed ? "1px dashed #ff79c6" : "2px solid #8be9fd",
        background: dashed ? "transparent" : "rgba(139, 233, 253, 0.08)",
      }}
    />
  );
}

function Label({ rect, text }: { rect: DOMRect; text: string }) {
  const top = rect.top > 24 ? rect.top - 22 : rect.bottom + 4;
  return <div style={{ ...tag, left: Math.max(4, rect.left), top }}>{text}</div>;
}

const font = "12px ui-monospace, SFMono-Regular, Consolas, monospace";
const panel = {
  position: "fixed",
  left: 12,
  bottom: 12,
  maxWidth: 560,
  display: "flex",
  flexDirection: "column",
  gap: 4,
  padding: "8px 10px",
  borderRadius: 6,
  background: "rgba(16, 18, 24, 0.92)",
  color: "#e6e6e6",
  font,
  pointerEvents: "auto",
} as const;
const dim = { color: "#9aa0a6" } as const;
const row = {
  all: "unset",
  cursor: "pointer",
  font,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;
const tag = {
  position: "fixed",
  padding: "2px 6px",
  borderRadius: 4,
  background: "#8be9fd",
  color: "#101218",
  font,
  whiteSpace: "nowrap",
} as const;

/** Mounts the inspector once, in its own root beside the window's app. */
export function mountInspector(): void {
  if (document.getElementById("athena-inspector")) return;
  const host = document.createElement("div");
  host.id = "athena-inspector";
  document.body.appendChild(host);
  createRoot(host).render(<Inspector />);
  console.info("Athena inspect mode: press ; then i, then right-click an element to copy its source.");
}
