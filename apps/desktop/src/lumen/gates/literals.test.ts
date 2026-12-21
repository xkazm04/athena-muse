// @vitest-environment node
// Every word Lumen shows goes through t() (ADR 0087), so a second locale reaches the whole tree. This reads
// each .tsx under src/lumen/ and fails on English typed straight into JSX: text between tags, a string
// in a shown attribute (title, aria-label, placeholder, alt, label), or a string or template with words
// put in braces. Glyphs (›, ✓, ×) are not words and pass.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const lumen = fileURLToPath(new URL("..", import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return name.endsWith(".tsx") && !name.includes(".test.") ? [p] : [];
  });
}

const SHOWN = new Set(["title", "aria-label", "aria-description", "aria-roledescription", "aria-valuetext", "placeholder", "alt", "label"]);
const words = (s: string) => /\p{L}{2,}/u.test(s);

/** The raw English found in one file, as "line: text". */
function rawText(source: string, file = "x.tsx"): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const at = (n: ts.Node, text: string) => found.push(`${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${text.trim()}`);
  const literal = (e: ts.Expression | undefined): string | null => {
    if (!e) return null;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isTemplateExpression(e)) return [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(" ");
    if (ts.isConditionalExpression(e)) return [literal(e.whenTrue), literal(e.whenFalse)].filter(Boolean).join(" ") || null;
    if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken))
      return literal(e.right);
    if (ts.isParenthesizedExpression(e)) return literal(e.expression);
    return null;
  };
  const visit = (n: ts.Node) => {
    if (ts.isJsxText(n) && words(n.text)) at(n, n.text);
    if (ts.isJsxAttribute(n) && SHOWN.has(n.name.getText(sf)) && n.initializer) {
      const init = n.initializer;
      const text = ts.isStringLiteral(init) ? init.text : ts.isJsxExpression(init) ? literal(init.expression) : null;
      if (text && words(text)) at(n, `${n.name.getText(sf)}="${text}"`);
    }
    if (ts.isJsxExpression(n) && n.parent && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) {
      const text = literal(n.expression);
      if (text && words(text)) at(n, text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

const files = walk(lumen).map((p) => ({ name: relative(lumen, p).split(sep).join("/"), src: readFileSync(p, "utf8") }));

describe("Lumen's words go through t()", () => {
  it("reads the shell's components", () => {
    expect(files.map((f) => f.name)).toEqual(expect.arrayContaining(["shell/Bar.tsx", "shell/Dock.tsx", "shell/Sheet.tsx", "shell/LumenShell.tsx"]));
  });

  it.each(files.map((f) => [f.name, f.src] as const))("%s types no English into JSX", (_name, src) => {
    expect(rawText(src)).toEqual([]);
  });

  it("catches text, shown attributes and strings in braces, and lets glyphs pass", () => {
    const src = `const A = () => (
      <div title="Open it" aria-label={"Close"} className="lm-x" data-v="float">
        Hello there
        {"Signed"}
        {\`\${n} more\`}
        {ok ? "Yes" : null}
        <span aria-hidden="true">›</span>
        {"✓"}
        {t("brand.name")}
      </div>
    );`;
    expect(rawText(src).map((s) => s.replace(/^\d+: /, ""))).toEqual([
      'title="Open it"',
      'aria-label="Close"',
      "Hello there",
      "Signed",
      "more",
      "Yes",
    ]);
  });
});
