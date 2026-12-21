// Builds self-contained copies in runs/: Athena-Lumen.html (the prototype), Athena-Next.html
// (the landing page with the project and phase matrix), Athena-Golden.html (the 50 golden paths)
// and Athena-Framework.html (FRAMEWORK.md as plain text). Node only. Run from the repository root.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../../../runs");
mkdirSync(out, { recursive: true });
const MIME = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const cache = new Map();
function dataUri(file) {
  if (!cache.has(file)) cache.set(file, `data:${MIME[extname(file)]};base64,${readFileSync(file).toString("base64")}`);
  return cache.get(file);
}
// Replace relative asset paths (images, fonts) found in text with data URIs, resolved from baseDir.
function inlineAssets(text, baseDir) {
  return text.replace(/((?:\.\.?\/)+[\w./-]+?\.(?:webp|png|jpg|woff2))/g, (m) => {
    const f = resolve(baseDir, m);
    return existsSync(f) ? dataUri(f) : m;
  });
}
const safeScript = s => s.replace(/<\/script/gi, "<\\/script");
function pack(htmlFile, rewrite = s => s) {
  const dir = dirname(htmlFile);
  let html = readFileSync(htmlFile, "utf8");
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) => {
    const f = resolve(dir, href);
    return `<style>\n${inlineAssets(readFileSync(f, "utf8"), dirname(f))}\n</style>`;
  });
  html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
    const f = resolve(dir, src);
    return `<script>\n${safeScript(inlineAssets(readFileSync(f, "utf8"), dir))}\n</script>`;
  });
  return rewrite(html);
}
const links = s => s
  .replaceAll("lumen/index.html", "Athena-Lumen.html")
  .replaceAll("golden/index.html", "Athena-Golden.html")
  .replaceAll(/href="(?:\.\.\/)?FRAMEWORK\.md/g, 'href="Athena-Framework.html')
  .replaceAll('href="index.html"', 'href="Athena-Next.html"')
  .replaceAll("../index.html", "Athena-Next.html");
const files = {
  "Athena-Lumen.html": pack(join(here, "lumen/index.html"), links),
  "Athena-Next.html": pack(join(here, "index.html"), links),
  "Athena-Golden.html": pack(join(here, "golden/index.html"), links),
  "Athena-Framework.html": framework(),
};
// The framework is Markdown; the portable copy shows it as readable plain text.
function framework() {
  const esc = t => t.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const md = readFileSync(join(here, "FRAMEWORK.md"), "utf8");
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Athena · Framework</title>
<style>body{margin:0;background:#05060a;color:#dfe3ec}pre{max-width:980px;margin:0 auto;padding:48px 32px 80px;font:14px/1.6 ui-monospace,Consolas,monospace;white-space:pre-wrap}a{color:#5be7ff}</style>
</head><body><pre><a href="Athena-Next.html">← Athena next</a>\n\n${esc(md)}</pre></body></html>\n`;
}
for (const [name, html] of Object.entries(files)) {
  writeFileSync(join(out, name), html);
  console.log(`runs/${name}  ${(html.length / 1e6).toFixed(1)} MB`);
}
