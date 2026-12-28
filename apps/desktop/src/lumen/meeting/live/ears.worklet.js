// Runs beside the sound card, for mic.ts. A frame holds first the microphone, then what she played, `size`
// samples each. Plain JavaScript and a file of its own: the browser is given its address, and the windows'
// content policy lets no script in that was put together as text (ADR 0121).
class AthenaEars extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.size = processorOptions.size;
    this.both = new Float32Array(2 * this.size);
    this.n = 0;
    this.on = true;
    this.port.onmessage = (e) => {
      if (e.data.to) this.to = e.data.to;
      else this.on = false;
    };
  }
  process([mic, hers]) {
    const x = mic && mic[0];
    const y = hers && hers[0];
    if (!x || !this.to) return this.on;
    for (let i = 0; i < x.length; i++) {
      this.both[this.n] = x[i];
      if (y) this.both[this.size + this.n] = y[i];
      if (++this.n < this.size) continue;
      this.to.postMessage(this.both, [this.both.buffer]);
      this.both = new Float32Array(2 * this.size);
      this.n = 0;
    }
    return this.on;
  }
}
registerProcessor("athena-ears", AthenaEars);
