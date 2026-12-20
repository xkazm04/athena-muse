// The stage's imperative layer: where Athena's attention is (the lens), the threads that tie a claim
// to its evidence, and her narration typed into the dock. React draws the panels; this moves light
// over them, the way the prototype does, without a render per animation frame.

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const SVG = "http://www.w3.org/2000/svg";
type Side = "l" | "r" | "t" | "b";
export interface ThreadOptions {
  from?: Side;
  to?: Side;
  flow?: boolean;
  dot?: boolean;
  keep?: boolean;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface StageEls {
  frame: HTMLElement;
  lens: HTMLElement;
  threads: SVGSVGElement;
  line: HTMLElement;
  voice: HTMLElement;
}

export class Stage {
  /** Skipping makes every move instant until the script ends. */
  fast = reducedMotion();
  private lensAt = { x: 700, y: 420 };
  private saying: AbortController | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private wakers = new Set<() => void>();
  private moving: Animation | null = null;
  private run = 0;

  constructor(
    private els: StageEls,
    private scale: () => number,
  ) {}

  /** A new run of the script; earlier runs see `alive(token)` turn false and stop. */
  begin(): number {
    this.run++;
    return this.run;
  }
  alive(token: number): boolean {
    return token === this.run;
  }

  /** Where an element sits in the frame's own (unscaled) coordinates. */
  rect(el: Element): Rect {
    const f = this.els.frame.getBoundingClientRect(), r = el.getBoundingClientRect(), s = this.scale();
    const x = (r.left - f.left) / s, y = (r.top - f.top) / s, w = r.width / s, h = r.height / s;
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
  }

  find(target: Element | string | null | undefined): Element | null {
    if (!target) return null;
    return typeof target === "string" ? this.els.frame.querySelector(target) : target;
  }

  async look(target: Element | string | null | undefined, label?: string, { offset = [0, 0] as [number, number], ms }: { offset?: [number, number]; ms?: number } = {}) {
    const el = this.find(target);
    if (!el) return;
    const r = this.rect(el);
    const x = r.cx + offset[0], y = r.cy + offset[1];
    this.els.frame.querySelectorAll(".lx-panel.lx-lit").forEach((p) => p.classList.remove("lx-lit"));
    el.closest(".lx-panel")?.classList.add("lx-lit");
    const { lens } = this.els;
    lens.classList.remove("lx-rest");
    const tag = lens.querySelector(".lx-tag");
    if (tag) {
      tag.textContent = label ?? "";
      tag.classList.toggle("lx-on", Boolean(label));
    }
    const d = Math.hypot(x - this.lensAt.x, y - this.lensAt.y);
    const dur = this.fast ? 0 : (ms ?? Math.min(1100, 380 + d * 0.7));
    const from = `translate(${this.lensAt.x}px,${this.lensAt.y}px)`, to = `translate(${x}px,${y}px)`;
    this.lensAt = { x, y };
    if (!dur || typeof lens.animate !== "function") {
      lens.style.transform = to;
      return;
    }
    const a = lens.animate([{ transform: from }, { transform: to }], { duration: dur, easing: "cubic-bezier(.65,0,.25,1)", fill: "forwards" });
    this.moving = a;
    await a.finished.catch(() => undefined);
    lens.style.transform = to;
    a.cancel();
    if (this.moving === a) this.moving = null;
  }

  rest() {
    this.els.lens.classList.add("lx-rest");
    this.els.lens.querySelector(".lx-tag")?.classList.remove("lx-on");
    this.els.frame.querySelectorAll(".lx-panel.lx-lit").forEach((p) => p.classList.remove("lx-lit"));
  }

  private anchor(r: Rect, side: Side | "c"): [number, number] {
    if (side === "l") return [r.x, r.cy];
    if (side === "r") return [r.x + r.w, r.cy];
    if (side === "t") return [r.cx, r.y];
    if (side === "b") return [r.cx, r.y + r.h];
    return [r.cx, r.cy];
  }

  /** A glowing bezier from one element to another, with a dot travelling along it. */
  thread(a: Element | string | null | undefined, b: Element | string | null | undefined, { from, to, flow = false, dot = true, keep = false }: ThreadOptions = {}) {
    const ea = this.find(a), eb = this.find(b);
    if (!ea || !eb) return;
    const ra = this.rect(ea), rb = this.rect(eb);
    const horiz = Math.abs(rb.cx - ra.cx) > Math.abs(rb.cy - ra.cy) * 0.6;
    const fa: Side = from ?? (horiz ? (rb.cx > ra.cx ? "r" : "l") : rb.cy > ra.cy ? "b" : "t");
    const fb: Side = to ?? (horiz ? (rb.cx > ra.cx ? "l" : "r") : rb.cy > ra.cy ? "t" : "b");
    const [x1, y1] = this.anchor(ra, fa), [x2, y2] = this.anchor(rb, fb);
    const k = horiz ? Math.max(40, Math.abs(x2 - x1) * 0.45) : Math.max(40, Math.abs(y2 - y1) * 0.45);
    const c1 = horiz ? [x1 + (fa === "r" ? k : -k), y1] : [x1, y1 + (fa === "b" ? k : -k)];
    const c2 = horiz ? [x2 + (fb === "l" ? -k : k), y2] : [x2, y2 + (fb === "t" ? -k : k)];
    const d = `M${x1},${y1} C${c1.join(",")} ${c2.join(",")} ${x2},${y2}`;
    const g = document.createElementNS(SVG, "g");
    if (keep) g.setAttribute("class", "lx-keep");
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    p.setAttribute("class", flow ? "lx-flow" : this.fast ? "" : "lx-draw");
    g.append(p);
    this.els.threads.append(g);
    const len = typeof p.getTotalLength === "function" ? p.getTotalLength() : 400;
    p.style.setProperty("--len", String(len));
    if (dot) {
      const c = document.createElementNS(SVG, "circle");
      c.setAttribute("r", "3");
      const m = document.createElementNS(SVG, "animateMotion");
      m.setAttribute("dur", `${Math.max(1.2, len / 260).toFixed(2)}s`);
      m.setAttribute("repeatCount", "indefinite");
      m.setAttribute("path", d);
      c.append(m);
      g.append(c);
      for (const [cx, cy] of [[x1, y1], [x2, y2]] as const) {
        const end = document.createElementNS(SVG, "circle");
        end.setAttribute("cx", String(cx));
        end.setAttribute("cy", String(cy));
        end.setAttribute("r", "2.5");
        g.append(end);
      }
    }
  }

  clearThreads(all = false) {
    this.els.threads.querySelectorAll(all ? "g" : "g:not(.lx-keep)").forEach((g) => g.remove());
  }

  /** Her line in the dock, typed at about 95 characters a second; `you` shows the question first. */
  async say(text: string, { you }: { you?: string } = {}) {
    this.saying?.abort();
    const ctl = new AbortController();
    this.saying = ctl;
    const { line, voice } = this.els;
    voice.classList.add("lx-speaking");
    if (you) {
      line.replaceChildren(Object.assign(document.createElement("span"), { className: "lx-you", textContent: `You: ${you}` }));
      await this.sleep(700);
      if (ctl.signal.aborted) return;
    }
    const span = document.createElement("span");
    line.replaceChildren(span);
    if (this.fast) span.textContent = text;
    else await typeInto(span, text, 95, ctl.signal);
    if (!ctl.signal.aborted) voice.classList.remove("lx-speaking");
  }

  /** Waits `ms`, or less if the script is skipped meanwhile. */
  sleep(ms: number): Promise<void> {
    if (this.fast) return Promise.resolve();
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(t);
        this.timers.delete(t);
        this.wakers.delete(wake);
        resolve();
      };
      const t = setTimeout(wake, ms);
      this.timers.add(t);
      this.wakers.add(wake);
    });
  }

  /** Skip: every move from here is instant, and what is under way finishes now. */
  hurry() {
    this.fast = true;
    this.saying?.abort();
    this.moving?.finish();
    [...this.wakers].forEach((wake) => wake());
  }

  later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  dispose() {
    this.run++;
    this.saying?.abort();
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
}

/** Writes text into an element at roughly `cps` characters a second; an abort finishes it at once. */
export async function typeInto(el: HTMLElement, text: string, cps = 70, signal?: AbortSignal) {
  if (reducedMotion() || typeof requestAnimationFrame !== "function") {
    el.textContent = text;
    return;
  }
  el.textContent = "";
  const t0 = performance.now();
  for (;;) {
    if (signal?.aborted) {
      el.textContent = text;
      return;
    }
    const n = Math.max(0, Math.min(text.length, Math.floor(((performance.now() - t0) * cps) / 1000)));
    el.textContent = text.slice(0, n);
    if (n >= text.length) return;
    await new Promise((r) => requestAnimationFrame(r));
  }
}
