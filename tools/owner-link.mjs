// Prints a link that opens our own front desk's office once, for 15 minutes. Used by tools/my-office.sh, which opens it without showing it.
import { fileURLToPath } from 'node:url'; import { openStore } from '../server/store.mjs';
const l = openStore(process.env.DB || fileURLToPath(new URL('../data/offhook.db', import.meta.url))).line('offhook'), person = l.people().find((p) => p.role === 'owner')?.id || l.addPerson({ role: 'owner', name: 'Owner' });
console.log(`${process.env.SITE || 'http://127.0.0.1:5700'}/in/${l.link('device', 15 * 6e4, { person })}`);
