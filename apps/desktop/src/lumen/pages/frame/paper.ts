// Prints a sheet a page of hers drew. The sheet is that page's words, so nothing of it is taken as it is: it is built anew from
// the elements and attributes that draw, without code and without an address, in a room of its own (a shadow root). Its holder
// is there while it is printed and never on the screen, so a sheet cannot lie over the window either.

const DRAWS = new Set(("div p span h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td b i em strong small s u sup sub mark br hr wbr time bdi bdo q " +
  "section article header footer main aside nav figure figcaption blockquote pre code svg g path line rect circle ellipse polyline polygon text tspan").split(" "));
const SAYS = new Set(("class lang dir colspan rowspan scope start value datetime viewbox d x y x1 y1 x2 y2 cx cy r rx ry dx dy width height points transform fill stroke " +
  "stroke-width stroke-linecap stroke-linejoin stroke-dasharray fill-rule clip-rule opacity text-anchor preserveaspectratio").split(" "));
/** What fetches something, in a style or an attribute. */
const FETCHES = /url\s*\(|image\s*\(|image-set|src\s*\(|@import|\\/i;
const SVG = "http://www.w3.org/2000/svg";
/** Of a sheet that is drawn without end. */
const PARTS_MAX = 20_000;

/** The sheet of the page, as nodes of this document that only draw; and the styles it brought. */
export function rebuilt(sheet: string): { drawn: DocumentFragment; styles: string[] } {
  const styles: string[] = [];
  let left = PARTS_MAX;
  const copy = (from: Node, to: Node) => {
    for (const n of from.childNodes) {
      if (left-- <= 0) return;
      if (n instanceof Text) to.appendChild(document.createTextNode(n.data));
      if (!(n instanceof Element)) continue;
      const name = n.localName;
      if (name === "style") styles.push(n.textContent ?? "");
      if (!DRAWS.has(name)) continue;
      const e = n.namespaceURI === SVG ? document.createElementNS(SVG, name) : document.createElement(name);
      for (const { name: a, value } of n.attributes) if (SAYS.has(a.toLowerCase()) && !FETCHES.test(value)) e.setAttribute(a, value);
      // the window takes no style that stands in the markup, not even in a document that is only read: each property is set by itself
      const worn = document.createElement("i").style;
      worn.cssText = n.getAttribute("style") ?? "";
      for (const p of Array.from(worn)) if (!FETCHES.test(worn.getPropertyValue(p))) (e as HTMLElement).style.setProperty(p, worn.getPropertyValue(p), worn.getPropertyPriority(p));
      to.appendChild(e);
      copy(n, e);
    }
  };
  const drawn = document.createDocumentFragment();
  copy(new DOMParser().parseFromString(sheet, "text/html").body, drawn);
  return { drawn, styles };
}

const css = (words: string): CSSStyleSheet[] => {
  if (FETCHES.test(words)) return [];
  const s = new CSSStyleSheet();
  s.replaceSync(words);
  return [s];
};
/** Only the holder comes out, whatever stands in the window, on white and to the edge of the paper. */
const ALONE = `@page { size: A4; margin: 0; }
.lm-paper { display: none; }
@media print {
  html, body { display: block; position: static; block-size: auto; min-block-size: 0; overflow: visible; margin: 0; padding: 0; background: #fff; }
  body > :not(.lm-paper) { display: none !important; }
  body > .lm-paper { display: block; }
}`;
/** A sheet as high as the paper is one page and not two. */
const FITS = ".sheet { inline-size: auto; min-block-size: calc(297mm - 2px); }";

/** Lays the sheet down alone and answers what clears it away. `style`: how a sheet of paper is dressed (paper.css). */
export function lay(sheet: string, style: string): () => void {
  const holder = document.createElement("div"), host = document.createElement("div"), was = [...document.adoptedStyleSheets];
  const { drawn, styles } = rebuilt(sheet);
  holder.className = "lm-paper";
  const room = host.attachShadow({ mode: "open" });
  room.adoptedStyleSheets = [style, FITS, ...styles].flatMap(css);
  room.append(drawn);
  holder.append(host);
  document.body.append(holder);
  document.adoptedStyleSheets = [...was, ...css(ALONE)];
  return () => {
    holder.remove();
    document.adoptedStyleSheets = was;
  };
}

/** Opens the system's own way to print with the sheet alone on the paper. Whether anything was printed nobody is told. */
export async function printSheet(sheet: string, style: string): Promise<void> {
  const clear = lay(sheet, style);
  try {
    await document.fonts?.ready;
    const over = new Promise((done) => window.addEventListener("afterprint", done, { once: true }));
    window.print();
    await over;
  } finally {
    clear();
  }
}

/** Words alone, as a sheet. */
export function sheetOf(words: string): string {
  const sheet = document.createElement("div"), p = document.createElement("div");
  sheet.className = "sheet";
  p.style.whiteSpace = "pre-wrap";
  p.textContent = words;
  sheet.append(p);
  return sheet.outerHTML;
}
