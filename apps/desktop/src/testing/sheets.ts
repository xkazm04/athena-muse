// What a sheet comes to, worked out without a browser: which rules reach the frame as it is worn, and the colour a custom
// property has then. It knows as much of CSS as the sheets of the palettes use: attributes on the frame, var() with what
// stands in for it, the four sums, hex, rgb, oklch and color-mix of two. Anything else it says it does not know.

export type RGB = readonly [r: number, g: number, b: number];
export interface Colour {
  /** 0 to 1, as the screen has them. */
  rgb: RGB;
  a: number;
}
type Values = Record<string, string>;

/** The custom properties the frame has while it wears `attrs`; `part`: those of a part of the page inside it as well. */
export function wearing(css: string, attrs: Readonly<Record<string, string>>, part = ""): Values {
  const found: { weight: number; at: number; values: Values }[] = [];
  let at = 0;
  for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const selector of selectors!.split(",")) {
      const m = /^\[data-lumen\]((?:\[[^\]]+\])*)(?: (\.[\w-]+))?$/.exec(selector.trim());
      if (!m || (m[2] ?? "") !== part) continue;
      const wants = [...m[1]!.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)];
      if (!wants.every(([, name, value]) => name! in attrs && (value === undefined || attrs[name!] === value))) continue;
      const values = Object.fromEntries([...body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()]));
      found.push({ weight: wants.length, at: at++, values });
    }
  found.sort((a, b) => a.weight - b.weight || a.at - b.at);
  return Object.assign({}, ...found.map((f) => f.values)) as Values;
}

/** What stands between the commas of these words, or the blanks, that are in no bracket. */
function parted(words: string, by: "," | " "): string[] {
  const out = [""];
  let deep = 0;
  for (const c of words) {
    if (c === "(") deep++;
    if (c === ")") deep--;
    if (!deep && c === by) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((w) => w.trim()).filter(Boolean);
}

function filled(value: string, values: Values, deep = 0): string {
  const from = value.indexOf("var(");
  if (from < 0) return value;
  if (deep > 60) throw new Error(`goes round in a circle: ${value}`);
  let to = from + 4;
  for (let open = 1; open; to++) open += value[to] === "(" ? 1 : value[to] === ")" ? -1 : 0;
  const [name, ...or] = parted(value.slice(from + 4, to - 1), ",");
  const is = values[name!] ?? (or.length ? or.join(", ") : undefined);
  if (is === undefined) throw new Error(`nobody says ${name}`);
  return filled(value.slice(0, from) + is + value.slice(to), values, deep + 1);
}

/** A sum of numbers, as calc, min, max and clamp write it. */
function sum(words: string): number {
  const all = words.match(/[a-z]+|\d*\.?\d+|[()+\-*/,]/g) ?? [];
  let i = 0;
  const one = (): number => {
    const w = all[i++]!;
    if (w === "-") return -one();
    if (/^[\d.]/.test(w)) return Number(w);
    if (w !== "(") i++;
    const args = [plus()];
    while (all[i] === ",") {
      i++;
      args.push(plus());
    }
    i++;
    if (w === "(" || w === "calc") return args[0]!;
    if (w === "min") return Math.min(...args);
    if (w === "max") return Math.max(...args);
    if (w === "clamp") return Math.max(args[0]!, Math.min(args[1]!, args[2]!));
    throw new Error(`a sum with ${w}: ${words}`);
  };
  const times = (): number => {
    let v = one();
    while (all[i] === "*" || all[i] === "/") v = all[i++] === "*" ? v * one() : v / one();
    return v;
  };
  const plus = (): number => {
    let v = times();
    while (all[i] === "+" || all[i] === "-") v = all[i++] === "+" ? v + times() : v - times();
    return v;
  };
  const v = plus();
  if (i !== all.length || !Number.isFinite(v)) throw new Error(`no sum: ${words}`);
  return v;
}

const bent = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const straight = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const three = (f: (i: 0 | 1 | 2) => number): RGB => [f(0), f(1), f(2)];

export function labOf(rgb: RGB): RGB {
  const [r, g, b] = three((i) => straight(rgb[i]));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** What lies outside of the screen's colours is cut off, as the browser does. */
function ofLab([L, a, b]: RGB): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin: RGB = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return three((i) => Math.min(1, Math.max(0, bent(lin[i]))));
}

/** The colour of `value` on the frame that has these properties. */
export function colourOf(value: string, values: Values): Colour {
  const words = filled(value, values).trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(words);
  if (hex) return { rgb: three((i) => parseInt(hex[1]!.slice(i * 2, i * 2 + 2), 16) / 255), a: 1 };
  if (words === "transparent") return { rgb: [0, 0, 0], a: 0 };
  const [, kind, inside] = /^([a-z-]+)\(([\s\S]*)\)$/.exec(words) ?? [];
  if (kind === "rgb" || kind === "rgba") {
    const n = parted(inside!, ",").map(Number);
    return { rgb: three((i) => n[i]! / 255), a: n[3] ?? 1 };
  }
  if (kind === "oklch") {
    const [now, a] = inside!.split(/\s\/\s(?=[\d.]+$)/);
    const [l, c, h] = parted(now!, " ").map(sum) as [number, number, number];
    return { rgb: ofLab([l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]), a: a ? Number(a) : 1 };
  }
  if (kind === "color-mix") {
    const [space, one, other] = parted(inside!, ",");
    const share = /^([\s\S]+) ([\d.]+)%$/.exec(one!);
    if (!share || !other || !["in oklab", "in srgb"].includes(space!)) throw new Error(`a mixture unlike the others: ${words}`);
    const [x, y, p] = [colourOf(share[1]!, {}), colourOf(other, {}), Number(share[2]) / 100];
    const a = x.a * p + y.a * (1 - p);
    const mix = (u: RGB, v: RGB) => three((i) => (u[i] * x.a * p + v[i] * y.a * (1 - p)) / (a || 1));
    return { rgb: space === "in srgb" ? mix(x.rgb, y.rgb) : ofLab(mix(labOf(x.rgb), labOf(y.rgb))), a };
  }
  throw new Error(`a colour nobody knows here: ${words}`);
}

/** How far two colours are from each other, as one sees it: 0.02 is just seen where they touch. */
export const apart = (x: RGB, y: RGB): number => {
  const [a, b] = [labOf(x), labOf(y)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
/** `over` lies on `ground`, `share` of it. */
export const on = (ground: RGB, over: RGB, share: number): RGB => three((i) => ground[i] + (over[i] - ground[i]) * share);
