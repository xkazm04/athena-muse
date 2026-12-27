// The hand, while the light changes (ADR 0113). For that second the browser shows the page as pictures and feels
// only those: every card would believe the hand had gone, the question about the light would go to and fro for ever,
// and a touch would be lost. So meanwhile the page is felt here, by where its things lie. What the browser says about
// it in between is held back, and at the end the two are brought together again.
//
// What the hand is on carries `data-felt`, because `:hover` is gone as well. Both ways of telling are kept up: the
// events that bubble (pointerover, pointerout), which React reads, and the ones that do not.

const THINGS = "button, a[href], input, textarea, select, label, [tabindex], [data-feel]";

const root = () => document.documentElement;
const nowhere = (t: EventTarget | null) => t === root() || t === document.body || t === document;

/** An element and everything it lies in, from the inside out. */
function chain(from: Element | null): Element[] {
  const out: Element[] = [];
  for (let el = from; el && el !== root() && el !== document.body; el = el.parentElement) out.push(el);
  return out;
}

/** The highest layer between an element and something it lies in. */
function height(el: Element, top: Element | null): number {
  let z = 0;
  for (let at: Element | null = el; at && at !== top; at = at.parentElement) z = Math.max(z, Number(getComputedStyle(at).zIndex) || 0);
  return z;
}

function above(a: Element, b: Element | null): boolean {
  if (!b || b.contains(a)) return true;
  if (a.contains(b)) return false;
  let top = a.parentElement;
  while (top && !top.contains(b)) top = top.parentElement;
  const higher = height(a, top) - height(b, top);
  return higher ? higher > 0 : !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
}

/** The thing at a place of the page, found by where all of them lie. */
function under(x: number, y: number): Element | null {
  let best: Element | null = null;
  for (const el of document.querySelectorAll(THINGS)) {
    const r = el.getBoundingClientRect();
    if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    if (getComputedStyle(el).pointerEvents !== "none" && above(el, best)) best = el;
  }
  return best;
}

export class Hand {
  private readonly gone = new AbortController();
  private at = { x: -1, y: -1 };
  private touch = true;
  /** What it is on, from the inside out. */
  private on: Element[] = [];
  /** What the browser will announce once more, although the page knows it. */
  private owed = new Set<Element>();
  private down: Element | null = null;
  private held = false;

  constructor() {
    const { signal } = this.gone;
    const listen = (types: readonly string[], act: (e: PointerEvent) => void) => {
      for (const t of types) window.addEventListener(t, (e) => e.isTrusted && act(e as PointerEvent), { capture: true, signal });
    };
    listen(["pointermove"], (e) => this.moved(e));
    listen(["pointerover", "pointerenter"], (e) => this.came(e));
    listen(["pointerout", "pointerleave"], (e) => this.left(e));
    listen(["pointerdown", "pointerup", "pointercancel"], (e) => this.pressed(e));
    listen(["click"], (e) => this.clicked(e));
  }

  dispose(): void {
    this.end();
    this.gone.abort();
  }

  /** From now on the page is felt here. */
  begin(): void {
    this.held = true;
    this.owed.clear();
    this.on = this.touch || this.at.x < 0 ? [] : chain(document.elementFromPoint(this.at.x, this.at.y));
    for (const el of this.on) el.setAttribute("data-felt", "");
    this.cursor();
  }

  /** The browser feels the page again. It announces what the hand is on, which the page knows already; what the hand
   *  has left in the meantime is told now. */
  end(): void {
    if (!this.held) return;
    this.held = false;
    root().style.cursor = "";
    const mine = this.on;
    this.owed = new Set(mine);
    let pictures = 2;
    const look = () => {
      if (this.held) return;
      if (pictures-- > 0) return void requestAnimationFrame(look);
      for (const el of mine) el.removeAttribute("data-felt");
      this.owed.clear();
      if (!this.touch && this.on === mine) this.feel(chain(document.elementFromPoint(this.at.x, this.at.y)).filter((el) => mine.includes(el)));
      this.on = [];
    };
    requestAnimationFrame(look);
  }

  private cursor(): void {
    root().style.cursor = this.on[0] ? getComputedStyle(this.on[0]).cursor : "";
  }

  private feel(now: Element[], e?: PointerEvent): void {
    const was = this.on;
    this.on = now;
    const [from, to] = [was[0] ?? null, now[0] ?? null];
    if (from?.isConnected && from !== to) this.send("pointerout", from, e, to);
    for (const el of was) {
      if (now.includes(el)) continue;
      el.removeAttribute("data-felt");
      if (el.isConnected) this.send("pointerleave", el, e, to);
    }
    if (to && from !== to) this.send("pointerover", to, e, from);
    for (const el of [...now].reverse()) {
      if (this.held) el.setAttribute("data-felt", "");
      if (!was.includes(el)) this.send("pointerenter", el, e, from);
    }
    if (this.held) this.cursor();
  }

  private send(type: string, el: Element, e?: PointerEvent, relatedTarget: Element | null = null): boolean {
    const bubbles = type !== "pointerenter" && type !== "pointerleave";
    return el.dispatchEvent(
      new PointerEvent(type, {
        bubbles,
        cancelable: bubbles,
        composed: true,
        view: window,
        clientX: this.at.x,
        clientY: this.at.y,
        pointerId: e?.pointerId ?? 1,
        pointerType: e?.pointerType ?? "mouse",
        isPrimary: true,
        button: e?.button ?? -1,
        buttons: e?.buttons ?? 0,
        relatedTarget,
      }),
    );
  }

  private follow(e: PointerEvent): void {
    this.at = { x: e.clientX, y: e.clientY };
    this.touch = e.pointerType === "touch";
  }

  private moved(e: PointerEvent): void {
    this.follow(e);
    if (this.held && !this.touch) this.feel(chain(nowhere(e.target) ? under(this.at.x, this.at.y) : (e.target as Element)), e);
  }

  private came(e: PointerEvent): void {
    if (e.pointerType === "touch") return;
    this.follow(e);
    if (nowhere(e.target)) return;
    const known = this.owed.has(e.target as Element);
    if (this.held || known) e.stopImmediatePropagation();
  }

  private left(e: PointerEvent): void {
    if (e.pointerType === "touch" || !this.held) return;
    if (!nowhere(e.target)) return e.stopImmediatePropagation();
    // out of the window altogether
    if (e.type !== "pointerleave") return;
    this.at.x = -1;
    this.feel([], e);
  }

  private pressed(e: PointerEvent): void {
    this.follow(e);
    const lost = this.held && nowhere(e.target);
    if (e.type === "pointerdown") this.down = lost ? under(this.at.x, this.at.y) : nowhere(e.target) ? null : (e.target as Element);
    if (!lost || !this.down?.isConnected) return;
    e.stopImmediatePropagation();
    this.send(e.type, this.down, e);
  }

  private clicked(e: PointerEvent): void {
    const { down } = this;
    // a key makes a click, too: that one is none of this
    if (!e.detail) return;
    this.down = null;
    if (!down || !nowhere(e.target)) return;
    const el = under(e.clientX, e.clientY);
    if (!el || !down.isConnected || !(el.contains(down) || down.contains(el))) return;
    e.stopImmediatePropagation();
    if (!(el instanceof HTMLElement)) return;
    // the browser would have done both: what is typed next belongs there
    el.focus({ preventScroll: true });
    el.click();
  }
}
