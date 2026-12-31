// Gives a business its own phone number, or takes it back: node tools/number.mjs <line-id> +14155550177   or   node tools/number.mjs <line-id> off
// The number has to be rented in our LiveKit project first. Calls to it then go straight to that business.
import { fileURLToPath } from 'node:url'; import { openStore } from '../server/store.mjs'; import { e164, nice } from '../server/phone.mjs';
const [id, n] = process.argv.slice(2), l = openStore(process.env.DB || fileURLToPath(new URL('../data/offhook.db', import.meta.url))).line(id), number = n === 'off' ? null : e164(n);
if (!l || (n !== 'off' && !number)) { console.error('Usage: node tools/number.mjs <line-id> <+number | off>'); process.exit(1); }
l.ownNumber(number); console.log(number ? `${l.business.name} now answers ${nice(number)}.` : `${l.business.name} has no number of its own now.`);
