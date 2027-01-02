// Model-authored prose on screen: the one door (see markup.ts for what is read and why). Every string
// below reaches the page as a React text node; there is no innerHTML anywhere on this path, so text
// that looks like markup - a <script>, an <img onerror>, a style - is shown as the characters it is.

import { createContext, Fragment, memo, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { joined, parseInline, parseProse, revealStarts, type Block, type Inline, type Parsed, type Span } from "./markup";
import "./prose.css";

export interface ProseProps {
  text: string;
  /** Still streaming: the last block is read provisionally and newly arrived words fade in. */
  live?: boolean;
  /** Where each streamed delta began in `text`, ascending; read only while `live`. */
  marks?: readonly number[];
  /** Words of an agent, a reader or an app, where the person decides about them (ADR 0237): nothing in them can be
   *  pressed, the lines their program broke at its own width go on, and code breaks instead of running out of sight. */
  outside?: boolean;
  className?: string;
}

const NONE: readonly number[] = [];

/** What pressing words in bold does, when they are the whole name of something of the person's own (a project):
 *  the view that shows the prose says so, and null leaves them plain. The words are the thing's own name and lead
 *  nowhere else, so this is no link of the model's (see `Link`). */
export const NamedContext = createContext<(words: string) => (() => void) | null>(() => null);
const nobody = () => null;

function Strong({ words, children }: { words: string; children: ReactNode }) {
  const open = useContext(NamedContext)(words.trim());
  if (!open) return <strong>{children}</strong>;
  return (
    <strong>
      <button type="button" className="prose-named" onClick={open}>
        {children}
      </button>
    </strong>
  );
}

/** Rich text from a model or a playbook author, read as a safe markdown subset. */
export function Prose({ text, live = false, marks = NONE, outside = false, className }: ProseProps) {
  // The previous reading is the checkpoint: a longer text re-reads only from its last block.
  const last = useRef<Parsed | null>(null);
  const parsed = useMemo(() => (last.current = parseProse(text, last.current)), [text]);
  const starts = useMemo(() => (live ? revealStarts(text, marks) : NONE), [live, text, marks]);
  const tail = parsed.blocks.length - 1;
  const all = (
    <div className={className ? `prose ${className}` : "prose"} data-outside={outside ? "" : undefined}>
      {parsed.blocks.map((block, n) => {
        const isTail = live && n === tail;
        return (
          <BlockView
            key={block.start}
            block={block}
            open={isTail}
            starts={isTail ? starts.filter((s) => s >= block.start) : NONE}
            outside={outside}
          />
        );
      })}
    </div>
  );
  return outside ? <NamedContext.Provider value={nobody}>{all}</NamedContext.Provider> : all;
}

// A settled block keeps its object across deltas (markup.ts keeps every block before the last), so
// memo skips it: only the live tail re-renders as words arrive.
const BlockView = memo(function BlockView({ block, open, starts, outside }: { block: Block; open: boolean; starts: readonly number[]; outside: boolean }) {
  const lines = (span: Span) => (outside ? joined(span) : span);
  switch (block.kind) {
    case "code":
      return <CodeBlock text={block.text} lang={block.lang} read={outside} />;
    case "p":
      return <p>{render(parseInline(lines(block.body), open), starts)}</p>;
    case "h":
      // One emphasis level for every depth, and no size scale: a chat column is not a document.
      return (
        <p className="prose-h">
          <strong>{render(parseInline(block.body, open), starts)}</strong>
        </p>
      );
    case "list": {
      const items = block.items.map((item, n) => (
        <li key={n}>{render(parseInline(lines(item), open && n === block.items.length - 1), starts)}</li>
      ));
      return block.ordered ? <ol start={block.first === 1 ? undefined : block.first}>{items}</ol> : <ul>{items}</ul>;
    }
    case "quote":
      return (
        <blockquote>
          <p>{render(parseInline(lines(block.body), open), starts)}</p>
        </blockquote>
      );
    case "table":
      // A comparison a model wrote as a pipe table; it scrolls inside itself when wider than the column.
      return (
        <div className="prose-table">
          <table>
            <thead>
              <tr>
                {block.head.map((cell, k) => (
                  <th key={k} scope="col">
                    {render(parseInline(cell, false), NONE)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, k) => (
                    <td key={k}>{render(parseInline(cell, open && r === block.rows.length - 1), NONE)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
});

/** Inline nodes to elements. With reveal starts, each delta's words are their own span, keyed by
 *  where they begin, so a span mounts (and fades in) once and is never animated again. */
function render(nodes: Inline[], starts: readonly number[]): ReactNode[] {
  return nodes.map((node, n): ReactNode => {
    switch (node.kind) {
      case "text":
        return starts.length ? <Words key={`t${node.at}`} text={node.text} at={node.at} starts={starts} /> : node.text;
      case "br":
        return <br key={`b${n}`} />;
      case "code":
        return (
          <code key={`c${n}`} className="prose-ic">
            {node.text}
          </code>
        );
      case "strong":
        return (
          <Strong key={`s${n}`} words={plain(node.children)}>
            {render(node.children, starts)}
          </Strong>
        );
      case "em":
        return <em key={`e${n}`}>{render(node.children, starts)}</em>;
      case "link":
        return <Link key={`l${n}`} label={render(node.label, NONE)} labelText={plain(node.label)} url={node.url} />;
    }
  });
}

function Words({ text, at, starts }: { text: string; at: number; starts: readonly number[] }) {
  const end = at + text.length;
  const cuts = [at, ...starts.filter((s) => s > at && s < end), end];
  const parts: ReactNode[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k]!;
    parts.push(
      <span key={a} className="prose-new">
        {text.slice(a - at, cuts[k + 1]! - at)}
      </span>,
    );
  }
  return <>{parts}</>;
}

// ---------- a small box: the same reading as one run of lines ----------

/** One line of prose laid flat: its cells (one, or a table row's), what leads it, and its emphasis. */
interface FlatLine {
  /** Where the block it stands in ends in the source. */
  end: number;
  /** A list item's mark: "•", "3.". */
  lead: string;
  /** Each cell's words and where they begin in the source. */
  cells: { at: number; nodes: Inline[] }[];
  /** A heading or a table's header row: one emphasis level, as in the column. */
  strong: boolean;
}

/** A settled block's lines, kept with it: a longer reply reads its last block again, not the ones before. */
const flat = new WeakMap<Block, FlatLine[]>();

function flatLines(blocks: Block[], live: boolean): FlatLine[] {
  const tail = blocks.length - 1;
  return blocks.flatMap((b, i) => {
    if (live && i === tail) return linesIn(b, true);
    let lines = flat.get(b);
    if (!lines) flat.set(b, (lines = linesIn(b, false)));
    return lines;
  });
}

function linesIn(b: Block, open: boolean): FlatLine[] {
  const out: FlatLine[] = [];
  const end = b.end;
  const cell = (span: Span, o: boolean) => ({ at: span.lines[0]?.at ?? b.start, nodes: parseInline(span, o) });
  switch (b.kind) {
    case "p":
    case "quote":
    case "h":
      out.push({ end, lead: "", cells: [cell(b.body, open)], strong: b.kind === "h" });
      return out;
    case "list":
      b.items.forEach((item, n) => out.push({ end, lead: b.ordered ? `${b.first + n}.` : "•", cells: [cell(item, open && n === b.items.length - 1)], strong: false }));
      return out;
    case "table":
      // A grid does not fit a bubble's width: a line per row, its cells side by side, the header row first.
      out.push({ end, lead: "", cells: b.head.map((c) => cell(c, false)), strong: true });
      b.rows.forEach((row, r) => out.push({ end, lead: "", cells: row.map((c) => cell(c, open && r === b.rows.length - 1)), strong: false }));
      return out;
    case "code":
      for (const text of b.text.split("\n")) if (text.trim()) out.push({ end, lead: "", cells: [{ at: b.start, nodes: [{ kind: "code", text }] }], strong: false });
      return out;
  }
}

const CELL_GAP = " · ";

/** How far the words are typed, the class of the unseen rest, and where the reading stands in the source. */
interface Cut {
  shown: number;
  rest: string;
  pos: number;
}

const unseen = (cut: Cut, key: string, child: ReactNode) => (
  <span key={key} className={cut.rest} aria-hidden="true">
    {child}
  </span>
);

/** Inline nodes with what is not typed yet held in place unseen; a node with no offset of its own (code,
 *  a link's address) shows once the words before it are typed. */
function typed(nodes: Inline[], cut: Cut, key: string): ReactNode[] {
  return nodes.map((node, n): ReactNode => {
    const k = `${key}.${n}`;
    switch (node.kind) {
      case "text": {
        cut.pos = node.at + node.text.length;
        const seen = Math.max(0, Math.min(node.text.length, cut.shown - node.at));
        if (seen === node.text.length) return node.text;
        const rest = unseen(cut, `${k}r`, node.text.slice(seen));
        return seen ? (
          <Fragment key={k}>
            {node.text.slice(0, seen)}
            {rest}
          </Fragment>
        ) : (
          rest
        );
      }
      case "br":
        return <br key={k} />;
      case "code": {
        const code = (
          <code key={k} className="prose-ic">
            {node.text}
          </code>
        );
        return cut.pos < cut.shown ? code : unseen(cut, k, code);
      }
      case "strong":
        return (
          <Strong key={k} words={plain(node.children)}>
            {typed(node.children, cut, k)}
          </Strong>
        );
      case "em":
        return <em key={k}>{typed(node.children, cut, k)}</em>;
      case "link": {
        const link = <Link key={k} label={typed(node.label, cut, k)} labelText={plain(node.label)} url={node.url} />;
        return cut.pos < cut.shown ? link : unseen(cut, k, link);
      }
    }
  });
}

/** One line, drawn again only when its words change or the typing passes through it. */
const LineView = memo(function LineView({ line, shown, rest }: { line: FlatLine; shown: number; rest: string }) {
  return lineView(line, { shown, rest, pos: 0 }, "l");
});

/** How far typing is as one line sees it: past its end, short of its start, or inside it. */
function shownIn(line: FlatLine, shown: number): number {
  if (shown >= line.end) return Infinity;
  return Math.max(shown, line.cells[0]?.at ?? 0);
}

function lineView(line: FlatLine, cut: Cut, key: string): ReactNode {
  const parts: ReactNode[] = [];
  const first = line.cells[0]?.at ?? 0;
  const mark = (text: string, at: number, k: string) => (at < cut.shown ? text : unseen(cut, k, text));
  if (line.lead) parts.push(mark(`${line.lead}\u00a0`, first, `${key}l`));
  line.cells.forEach((c, k) => {
    if (k) parts.push(mark(CELL_GAP, c.at, `${key}g${k}`));
    cut.pos = c.at;
    parts.push(...typed(c.nodes, cut, `${key}c${k}`));
  });
  return line.strong ? <strong key={key}>{parts}</strong> : <Fragment key={key}>{parts}</Fragment>;
}

export interface ProseLinesProps {
  text: string;
  /** How much of `text` is typed; what follows keeps its place unseen. All of it by default. */
  shown?: number;
  /** Still streaming: the last block is read provisionally (an undecided mark waits off screen). */
  live?: boolean;
  /** The class the unseen rest wears: the caller's own look. */
  restClass?: string;
}

/**
 * Prose for a small box that clamps or keeps to whole lines (her reply in the bubble, the island, the
 * corner): the same reading as `Prose`, laid out as one run of lines inside the caller's own paragraph,
 * so a line clamp and a whole-line fit count every line. A paragraph, a heading and a quote are lines of
 * their own, a list item a line led by its mark, a table a line per row with its cells side by side, the
 * header row first and bold. The whole reply is read before it is typed, so typing never reflows it.
 */
export function ProseLines({ text, shown = text.length, live = false, restClass = "prose-rest" }: ProseLinesProps) {
  const last = useRef<Parsed | null>(null);
  const lines = useMemo(() => flatLines((last.current = parseProse(text, last.current)).blocks, live), [text, live]);
  return (
    <>
      {lines.map((line, n) => (
        <Fragment key={n}>
          {n ? <br /> : null}
          <LineView line={line} shown={shownIn(line, shown)} rest={restClass} />
        </Fragment>
      ))}
    </>
  );
}

/** The words of `text` as `ProseLines` lays them out, for a tooltip or a reading: no marks, a line each. */
export function proseText(text: string): string {
  return flatLines(parseProse(text).blocks, false)
    .map((l) => (l.lead ? `${l.lead} ` : "") + l.cells.map((c) => plain(c.nodes)).join(CELL_GAP))
    .join("\n");
}

const plain = (nodes: Inline[]): string =>
  nodes.map((n) => (n.kind === "text" || n.kind === "code" ? n.text : n.kind === "br" ? " " : n.kind === "link" ? plain(n.label) : plain(n.children))).join("");

/**
 * A link is shown, not followed. The words and the address are both model-authored, and a label that
 * names one place while the address goes to another is the phishing shape; so the label is text and
 * the true address stands beside it in full, for the person to copy if they choose. Nothing a model
 * writes becomes something to click.
 */
function Link({ label, labelText, url }: { label: ReactNode[]; labelText: string; url: string }) {
  if (!url || labelText.trim() === url) {
    return <span className="prose-link">{url ? <span className="prose-url">{url}</span> : label}</span>;
  }
  return (
    <span className="prose-link">
      {label}
      <span className="prose-url"> ({url})</span>
    </span>
  );
}

/** `read`: to be read, without the button that copies it. */
function CodeBlock({ text, lang, read }: { text: string; lang: string; read: boolean }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => {
    // The source text exactly; no clipboard (an insecure origin) or a refusal is said, never silent.
    const write = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
    void write.then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  if (read)
    return (
      <div className="prose-code">
        {lang ? <div className="prose-code__bar">{lang}</div> : null}
        <pre>
          <code>{text}</code>
        </pre>
      </div>
    );
  return (
    <div className="prose-code">
      <div className="prose-code__bar">
        {/* the label is model-authored too: a hint, shown as text, never trusted */}
        <span className="prose-code__lang">{lang}</span>
        <button type="button" className="btn btn-quiet prose-code__copy" onClick={copy}>
          {copied === true ? "Copied" : copied === false ? "Could not copy" : "Copy"}
        </button>
      </div>
      <pre>
        <code>{text}</code>
      </pre>
    </div>
  );
}
