// Waiting on the scene's own clock (ADR 0113). It runs only while pictures are drawn, so a movement that
// takes several steps goes on where it was when the window comes back, instead of being over unseen.

interface Waiting {
  left: number;
  done: () => void;
}

export class Clock {
  private waiting: Waiting[] = [];

  after(ms: number): Promise<void> {
    return new Promise((done) => this.waiting.push({ left: ms / 1000, done }));
  }

  move(dt: number): void {
    if (!this.waiting.length) return;
    for (const w of this.waiting) w.left -= dt;
    const due = this.waiting.filter((w) => w.left <= 0);
    this.waiting = this.waiting.filter((w) => w.left > 0);
    for (const w of due) w.done();
  }

  /** The scene closes: nobody is left waiting. */
  finish(): void {
    const all = this.waiting;
    this.waiting = [];
    for (const w of all) w.done();
  }
}
