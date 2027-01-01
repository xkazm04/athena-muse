// The windows' content policy (ADR 0121): what a page of ours may load, run and reach. It is written once, in
// src-tauri/tauri.conf.json. Tauri sends it with the built app's pages and only with those, so the dev server
// (vite.config.ts) and the test stage (scripts/stage.mjs) take it from here: what it refuses is refused there
// too, and `scripts/look.mjs` reports it as an error of the page.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const CONF = new URL("../src-tauri/tauri.conf.json", import.meta.url);

/** The policy as it is written: each directive with its sources. */
export const written = () => JSON.parse(readFileSync(CONF, "utf8")).app.security.csp;

/** As the header's one line. */
export const line = (policy) => Object.entries(policy).map(([name, sources]) => [name, ...sources].join(" ")).join("; ");

const with_ = (policy, more) => Object.fromEntries(Object.entries(policy).map(([name, sources]) => [name, [...sources, ...(more[name] ?? [])]]));

/** For a built page: with the hash of each script that stands in it, as Tauri adds them. */
export function builtPolicy(html) {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1].replace(/\r\n?/g, "\n"));
  return line(with_(written(), { "script-src": inline.map((s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`) }));
}

/** For the dev server, whose own scripts and styles stand in the page: a nonce of this start lets them in. */
export const devPolicy = (nonce, more = {}) => line(with_(written(), { "script-src": [`'nonce-${nonce}'`], "style-src": [`'nonce-${nonce}'`], ...more }));

/** The door the shell is for a page in its closed frame (src-tauri/src/pages.rs), on the dev server of a look at the app in a
 *  browser (scripts/look.mjs): a page stands at `design.<ticket>.localhost` of the same port. ATHENA_PAGE_DOOR names the file that
 *  says which service to bring the ticket to; without it there is no door. */
export function pageDoor() {
  return {
    name: "athena-page-door",
    apply: "serve",
    configureServer(server) {
      const door = process.env.ATHENA_PAGE_DOOR;
      if (!door) return;
      server.middlewares.use((req, res, next) => {
        const ticket = /^design\.([0-9a-f]{48})\.localhost(:|$)/.exec(req.headers.host ?? "")?.[1];
        if (!ticket) return next();
        const shut = () => res.writeHead(404, { "content-security-policy": "default-src 'none'; sandbox" }).end();
        if (req.url !== "/") return shut();
        const { url, token } = JSON.parse(readFileSync(door, "utf8"));
        fetch(`${url}/pages/show/${ticket}`, { headers: { Authorization: `Bearer ${token}` } }).then(async (r) => {
          if (!r.ok) return shut();
          const head = Object.fromEntries([...r.headers].filter(([k]) => !["content-length", "server", "date", "connection"].includes(k)));
          res.writeHead(200, head).end(Buffer.from(await r.arrayBuffer()));
        }, shut);
      });
    },
  };
}

/** Vite's part: the dev server's pages carry the policy. A build carries nothing; there it is Tauri's. */
export function contentPolicy() {
  const nonce = randomBytes(16).toString("base64");
  return {
    name: "athena-content-policy",
    apply: "serve",
    config: () => ({ html: { cspNonce: nonce } }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const { pathname } = new URL(req.url ?? "/", "http://window");
        // the windows' pages alone, which stand at the root: the pages for tests below it are no windows, and a
        // worker's file has no policy from Tauri either
        if (/^\/([\w-]+\.html)?$/.test(pathname)) res.setHeader("Content-Security-Policy", devPolicy(nonce, process.env.ATHENA_PAGE_DOOR ? { "frame-src": [`http://*.localhost:${server.config.server.port}`] } : {}));
        next();
      });
    },
  };
}
