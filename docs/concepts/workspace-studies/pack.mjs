// Produce portable, self-contained files. Either file can switch designs.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = path => new URL(path,import.meta.url);
const read = path => readFileSync(here(path),"utf8");
const encoded = path => readFileSync(here(path)).toString("base64");
const dirs=["assets/","../universal-ui/assets/"];
const images=Object.fromEntries(dirs.flatMap(dir=>readdirSync(here(dir))
  .filter(name=>name.endsWith(".webp")).map(name=>[name.slice(0,-5),encoded(dir+name)])));
const css=read("studies.css").replace(/url\(([^)]+\.woff2)\)/g,(_,path)=>`url(data:font/woff2;base64,${encoded(path)})`);
const loader=`globalThis.athenaImages=Object.fromEntries(Object.entries(${JSON.stringify(images)}).map(([name,data])=>
  [name,URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:"image/webp"}))]));`;
const source=["map","records","views","workspace"].map(name=>read(name+".js")).join("\n");
const html=read("index.html")
  .replace("script-src 'self'","script-src 'unsafe-inline'")
  .replace("img-src 'self' data:","img-src blob: data:")
  .replace('<link rel="stylesheet" href="studies.css">',()=>`<style>${css}</style>`)
  .replace(/<script defer src="[^"]+"><\/script>/g,"")
  .replace("</body>",()=>`<!-- ${read(dirs[1]+"outfit-LICENSE.txt")} -->\n<script>${loader}\n${source}</script>\n</body>`);
for(const [name,entry] of [["Flow","flow/relay"],["Depth","depth/art"]]){
  const out=here("../../../runs/Athena-"+name+".html");
  mkdirSync(new URL(".",out),{recursive:true});
  writeFileSync(out,html.replace("<body ",`<body data-entry="${entry}" `));
  console.log(fileURLToPath(out));
}
