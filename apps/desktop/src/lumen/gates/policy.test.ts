// @vitest-environment node
// The windows' content policy (ADR 0121, src-tauri/tauri.conf.json). It is only worth what it leaves out, so
// widening it is a decision this test asks to be written down here as well. What the policy refuses would be
// refused in a build alone and often without a word, so the sources are held to it too.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { builtPolicy, devPolicy, written } from "../../../scripts/policy.mjs";

const at = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const read = (p: string) => readFileSync(at(p), "utf8");
const policy = written();

describe("what the policy lets in", () => {
  it("starts from nothing, and runs only the app's own scripts and styles", () => {
    expect(policy["default-src"]).toEqual(["'none'"]);
    for (const name of ["script-src", "style-src", "worker-src", "font-src"]) expect(policy[name], name).toEqual(["'self'"]);
    for (const name of ["object-src", "base-uri", "form-action", "frame-ancestors"]) expect(policy[name], name).toEqual(["'none'"]);
  });

  it("reaches this computer's own service and the shell, and no site", () => {
    expect(policy["connect-src"]).toEqual(["'self'", "ipc:", "http://ipc.localhost", "http://127.0.0.1:*"]);
    expect(read("src-tauri/src/daemon.rs")).toContain('format!("http://127.0.0.1:{}"');
    const outside = Object.values(policy).flat().filter((s) => /^https?:|^\*|^wss?:/.test(s) && !/\/\/(127\.0\.0\.1|ipc\.localhost|\*\.localhost)(?=[:/]|$)/.test(s));
    expect(outside).toEqual([]);
  });

  // ADR 0170: a page she wrote for a project, each at an address of its own that a ticket opens once. The name of the
  // host cannot be narrower: a policy takes a star only as the whole first name, and Windows' protocol is an http address.
  it("holds one kind of frame: a page of hers, at an address of this computer that the shell answers", () => {
    expect(policy["frame-src"]).toEqual(["http://*.localhost", "design:"]);
    expect(read("src-tauri/src/pages.rs")).toContain('pub const SCHEME: &str = "design"');
    expect(read("src/lumen/pages/frame/Frame.tsx")).toContain('sandbox="allow-scripts"\n'); // one word more and it has the shell's commands
  });

  it("is sent with the hash of the script that stands in the page, however its lines end", () => {
    const html = read("index.html").replace(/\r\n/g, "\n");
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    const hash = `'sha256-${createHash("sha256").update(script).digest("base64")}'`;
    expect(builtPolicy(html)).toContain(`script-src 'self' ${hash};`);
    expect(builtPolicy(html.replace(/\n/g, "\r\n"))).toBe(builtPolicy(html));
  });

  it("is the same on the dev server but for one nonce", () => {
    const dev = devPolicy("abc");
    expect(dev.replaceAll(" 'nonce-abc'", "")).toBe(builtPolicy(""));
    expect(dev.match(/nonce-abc/g)).toHaveLength(2);
  });
});

describe("what the sources may not do", () => {
  const files = readdirSync(at("src"), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.|testing[\\/]/.test(f))
    .map((f) => [f.replaceAll("\\", "/"), readFileSync(at(`src/${f}`), "utf8")] as const);

  it("makes no script out of text, and writes no style into markup", () => {
    expect(files.length).toBeGreaterThan(300); // a reader that finds nothing proves nothing
    const refused = /new Function\(|\beval\(|text\/javascript|createElement\(["']style["']\)|<style[\s>]|\sstyle=["']/;
    // a page of an earlier version is drawn as an image, a document of its own that the window never holds
    expect(files.filter(([, text]) => refused.test(text)).map(([f]) => f)).toEqual(["lumen/openwork/still.ts"]);
  });

  it("gives each microphone helper to the browser as a file, under the name it is asked for", () => {
    for (const [owner, helper] of [["lumen/meeting/live/mic.ts", "ears.worklet.js"], ["lumen/voice/recorder.ts", "tap.worklet.js"]] as const) {
      const text = read(`src/${owner}`);
      expect(text).toContain(`from "./${helper}?url&no-inline"`); // inlined it would be an address of its own text, refused
      const name = /new AudioWorkletNode\(\w+, "([\w-]+)"/.exec(text)![1];
      expect(read(`src/${owner.slice(0, owner.lastIndexOf("/"))}/${helper}`)).toContain(`registerProcessor("${name}"`);
    }
  });
});
