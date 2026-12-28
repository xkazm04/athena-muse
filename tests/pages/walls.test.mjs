// The page that tries the walls at every start (src/athena/pages/frame/walls.js): with every header in its place nothing
// arrives, and with one of them gone it says so, or a green result would prove nothing. In a real browser, against two
// ports of this test. The app itself is tried by scripts/frame.mjs.
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { after, before, test } from "node:test";
import { createServer } from "node:http";
import { Page, endAll, sleep, startBrowser } from "../../scripts/stage.mjs";
import { openHost, serveHost, startPage, throwaway } from "../../scripts/frame_stage.mjs";

let host, d, w, web, calls, came = [], gone = null;
before(async () => {
  host = await serveHost(() => d, (head) => Object.fromEntries(Object.entries(head).filter(([k]) => k !== gone)));
  d = await startPage({ origin: host.origin });
  web = createServer((q, r) => (came.push(q.url), r.end("outside")));
  web.on("connection", () => came.push("a connection"));
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  calls = createSocket("udp4").on("message", () => came.push("a call"));
  await new Promise((done) => calls.bind(0, "127.0.0.1", done));
  w = await openHost(await startBrowser(throwaway("edge")), Page, host);
});
after(async () => {
  await w?.close();
  host?.close();
  web?.close();
  calls?.close();
  endAll();
});
const tryIt = async (without) => {
  [came, gone] = [[], without];
  await w.page.eval(`show(${JSON.stringify(host.at(`walls-${web.address().port}-${calls.address().port}`))})`);
  await w.page.until(`of("tried").length`);
  await sleep(1500);
  return [(await w.heard("tried"))[0], new Set(came)];
};

test("with every wall in its place nothing arrives, and every way was really tried", async () => {
  const [said, arrived] = await tryIt(null);
  assert.deepEqual([...arrived], []);
  assert.deepEqual(said.ways, ["asks for a file", "connects early", "calls", "asks for the key of the service", "goes there itself"]);
});
test("without the list of connections a call and the page itself get out, and it is heard", async () => {
  const [, arrived] = await tryIt("connection-allowlist");
  assert.ok(arrived.has("a call"), [...arrived].join());
  assert.ok(arrived.has("/goes-there-itself"), [...arrived].join());
});
test("without the policy a picture is held by the list alone", async () => {
  const [, arrived] = await tryIt("content-security-policy");
  assert.deepEqual([...arrived].filter((x) => x.startsWith("/")), []);
});
