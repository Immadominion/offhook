// Taking payment. The card page and the card itself belong to the payment company: we only learn that a business has paid, and for how long.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PACK } from './account.mjs';
const E = process.env, base = () => E.PAY_URL || 'https://api.polar.sh';
export const PRICE = { month: 99, pack: 25 };
export const payOn = () => !!(E.PAY_KEY && E.PAY_MONTH);
const call = async (path, body) => { const r = await fetch(base() + path, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(12e3), headers: { authorization: `Bearer ${E.PAY_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`payment company said ${r.status}`); return r.json(); };
export const checkout = async (line, what, back) => (await call('/v1/checkouts/', { products: [what === 'pack' ? E.PAY_PACK : E.PAY_MONTH], external_customer_id: line, metadata: { line, what }, success_url: back })).url;
export const portal = async (line, back) => (await call('/v1/customer-sessions/', { external_customer_id: line, return_url: back })).customer_portal_url;

export function genuine(raw, h, now = Date.now()) {                           // Standard Webhooks: three headers, one shared secret
  const id = h['webhook-id'], at = h['webhook-timestamp'], sig = h['webhook-signature'], s = E.PAY_SECRET; if (!id || !at || !sig || !s || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const want = createHmac('sha256', s.startsWith('whsec_') ? Buffer.from(s.slice(6), 'base64') : s).update(`${id}.${at}.${raw}`).digest();
  return String(sig).split(' ').some((x) => { const [v, b] = x.split(','); const got = Buffer.from(b || '', 'base64'); return v === 'v1' && got.length === want.length && timingSafeEqual(got, want); });
}
// Each of these can arrive twice, late, or in the wrong order.
export function paid(event, store) {
  const { type, data: d } = event || {}; if (!d) return null; const id = d.metadata?.line || d.customer?.external_id, l = store.line(id); if (!l || l.kind !== 'owner') return null;
  const product = d.product_id || d.product?.id, grace = 3 * 864e5, end = (t) => (Date.parse(t) || Date.now() + 31 * 864e5) + grace;
  if (type === 'order.paid') { if (product === E.PAY_PACK && store.once(`order:${d.id}`)) { l.addMinutes(PACK); return { line: l, what: 'pack' }; } if (product === E.PAY_MONTH && store.once(`order:${d.id}`)) { l.paidMonth(end(d.subscription?.current_period_end)); return { line: l, what: 'month' }; } return null; }
  if (product !== E.PAY_MONTH) return null;
  if (type === 'subscription.past_due') l.paidState('past due'); if (type === 'subscription.canceled') l.paidState('ending', Date.parse(d.ends_at || d.current_period_end) || undefined);
  if (type === 'subscription.uncanceled') l.paidState('active'); if (type === 'subscription.revoked') l.paidState('ended', Date.now()); return { line: l, what: type };
}
