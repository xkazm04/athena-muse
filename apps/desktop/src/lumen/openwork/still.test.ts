// The still picture of a page of an earlier version: what it needs is in it, and nothing that runs or
// reaches out is.
import { describe, expect, it, vi } from "vitest";
import type { VersionFile, VersionFileText } from "../../lib/contract";
import { inside, stillOf } from "./still";

const PAGE = `<!doctype html><html><head><title>Ideas</title><meta http-equiv="refresh" content="0;url=https://example.com">
<link rel="stylesheet" href="css/site.css"><link rel="stylesheet" href="https://example.com/far.css"></head>
<body onload="go()" @click="x"><!-- a -- b --><h1>Six & more</h1><img src="a.png" srcset="https://example.com/b.png 2x"><img src="https://example.com/c.png">
<script>document.body.textContent = "ran"</script><iframe src="https://example.com"></iframe></body></html>`;
const held: Record<string, VersionFileText> = {
  "css/site.css": { path: "css/site.css", text: `@import "https://example.com/x.css"; h1 { background: url(../a.png); } p > b { background: url("https://example.com/y.png") }` },
  "a.png": { path: "a.png", data: "data:image/png;base64,AAAA" },
};
const files: VersionFile[] = Object.keys(held).map((path) => ({ path, kind: "other", size: 1 }));

describe("a page as a still picture", () => {
  it("holds its styles and pictures, and nothing that runs or reaches out", async () => {
    const read = vi.fn(async (path: string) => held[path]!);
    const src = await stillOf("index.html", PAGE, files, read);
    expect(src.startsWith("data:image/svg+xml;")).toBe(true);
    const svg = decodeURIComponent(src.slice(src.indexOf(",") + 1));
    expect(new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")).toBeNull();
    expect(svg).toContain("Six &amp; more");
    expect(svg).toContain("data:image/png;base64,AAAA");
    expect(svg).not.toMatch(/example\.com|<script|<iframe|onload|@click|@import|srcset/);
    expect(read.mock.calls.map(([p]) => p).sort()).toEqual(["a.png", "a.png", "css/site.css"]);
  });

  it("finds a file as the page names it, and none outside the folder", () => {
    expect(inside("sub/page.html", "../a%20b.png?v=2")).toBe("a b.png");
    expect(inside("sub/page.html", "/top.css")).toBe("top.css");
    for (const far of ["../../secret", "https://example.com/a", "//example.com/a", "data:x", "#top"]) expect(inside("sub/page.html", far)).toBeNull();
  });
});
