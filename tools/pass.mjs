// npm run pass -- <minutes> <how many times it can be used> "who it is for" [days]
// Makes a code that adds minutes: for judges, or for someone who paid by hand. It is shown once and only its fingerprint is saved.
import { fileURLToPath } from 'node:url'; import { openStore } from '../server/store.mjs';
const [m, u, note = '', d] = process.argv.slice(2), minutes = Number(m), uses = Number(u ?? 1), days = Number(d ?? 30);
if (!(Number.isInteger(minutes) && minutes > 0 && minutes <= 5000) || !(Number.isInteger(uses) && uses > 0 && uses <= 200) || !(days > 0 && days <= 365)) { console.error('Like this: npm run pass -- 300 10 "judges" 14\n(minutes, how many businesses can use it, who it is for, days until it stops)'); process.exit(1); }
const code = openStore(process.env.DB || fileURLToPath(new URL('../data/offhook.db', import.meta.url))).makePass({ note, minutes, uses, days }), site = process.env.SITE || 'http://127.0.0.1:5700';
console.log(`${code}\n${minutes} minutes each, for ${uses} business${uses === 1 ? '' : 'es'}, until ${new Date(Date.now() + days * 864e5).toDateString()}.\nLink that uses it: ${site}/setup?code=${code}`);
