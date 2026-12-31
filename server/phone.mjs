// Real phone calls. The phone company's side (LiveKit) puts each caller in a room of their own and knocks on /phone/hook.
// We walk into that room, and from there it is the same call as any other: sound in, sound out, hang up.
import { readFileSync } from 'node:fs';
import { WebSocket } from 'ws';
import { RATE } from './call.mjs';
import { secret } from './account.mjs';

const env = process.env, LIMIT = Number(env.PHONE_MINUTES ?? 50), ROOM = 'call-';                                       // the free plan has 50 minutes of phone calls a month. 0 is no limit
export const e164 = (t) => { const d = String(t || '').replace(/[^\d+]/g, ''), n = /^\+/.test(d) ? d : /^1\d{10}$/.test(d) ? `+${d}` : /^\d{10}$/.test(d) ? `+1${d}` : `+${d}`; return /^\+\d{7,15}$/.test(n) ? n : null; };
export const nice = (n) => (/^\+1\d{10}$/.test(n || '') ? `+1 ${n.slice(2, 5)} ${n.slice(5, 8)} ${n.slice(8)}` : n || '');
export const NUMBER = e164(env.PHONE_NUMBER);
export const phoneOn = () => !!(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET && NUMBER);

const FRAME = RATE / 50, BYTES = FRAME * 2;                                     // 20 ms of sound
const samples = (buf) => { const a = new Int16Array(buf.length >> 1); new Uint8Array(a.buffer).set(buf.subarray(0, a.length * 2)); return a; };   // copied, because a slice of a buffer can start on an odd byte
// What a caller hears while the team's phone rings: the same two notes the US network uses, two seconds on, four off.
const ringback = (at) => { const a = new Int16Array(FRAME); for (let i = 0; i < FRAME; i++) { const t = (at + i) / RATE, in6 = t % 6, edge = Math.min(1, in6 / .01, Math.max(0, 2 - in6) / .01); if (in6 < 2) a[i] = 1500 * edge * (Math.sin(2 * Math.PI * 440 * t) + Math.sin(2 * Math.PI * 480 * t)); } return a; };
let sorry; const closed = () => (sorry ??= readFileSync(new URL('./closed.pcm', import.meta.url)));     // "Sorry, nobody can answer right now…", said once by the same voice and kept

// `begin(line, caller, leg)` starts a call and gives it back, or says why it can't: { why }.
export function makePhone({ store, SITE, begin, missed }) {
  const seen = new Map(), stay = secret(); let sdk, rtc, receiver, rooms, awake = null, live = 0;
  const load = async () => { env.NODE_ENV ??= 'production'; /* or its log is full of chatter */ rtc ??= await import('@livekit/rtc-node'); sdk ??= await import('livekit-server-sdk'); receiver ??= new sdk.WebhookReceiver(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET); rooms ??= new sdk.RoomServiceClient(env.LIVEKIT_URL.replace(/^ws/, 'http'), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET); };
  setInterval(() => { for (const [k, t] of seen) if (t < Date.now() - 36e5) seen.delete(k); }, 6e5).unref();

  // The machine goes to sleep when nobody is connected to it, and a phone call connects us outwards only. So we hold our own door open while one is going.
  function keepAwake(by) { live += by; if (live > 0 && !awake && SITE.startsWith('https')) { const w = awake = new WebSocket(`${SITE.replace(/^http/, 'ws')}/stay?k=${stay}`), t = setInterval(() => w.readyState === 1 && w.ping(), 15e3); w.on('error', () => {}); w.on('close', () => { clearInterval(t); if (awake === w) { awake = null; if (live > 0) setTimeout(() => keepAwake(0), 500); } }); } if (live <= 0 && awake) { const w = awake; awake = null; w.close(); } }

  async function answer(name) {
    if (seen.has(name)) return; seen.set(name, Date.now()); await load(); const { Room, RoomEvent, AudioSource, AudioStream, AudioFrame, LocalAudioTrack, TrackPublishOptions, TrackSource, ParticipantKind, TrackKind } = rtc;
    const room = new Room(), t = new sdk.AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, { identity: 'offhook', ttl: '3h' }); t.addGrant({ roomJoin: true, room: name, canPublish: true, canSubscribe: true }); keepAwake(1); const from = Date.now();
    let call = null, over = false, picked = null, hold = Buffer.alloc(0), pumping = false, ringer = null, tone = 0, keyed = '', keyTimer, lastIn = 0, filler;
    const source = new AudioSource(RATE, 1, 400), track = LocalAudioTrack.createAudioTrack('voice', source), push = (a) => (over ? null : source.captureFrame(new AudioFrame(a, RATE, 1, a.length)).catch(() => {}));
    // The caller hears ringing until there is something to hear. Then we pick up, and wait for their side to be listening before the first word.
    const pickUp = () => (picked ??= (async () => { const listening = new Promise((ok) => { room.once(RoomEvent.LocalTrackSubscribed, ok); setTimeout(ok, 2500); }); const o = new TrackPublishOptions(); o.source = TrackSource.SOURCE_MICROPHONE; await room.localParticipant.publishTrack(track, o); await listening; await new Promise((ok) => setTimeout(ok, 250)); })().catch((e) => { console.error('phone: could not pick up', e.message); end(); }));
    const pump = async () => { if (pumping) return; pumping = true; await pickUp(); while (hold.length >= BYTES && !over) { const n = Math.min(hold.length - (hold.length % BYTES), BYTES * 5), part = samples(hold.subarray(0, n)); hold = hold.subarray(n); await push(part); } pumping = false; };
    const quiet = () => { clearInterval(ringer); ringer = null; };
    const leg = {
      audio(buf) { hold = hold.length ? Buffer.concat([hold, buf]) : buf; pump(); },
      clear() { hold = Buffer.alloc(0); source.clearQueue(); },
      event(o) {
        if (o.type === 'spoke' && hold.length % BYTES) leg.audio(Buffer.alloc(BYTES - (hold.length % BYTES)));                           // the last few milliseconds of a sentence
        if (o.type === 'ringing') { quiet(); tone = 0; ringer = setInterval(async () => { while (ringer && !hold.length && !pumping && source.queuedDuration < 120) { await push(ringback(tone)); tone += FRAME; } }, 40); }
        if (['answered', 'nobody', 'person'].includes(o.type)) quiet();
      },
      hangup() { const wait = () => (hold.length || source.queuedDuration > 20 ? setTimeout(wait, 60) : setTimeout(end, 350)); wait(); }          // they hear the goodbye to its end
    };
    async function end() {
      if (over) return; over = true; quiet(); clearInterval(filler); clearTimeout(keyTimer); const c = call; call = null; c?.finish(); store.addSpent('phone', Math.ceil((Date.now() - from) / 6e4)); keepAwake(-1);
      await rooms.deleteRoom(name).catch(() => {}); await room.disconnect().catch(() => {}); await source.close().catch(() => {});                                              // the room going away is what hangs up their phone
    }
    // Nobody can take this call. They're told, and the business still gets the number.
    const turnAway = (line, caller, why) => { missed(line, caller, why); leg.audio(closed()); leg.hangup(); };
    const connect = async (line, caller) => { const r = await begin(line, caller, leg); if (over) return r.finish?.(); if (r.why) return turnAway(line, caller, r.why); call = r; };

    try {
      room.on(RoomEvent.Disconnected, end); await room.connect(env.LIVEKIT_URL, await t.toJwt(), { autoSubscribe: true, dynacast: false });
      const isCaller = (p) => p.kind === ParticipantKind.SIP, find = () => [...room.remoteParticipants.values()].find(isCaller), who = find() || await new Promise((ok) => { const f = (p) => isCaller(p) && ok(p); room.on(RoomEvent.ParticipantConnected, f); setTimeout(() => ok(find()), 6000); });
      if (!who) return end(); room.on(RoomEvent.ParticipantDisconnected, (p) => p.identity === who.identity && end());
      const caller = e164(who.attributes['sip.phoneNumber']), called = e164(who.attributes['sip.trunkPhoneNumber']), own = store.byNumber(called), listen = async (tr) => { if (tr.kind !== TrackKind.KIND_AUDIO) return; for await (const f of new AudioStream(tr, { sampleRate: RATE, numChannels: 1, frameSizeMs: 20 })) { lastIn = Date.now(); if (picked) call?.fromCaller(Buffer.from(f.data.buffer, f.data.byteOffset, f.data.byteLength)); } };
      room.on(RoomEvent.TrackSubscribed, (tr, _, p) => p.identity === who.identity && listen(tr).catch(() => {})); for (const pub of who.trackPublications.values()) if (pub.track) listen(pub.track).catch(() => {});
      filler = setInterval(() => { if (call && picked && Date.now() - lastIn > 300) call.fromCaller(Buffer.alloc(BYTES * 5)); }, 100);                                         // a phone on mute sends nothing, and the voice needs to hear the silence to know they've finished
      // Our own number answers as us. Key in a business's four digits and you're through to that line instead, so an owner can ring theirs before it has a number.
      if (!own) room.on(RoomEvent.DtmfReceived, (_, digit) => {
        if (!/^\d$/.test(digit) || !call || call.line.id !== 'offhook' || call.state !== 'talking') return; if (!keyed) leg.clear(); keyed += digit; clearTimeout(keyTimer); keyTimer = setTimeout(() => { keyed = ''; }, 6000); if (keyed.length < 4) return;
        const to = store.byCode(keyed); keyed = ''; if (!to) return call.say('That code doesn’t belong to a line. Try it again, or just tell me what you need.'); const c = call; call = null; c.leave(); leg.clear(); connect(to, caller).catch(trouble);
      });
      await connect(own || store.line('offhook'), caller);
    } catch (e) { trouble(e); }
    function trouble(e) { console.error('phone trouble', e.message); end(); }
  }

  return {
    stay: (k) => k === stay,
    // Shown on the pages only while it would really be answered. The last 15 minutes of the month are kept for people who already have the number.
    shown: () => (phoneOn() && (!LIMIT || store.spentMonth('phone') < LIMIT - 15) ? NUMBER : null),
    async hook(raw, auth) { await load(); let e; try { e = await receiver.receive(raw, auth); } catch { return false; } if (e.event === 'room_started' || e.event === 'participant_joined') { const n = e.room?.name || ''; if (n.startsWith(ROOM)) answer(n); } return true; }
  };
}
