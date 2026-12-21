// @vitest-environment node
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoPath, stamp } from "../../../scripts/inspect/source-loc.mjs";

const repo = join("repo");
const own = join(repo, "apps", "desktop", "src", "main", "Card.tsx");

const SOURCE = `import { Seal } from "../theme";
export function Card({ title }: { title: string }) {
  return (
    <section className="card">
      <Seal />
      <h2 data-loc="kept">{title}</h2>
      <button type="button">Sign</button>
    </section>
  );
}
`;

describe("the inspect pass", () => {
  it("stamps each host element with its path from the repo root, line and column", async () => {
    const out = await stamp(SOURCE, own, repo);
    expect(out?.code).toContain('data-loc="apps/desktop/src/main/Card.tsx:4:5"');
    expect(out?.code).toContain('data-loc="apps/desktop/src/main/Card.tsx:7:7"');
  });

  it("leaves components and an element already stamped as they are", async () => {
    const code = (await stamp(SOURCE, own, repo))?.code ?? "";
    expect(code).toMatch(/<Seal \/>/);
    expect(code).toContain('data-loc="kept"');
    expect(code.match(/data-loc=/g)).toHaveLength(3);
  });

  it("keeps the TypeScript for the React plugin to compile", async () => {
    const code = (await stamp(SOURCE, own, repo))?.code ?? "";
    expect(code).toMatch(/title:\s*string/);
  });

  it("stamps only the app's own source", async () => {
    expect(await stamp(SOURCE, join(repo, "node_modules", "x", "Card.tsx"), repo)).toBeNull();
    expect(await stamp(SOURCE, join(repo, "apps", "desktop", "scripts", "Card.tsx"), repo)).toBeNull();
    expect(await stamp("export const n = 1;", own, repo)).toBeNull();
  });

  it("reads a module id with a query as its file", () => {
    expect(repoPath(repo, `${own}?v=3`)).toBe("apps/desktop/src/main/Card.tsx");
  });
});

describe("the inspect config", () => {
  it("runs the pass before the React plugin, which reprints the module", async () => {
    const file = "../../../vite.inspect.config.mjs";
    const config = (await import(/* @vite-ignore */ file)).default as { plugins: unknown[] };
    const names = config.plugins.flat(Infinity).map((p) => (p as { name?: string }).name);
    expect(names[0]).toBe("athena-source-loc");
    expect(names.indexOf("athena-source-loc")).toBeLessThan(names.indexOf("vite:react-babel"));
  });
});
