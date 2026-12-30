// Sends the microphone out in 20 ms pieces, small enough for a weak connection: half the samples, one byte each (μ-law). 96 kbit/s instead of 384, and still clearer than a phone. server/small.mjs undoes it.
const small = (x) => { let v = Math.max(-1, Math.min(1, x)) * 32635 | 0; const sign = v < 0 ? 128 : 0; v = Math.abs(v) + 132; const e = 24 - Math.clz32(v); return ~(sign | e << 4 | v >> e + 3 & 15) & 255; };
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Uint8Array(240); this.n = 0; this.h = new Float32Array(7); this.odd = false; }
  process([input]) {
    const ch = input[0], h = this.h; if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      h.copyWithin(0, 1); h[6] = ch[i]; if ((this.odd = !this.odd)) continue;
      this.buf[this.n++] = small((h[2] + h[4]) * 9 / 32 - (h[0] + h[6]) / 32 + h[3] / 2);   // anything too high to survive halving is taken out first
      if (this.n === 240) { this.port.postMessage(this.buf.slice().buffer); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
