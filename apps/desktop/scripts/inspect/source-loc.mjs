// Inspect mode (ADR 0065). Stamps every host JSX element in the app's own source (`<div>`, `<button>`,
// never a component such as `<Card>`, which need not pass the prop to a DOM node) with
//   data-loc="apps/desktop/src/.../File.tsx:LINE:COL"
// The path is from the repo root, so the reference the in-window inspector copies opens as it is in
// Claude Code started at the repo root. React 18 keeps no source in its fibers we could rely on, so the
// DOM carries it.
//
// Dev server only, and only through vite.inspect.config.mjs: `pnpm dev`, `pnpm app` and every build
// never run this pass.
import { relative, sep } from "node:path";

export const ATTR = "data-loc";
const OWN = /^apps\/desktop\/src\//;

/** `file` as a path from the repo root `base`, when it is the app's own source; else null. */
export function repoPath(base, file) {
  const rel = relative(base, file.split("?")[0]).split(sep).join("/");
  return OWN.test(rel) ? rel : null;
}

/** The Babel plugin: options `{ base }`, the repo root. */
export function sourceLocBabel({ types: t }, { base }) {
  return {
    name: "athena-source-loc",
    visitor: {
      JSXOpeningElement(path, state) {
        const name = path.node.name;
        if (name.type !== "JSXIdentifier" || !/^[a-z]/.test(name.name)) return;
        const loc = path.node.loc;
        const file = state.file.opts.filename;
        if (!loc || !file) return;
        const rel = repoPath(base, file);
        if (!rel) return;
        const stamped = path.node.attributes.some(
          (a) => a.type === "JSXAttribute" && a.name.type === "JSXIdentifier" && a.name.name === ATTR,
        );
        if (stamped) return;
        const value = `${rel}:${loc.start.line}:${loc.start.column + 1}`;
        path.node.attributes.push(t.jsxAttribute(t.jsxIdentifier(ATTR), t.stringLiteral(value)));
      },
    },
  };
}

/**
 * Stamps one module's source. Answers null when the file is not the app's own or holds no JSX. Babel
 * only parses TypeScript and JSX here and adds the attribute; the React plugin still compiles both.
 */
export async function stamp(code, file, base) {
  if (!repoPath(base, file) || !code.includes("<")) return null;
  const babel = await import("@babel/core");
  const out = await babel.transformAsync(code, {
    filename: file.split("?")[0],
    configFile: false,
    babelrc: false,
    sourceMaps: true,
    parserOpts: { plugins: ["jsx", "typescript"] },
    plugins: [[sourceLocBabel, { base }]],
  });
  return out && out.code != null ? { code: out.code, map: out.map ?? null } : null;
}

/** The Vite plugin: runs before the React plugin, on the dev server only. */
export function sourceLoc({ base }) {
  return {
    name: "athena-source-loc",
    enforce: "pre",
    apply: "serve",
    configResolved(config) {
      config.logger.info("  inspect mode: elements carry their source; in a window press ; then i");
    },
    transform(code, id) {
      if (!/\.[jt]sx$/.test(id.split("?")[0]) || id.includes("/node_modules/")) return null;
      return stamp(code, id, base);
    },
  };
}
