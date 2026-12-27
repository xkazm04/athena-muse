// The bench page of her voice and her ears, on the app's own dev server.
//
//   LIVE_FILES=<folder> PORT=1432 node bench/meeting-live/serve.mjs      (in apps/desktop)
//
// LIVE_FILES holds `ears/` and `voice/` with the files the daemon keeps, under the daemon's names. They are
// served at /live-files, so that the page can be tried without a daemon: /bench/meeting-live.html?files=/live-files

import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "vite";

const DESKTOP = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const TYPES = { ".wasm": "application/wasm", ".json": "application/json", ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".woff2": "font/woff2" };

/** Serves a folder at an address of the dev server. */
const folder = (at, dir) => ({
  name: `folder ${at}`,
  configureServer(server) {
    server.middlewares.use(at, (req, res, next) => {
      const file = join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
      if (!file.startsWith(resolve(dir)) || !existsSync(file) || !statSync(file).isFile()) return next();
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "content-length": statSync(file).size, "cache-control": "no-store" });
      createReadStream(file).pipe(res);
    });
  },
});

/** `also`: more folders to serve, by address. */
export async function serve(port, files, also = {}) {
  const folders = Object.entries({ ...(files ? { "/live-files": files } : {}), ...also });
  const server = await createServer({
    root: DESKTOP,
    configFile: join(DESKTOP, "vite.config.ts"),
    logLevel: "warn",
    server: { port, strictPort: true, hmr: false, watch: null },
    plugins: folders.map(([at, dir]) => folder(at, resolve(dir))),
  });
  await server.listen();
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 1432);
  await serve(port, process.env.LIVE_FILES);
  console.log(`http://localhost:${port}/bench/meeting-live.html${process.env.LIVE_FILES ? "?files=/live-files" : ""}`);
}
