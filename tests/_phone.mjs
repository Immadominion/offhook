// A phone server on this computer, our own server beside it, and people with telephones. Used by phone.mjs and phone-live.mjs.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Room, RoomEvent, AudioSource, AudioStream, AudioFrame, LocalAudioTrack, TrackPublishOptions, TrackSource, TrackKind } from '@livekit/rtc-node'; import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
export const R = 24000, OURS = '+14155550100', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offhook-phone-')), KEY = 'testkey', SECRET = 'a-test-secret-that-is-long-enough-32';
export const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, what, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { const x = await f(); if (x) return x; await nap(25); } throw new Error(`waited too long for ${what}`); };
export const sine = (hz, ms, vol = 9000) => { const a = new Int16Array((R * ms) / 1000); for (let i = 0; i < a.length; i++) a[i] = vol * Math.sin((2 * Math.PI * hz * i) / R); return a; };
// How much of one note is in some sound, from 0 to 1.
export const has = (a, hz) => { if (!a.length) return 0; let re = 0, im = 0, all = 0; for (let i = 0; i < a.length; i++) { const w = (2 * Math.PI * hz * i) / R; re += a[i] * Math.cos(w); im += a[i] * Math.sin(w); all += a[i] * a[i]; } return all ? (2 * (re * re + im * im)) / (a.length * all) : 0; };
export async function open({ LK = 7893, PORT = 5797, env = {} } = {}) {
  const B = `http://127.0.0.1:${PORT}`; fs.writeFileSync(path.join(dir, 'lk.yaml'), `port: ${LK}\nbind_addresses: ["127.0.0.1"]\nrtc: { tcp_port: ${LK + 1}, port_range_start: 52000, port_range_end: 52200, use_external_ip: false, node_ip: 127.0.0.1 }\nkeys: { ${KEY}: ${SECRET} }\nwebhook: { api_key: ${KEY}, urls: ["${B}/phone/hook"] }\nlogging: { level: error }\n`);
const lk = spawn('livekit-server', ['--config', path.join(dir, 'lk.yaml')], { stdio: 'ignore' });
const srv = spawn(process.execPath, ['--no-warnings', 'server/index.mjs'], { env: { ...process.env, PORT, DB: path.join(dir, 't.db'), OWNER_HERE: '0', EMAIL_FROM: '', TELEGRAM_TOKEN: '', SLACK_POST: '', LIVEKIT_URL: `ws://127.0.0.1:${LK}`, LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET, PHONE_NUMBER: OURS, PHONE_MINUTES: '0', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
const bye = () => { lk.kill(); srv.kill(); }; process.on('exit', bye); await new Promise((r) => srv.stdout.once('data', r)); await until(() => fetch(`http://127.0.0.1:${LK}`).then((r) => r.ok, () => 0), 'the phone server');
const rooms = new RoomServiceClient(`http://127.0.0.1:${LK}`, KEY, SECRET); let cookie = '', n = 0;
const api = async (method, p, body) => { const r = await fetch(`${B}/api/${p}`, { method, headers: { 'content-type': 'application/json', origin: B, cookie }, body: body && JSON.stringify(body) }), c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, body: await r.json().catch(() => ({})) }; };

/* somebody with a telephone */
async function ring({ from = '+12025550142', to = OURS } = {}) {
  const name = `call-${++n}-${Math.random().toString(36).slice(2)}`, t = new AccessToken(KEY, SECRET, { identity: `sip_${n}`, attributes: { ...(from ? { 'sip.phoneNumber': from } : {}), 'sip.trunkPhoneNumber': to } }); t.kind = 'sip'; t.addGrant({ roomJoin: true, room: name });
  const room = new Room(), p = { name, room, sound: [], ended: false, at: Date.now(), last: (ms) => { const all = p.sound.slice(-Math.ceil(ms / 20)); return Int16Array.from(all.flatMap((a) => [...a])); } }; room.on(RoomEvent.Disconnected, () => { p.ended = true; });
  room.on(RoomEvent.TrackSubscribed, async (tr) => { if (tr.kind !== TrackKind.KIND_AUDIO) return; p.pickedUp = Date.now() - p.at; for await (const f of new AudioStream(tr, { sampleRate: R, numChannels: 1, frameSizeMs: 20 })) p.sound.push(new Int16Array(f.data)); });
  await room.connect(`ws://127.0.0.1:${LK}`, await t.toJwt(), { autoSubscribe: true }); const src = new AudioSource(R, 1, 5000), tr = LocalAudioTrack.createAudioTrack('mic', src), o = new TrackPublishOptions(); o.source = TrackSource.SOURCE_MICROPHONE; await room.localParticipant.publishTrack(tr, o);
  p.speak = (hz, ms) => p.say(sine(hz, ms)); p.say = async (a) => { for (let i = 0; i < a.length; i += 480) await src.captureFrame(new AudioFrame(((x) => (x.length < 480 ? Int16Array.from({ length: 480 }, (_, k) => x[k] || 0) : x))(a.slice(i, i + 480)), R, 1, 480)); await src.waitForPlayout(); }; p.key = async (d) => { for (const c of d) { await room.localParticipant.publishDtmf(Number(c), c); await nap(60); } }; p.hangUp = () => room.disconnect(); p.hears = (hz, what, ms) => until(() => has(p.last(200), hz) > .5, what || `${hz} Hz`, ms); return p;
}
  return { B, PORT, rooms, bye, ring, api, cookie: () => cookie };
}
