// Produce a single offline file for trying the prototype on a second device.
// The demo's state is deliberately absent. Transfer it separately from Devices.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = path => new URL(path, import.meta.url);
const read = path => readFileSync(here(path),"utf8");
const uri = (name, type) => `data:${type};base64,${readFileSync(here("assets/"+name)).toString("base64")}`;
const media = Object.fromEntries(readdirSync(here("assets/")).filter(f=>f.endsWith(".webp"))
  .map(f=>[f.slice(0,-5),uri(f,"image/webp")]));
const css = read("style.css").replace(/url\(assets\/(outfit-\d+\.woff2)\)/g,
    (_,font)=>`url(${uri(font,"font/woff2")})`);
const script = `globalThis.athenaImages=${JSON.stringify(media)};\n${read("athena.js")}`;
const html = read("index.html")
  .replace("script-src 'self'", "script-src 'unsafe-inline'")
  .replace("font-src 'self'", "font-src data:")
  .replace('<link rel="stylesheet" href="style.css">',()=>`<style>${css}</style>`)
  .replace('<script defer src="athena.js"></script>',"")
  .replace("</body>",()=>`<!-- ${read("assets/outfit-LICENSE.txt")} -->\n<script>${script}</script>\n</body>`);
const out = here("../../../runs/Athena.html");
mkdirSync(new URL(".",out),{recursive:true});
writeFileSync(out,html);
console.log(fileURLToPath(out));
