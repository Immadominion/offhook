// Our pages send the microphone small (web/mic.js). This turns it back into the 24 kHz, 16-bit sound everything else here speaks.
const LOUD = Int16Array.from({ length: 256 }, (_, i) => { const v = ~i & 255, m = ((v & 15) << 3) + 132 << (v >> 4 & 7); return v & 128 ? 132 - m : m - 132; });
export function widener() { let was = 0; return (b) => { const out = Buffer.allocUnsafe(b.length * 4); for (let i = 0; i < b.length; i++) { const v = LOUD[b[i]]; out.writeInt16LE(was + v >> 1, i * 4); out.writeInt16LE(v, i * 4 + 2); was = v; } return out; }; }
