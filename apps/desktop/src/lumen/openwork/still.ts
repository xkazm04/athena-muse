// A page of an earlier version as a still picture: its markup, its styles and its own pictures inside an
// SVG that is drawn as an image. An image runs no script and fetches nothing, so looking at a page an agent
// wrote can do nothing; what its program would draw is therefore not in it, and the look says so.

import type { VersionFile, VersionFileText } from "../../lib/contract";

/** The window it is drawn for, in px: its top stands in the picture. */
export const STILL_WIDTH = 1280;
export const STILL_HEIGHT = 1600;
/** How many of its own files one picture reads. */
const PARTS_MAX = 24;

const GONE = "script, noscript, iframe, object, embed, base, meta, template, video, audio";

/** `name` as the page at `from` means it, inside the folder; null for one that is elsewhere. */
export function inside(from: string, name: string): string | null {
  const bare = name.split(/[?#]/)[0] ?? "";
  if (!bare || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(bare)) return null;
  const out = bare.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of bare.split("/")) {
    if (part === "..") {
      if (out.pop() === undefined) return null;
    } else if (part && part !== ".") out.push(part);
  }
  try {
    return decodeURIComponent(out.join("/"));
  } catch {
    return null;
  }
}

/** The page at `at` as the address of a picture; `read` gives a file of the same version. */
export async function stillOf(at: string, text: string, files: readonly VersionFile[], read: (path: string) => Promise<VersionFileText>): Promise<string> {
  const page = new DOMParser().parseFromString(text, "text/html");
  const there = new Set(files.map((f) => f.path));
  let left = PARTS_MAX;
  const part = async (from: string, name: string | null): Promise<VersionFileText | null> => {
    const path = name === null ? null : inside(from, name);
    if (path === null || !there.has(path) || left-- <= 0) return null;
    return read(path).catch(() => null);
  };
  const styled = async (from: string, css: string): Promise<string> => {
    let out = css.replace(/@import[^;]*;/gi, "");
    for (const [whole, , name] of [...out.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi)]) {
      if (name!.startsWith("data:")) continue;
      const found = await part(from, name!);
      out = out.replace(whole, () => (found?.data ? `url("${found.data}")` : "none"));
    }
    return out;
  };

  for (const link of page.querySelectorAll<HTMLLinkElement>("link")) {
    const found = link.relList.contains("stylesheet") ? await part(at, link.getAttribute("href")) : null;
    const style = page.createElement("style");
    if (found?.text) style.textContent = await styled(inside(at, link.getAttribute("href")!)!, found.text);
    link.replaceWith(style);
  }
  for (const style of page.querySelectorAll("style")) style.textContent = await styled(at, style.textContent ?? "");
  for (const img of page.querySelectorAll("img")) {
    const src = img.getAttribute("src");
    if (src?.startsWith("data:")) continue;
    const found = await part(at, src);
    if (found?.data) img.setAttribute("src", found.data);
    else img.removeAttribute("src");
    img.removeAttribute("srcset");
  }
  page.querySelectorAll(GONE).forEach((el) => el.remove());
  const notes = page.createTreeWalker(page, NodeFilter.SHOW_COMMENT);
  const words: Node[] = [];
  while (notes.nextNode()) words.push(notes.currentNode);
  words.forEach((n) => n.parentNode?.removeChild(n)); // "--" in one breaks the XML
  for (const el of page.querySelectorAll("*"))
    for (const { name } of [...el.attributes]) if (!/^[a-z_][\w.-]*$/i.test(name) || /^on/i.test(name)) el.removeAttribute(name);

  const base = page.createElement("style");
  base.textContent = `body{display:flow-root;min-height:${STILL_HEIGHT}px;box-sizing:border-box}`;
  page.head.prepend(base);
  // eslint-disable-next-line no-control-regex -- signs XML does not know at all
  const html = new XMLSerializer().serializeToString(page.documentElement).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${STILL_WIDTH}" height="${STILL_HEIGHT}"><rect width="100%" height="100%" fill="white"/><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
