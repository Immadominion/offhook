// On a slow connection our voice queues up and arrives late, and later every second. A knock waits in the same queue, so it shows how late we are.
// While we're late, the silence between words isn't sent, and the voice catches up.
export class Pace {
  constructor(now = () => performance.now()) { this.now = now; this.best = Infinity; this.lag = 0; this.asked = 0; this.still = 0; }
  knock() { if (this.asked) return null; return { type: 'knock', t: (this.asked = this.now()) }; }
  back(t) { const took = this.now() - t; this.best = Math.min(this.best, took); this.lag = took - this.best; this.asked = 0; }
  late() { return Math.max(this.lag, this.asked ? this.now() - this.asked - (this.best < 1e9 ? this.best : 800) : 0); }
  skip(piece) { this.still = new Uint8Array(piece).every((v) => (~v & 127) < 32) ? this.still + 1 : 0; return this.still > 15 && this.late() > 500; }   // a third of a second of quiet always goes through, so a pause still sounds like one
}
// One end of a phone line: microphone out, sound in. Used by the caller page and the desk.
export class Line {
  constructor(url, on, hello, { mic = true } = {}) { this.wants = mic; this.pace = new Pace(); this.url = `${url}${url.includes('?') ? '&' : '?'}mic=small`; this.on = on; this.hello = hello; this.playing = []; this.next = 0; }
  async open() {
    if (this.wants) this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (this.dead) { this.mic?.getTracks().forEach((t) => t.stop()); throw new Error('cancelled'); }
    this.ctx = new AudioContext({ sampleRate: 24000 }); await Promise.race([this.ctx.resume(), new Promise((_, no) => setTimeout(() => no(new Error('no sound')), 4000))]);   // a browser that wasn't clicked on never lets sound start, and never says so
    this.out = this.ctx.createAnalyser(); this.out.fftSize = 512; this.wave = new Float32Array(512); this.out.connect(this.ctx.destination);
    const ears = this.wants && this.ctx.audioWorklet.addModule('/mic.js'); if (ears) ears.catch(() => {});          // loads while the line connects
    this.ws = new WebSocket(this.url); this.ws.binaryType = 'arraybuffer';
    this.ws.onmessage = (e) => { if (typeof e.data === 'string') { const m = JSON.parse(e.data); if (m.type === 'knock') return this.pace.back(m.t); if (m.type === 'clear') this.quiet(); this.on(m); } else this.play(e.data); };
    this.ws.onclose = () => { this.on({ type: 'closed' }); this.close(); };
    await new Promise((ok, no) => { this.ws.onopen = ok; this.ws.onerror = () => no(new Error('no line')); });
    if (this.hello) this.send(this.hello); if (!this.wants) return; await ears;                // someone who types still hears the answers
    const src = this.ctx.createMediaStreamSource(this.mic), node = this.node = new AudioWorkletNode(this.ctx, 'mic');
    node.port.onmessage = (e) => { if (!this.muted && this.ws.readyState === 1 && !this.pace.skip(e.data)) this.ws.send(e.data); };
    this.knocks = setInterval(() => { const k = this.pace.knock(); if (k) this.send(k); }, 1000);
    src.connect(node); node.connect(this.ctx.destination);
  }
  play(data) {
    if (!this.ctx) return;
    const pcm = new Int16Array(data), b = this.ctx.createBuffer(1, pcm.length || 1, 24000), ch = b.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    const n = this.ctx.createBufferSource(); n.buffer = b; n.connect(this.out);
    this.next = Math.max(this.ctx.currentTime + 0.03, this.next); n.start(this.next); this.next += b.duration;
    this.playing.push(n); n.onended = () => { this.playing = this.playing.filter((x) => x !== n); };
  }
  level() { if (!this.out || this.dead) return 0; this.out.getFloatTimeDomainData(this.wave); let m = 0; for (const x of this.wave) m += x * x; return Math.min(1, Math.sqrt(m / 512) * 7); }   // how loud the other end is right now, 0 to 1
  quiet() { this.playing.forEach((n) => { try { n.stop(); } catch {} }); this.playing = []; this.next = 0; }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  close() { this.dead = true; clearInterval(this.knocks); this.stopRing(); if (this.ws?.readyState < 2) this.ws.close(); const left = this.ctx ? Math.max(0, this.next - this.ctx.currentTime) : 0; this.mic?.getTracks().forEach((t) => t.stop()); setTimeout(() => this.ctx?.close().catch(() => {}), left * 1000 + 100); }
  ring() {                                                   // the ringing sound while the team's phone rings
    const t = () => { const g = this.ctx.createGain(); g.gain.value = 0.05; g.connect(this.ctx.destination); for (const f of [440, 480]) { const o = this.ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(); o.stop(this.ctx.currentTime + 1.6); } };
    this.stopRing(); this.ringer = setInterval(t, 4000); setTimeout(() => this.ringer && t(), 1800);
  }
  stopRing() { clearInterval(this.ringer); this.ringer = null; }
}
