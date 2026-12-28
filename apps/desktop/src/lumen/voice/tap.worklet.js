// Runs beside the sound card, for recorder.ts: the microphone's samples, 2048 at a time. Plain JavaScript and a
// file of its own, for the reason ears.worklet.js gives.
class AthenaTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(2048); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("athena-tap", AthenaTap);
