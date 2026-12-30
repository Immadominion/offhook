// Our own front desk reaches us in Slack through the connector on the machine it runs on. The connector holds the key and adds it on the way out, so there is no Slack key here.
// SLACK_POST is the connector's address for chat.postMessage. Customers connect their own Slack in their office instead (reach.mjs).
import { APPS } from './reach.mjs';
export const slackOn = () => !!(process.env.SLACK_POST && process.env.SLACK_CHANNEL);
export async function slack(m) {                                              // → { ok, trouble? }
  const body = JSON.stringify({ channel: process.env.SLACK_CHANNEL, ...APPS.slack.send({}, m).body }); let trouble = '';
  for (const wait of m.event === 'person' ? [0, 900] : [0, 2500, 15000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetch(process.env.SLACK_POST, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json; charset=utf-8' }, body, signal: AbortSignal.timeout(m.event === 'person' ? 5000 : 9000) }), o = await r.json().catch(() => ({}));
      if (r.ok && o.ok) return { ok: true }; trouble = o.error || `answered ${r.status}`; if (r.status < 500 && r.status !== 429) break;                     // Slack says no with a 200 and a reason
    } catch (e) { trouble = e.name; }
  }
  console.error('slack trouble', String(trouble).slice(0, 80)); return { ok: false, trouble: 'Slack didn’t take the message.' };
}
