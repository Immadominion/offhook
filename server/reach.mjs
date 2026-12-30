// Reaching the team in the app they already use. Each app needs one address from its owner, and gets a short message with one link that does the rest.
import { createHmac } from 'node:crypto';
import { address, go } from './net.mjs';
const html = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
const on = (hosts, path) => (text) => { const u = address(text); return u && hosts.some((h) => (h.startsWith('.') ? u.hostname.endsWith(h) : u.hostname === h)) && path.test(u.pathname) ? { url: u.href } : null; };
const own = (path) => (text) => { const u = address(text); return u && path.test(u.pathname) ? { url: u.href } : null; };
const post = (body) => (a, m) => ({ url: a.url, body: body(m) });
const plain = (t) => t.replace(/[\[\]()*_~`#|\\]/g, ' ').replace(/ {2,}/g, ' ');   // a caller's words must not turn into links or bold text

// name, how to connect it, which addresses are right, and what a message looks like there. m = { event, title, text, button: { text, url } }
export const APPS = {
  slack: { name: 'Slack', ask: 'Webhook address', like: 'https://hooks.slack.com/services/…', steps: ['Open api.slack.com/apps and choose Create New App, then From scratch.', 'Open Incoming Webhooks and switch it on.', 'Choose Add New Webhook to Workspace and pick the channel.', 'Copy the address it gives you and paste it here.'],
    check: on(['hooks.slack.com', 'hooks.slack-gov.com'], /^\/(?:services|workflows|triggers)\/\S+/), send: post((m) => ({ text: `${html(m.title)}: ${html(m.text)}`, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `*${html(plain(m.title))}*\n${html(cut(m.text, 2500))}` } }, { type: 'section', text: { type: 'mrkdwn', text: `*<${m.button.url}|${html(m.button.text)}>*` } }], unfurl_links: false })) },
  teams: { name: 'Microsoft Teams', ask: 'Workflow address', like: 'https://….api.powerplatform.com/…', steps: ['In Teams, open Workflows and search for “webhook”.', 'Pick “Send webhook alerts to a channel”, or to a chat.', 'Choose the channel and save.', 'Copy the address it gives you and paste it here.'],
    check: on(['.api.powerplatform.com', '.logic.azure.com'], /\/workflows\//), send: post((m) => ({ type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: { $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.2', body: [{ type: 'TextBlock', text: plain(m.title), weight: 'Bolder', size: 'Medium', wrap: true }, { type: 'TextBlock', text: plain(cut(m.text, 2500)).replace(/\n/g, '\n\n'), wrap: true }], actions: [{ type: 'Action.OpenUrl', title: m.button.text, url: m.button.url }] } }] })) },
  telegram: { name: 'Telegram', join: true, steps: ['Open the link on the phone that should ring.', 'Press Start. For a group, choose the group and add it.'],
    send: (a, m) => ({ url: `https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN}/sendMessage`, body: { chat_id: a.chat, parse_mode: 'HTML', text: `<b>${html(m.title)}</b>\n${html(cut(m.text, 3000))}${m.event === 'person' ? '\n\nReply to this message and the caller hears it.' : ''}${/^https:/.test(m.button.url) ? '' : `\n${html(m.button.url)}`}`, link_preview_options: { is_disabled: true }, ...(/^https:/.test(m.button.url) ? { reply_markup: { inline_keyboard: [[{ text: m.button.text, url: m.button.url }]] } } : {}) } }) },
  discord: { name: 'Discord', ask: 'Webhook address', like: 'https://discord.com/api/webhooks/…', steps: ['In your server, open Server Settings, then Integrations, then Webhooks.', 'Make a new webhook and pick the channel.', 'Copy its address and paste it here.'],
    check: on(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'], /^\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+/), send: (a, m) => { const u = new URL(a.url); u.search = '?with_components=true&wait=true'; return { url: u.href, body: { content: `**${plain(m.title)}**\n${plain(cut(m.text, 1500))}`, allowed_mentions: { parse: [] }, components: [{ type: 1, components: [{ type: 2, style: 5, label: m.button.text, url: m.button.url }] }] } }; } },
  gchat: { name: 'Google Chat', ask: 'Webhook address', like: 'https://chat.googleapis.com/v1/spaces/…', steps: ['In Chat on the web, open the space and click its name.', 'Choose Apps & integrations, then Add webhooks, and save.', 'Copy the link and paste it here. This needs a Google Workspace account.'],
    check: (t) => { const a = on(['chat.googleapis.com'], /^\/v1\/spaces\/[\w-]+\/messages$/)(t); return a && /[?&]key=/.test(a.url) && /[?&]token=/.test(a.url) ? a : null; }, send: post((m) => ({ cardsV2: [{ cardId: 'offhook', card: { header: { title: m.title }, sections: [{ widgets: [{ textParagraph: { text: html(cut(m.text, 2500)).replace(/\n/g, '<br>') } }, { buttonList: { buttons: [{ text: m.button.text, onClick: { openLink: { url: m.button.url } } }] } }] }] } }] })),
    again: post((m) => ({ text: `*${plain(m.title).replace(/[<>]/g, '')}*\n${plain(cut(m.text, 2500)).replace(/[<>]/g, '')}\n<${m.button.url}|${m.button.text}>` })) },
  email: { name: 'Email', ask: 'Email address', like: 'you@yourcompany.com', steps: ['Type the address. We send it one link to open, so nobody gets calls they didn’t ask for.'] },
  mattermost: { name: 'Mattermost', ask: 'Webhook address', like: 'https://chat.yourcompany.com/hooks/…', steps: ['Open the product menu, then Integrations, then Incoming Webhooks.', 'Add one, pick the channel and save.', 'Copy its address and paste it here.'],
    check: own(/\/hooks\/\w+$/), send: post((m) => ({ text: `**${plain(m.title)}**\n${plain(cut(m.text, 3000)).replace(/@/g, '@\u200b')}\n[${m.button.text}](${m.button.url})` })) },
  rocketchat: { name: 'Rocket.Chat', ask: 'Webhook address', like: 'https://chat.yourcompany.com/hooks/…/…', steps: ['As an admin, open Workspace, then Integrations, and make a new incoming one.', 'Switch it on, pick the channel and save.', 'Copy its address and paste it here.'],
    check: own(/\/hooks\/[\w-]+\/[\w-]+$/), send: post((m) => ({ text: `*${plain(m.title)}*\n${plain(cut(m.text, 3000)).replace(/@/g, '@\u200b')}`, attachments: [{ title: m.button.text, title_link: m.button.url }] })) },
  ntfy: { name: 'Phone alert', make: true, steps: ['Install the free app ntfy on your phone.', 'Add a subscription and type the name below exactly. Keep it private: anyone who has it can read your alerts.'],
    send: (a, m) => ({ url: 'https://ntfy.sh/', body: { topic: a.topic, title: m.title, message: cut(m.text, 1200), priority: m.event === 'person' ? 5 : 3, click: m.button.url, actions: [{ action: 'view', label: m.button.text, url: m.button.url }] } }) },
  webhook: { name: 'Your own system', ask: 'Address to send to', like: 'https://yourcompany.com/offhook', steps: ['Any address that takes a POST works: your own chat, a phone system, Zapier, Make or n8n.', 'We sign every message, so you can check it came from us. The docs show how, and how to send an answer back to the caller.'],
    check: own(/./), send: (a, m) => { const at = Math.floor(Date.now() / 1000), body = JSON.stringify({ event: m.event, at: new Date().toISOString(), business: m.business, title: m.title, text: m.text, link: m.button.url, ...(m.reply ? { reply: m.reply } : {}), ...(m.data || {}) }); return { url: a.url, body, headers: { 'offhook-signature': `t=${at},v1=${createHmac('sha256', a.key).update(`${at}.${body}`).digest('hex')}` } }; } }
};
// What the owner sees of a saved address: enough to know which one it is, never enough to use it.
export const mask = (c, boss) => (c.kind === 'email' ? c.address.email : c.kind === 'ntfy' ? (boss ? c.address.topic : `…${c.address.topic.slice(-4)}`) : c.kind === 'telegram' ? '' : (() => { const u = new URL(c.address.url); return `${u.hostname}/…${u.href.slice(-4)}`; })());

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
// → { ok, id?, gone?, trouble? }. Someone waiting on the line gets one quick second try. Everything else is tried three times.
export async function deliver(c, m, mail) {
  const app = APPS[c.kind], tries = m.event === 'person' ? [0, 900] : [0, 2500, 15000]; let trouble = '', shape = app.send;
  if (c.kind === 'email') return mail(c.address.email, m);
  for (const wait of tries) {
    if (wait) await nap(wait); let r; try { const { url, body, headers } = shape(c.address, m); r = await go(url, { method: 'POST', body, headers, ms: m.event === 'person' ? 5000 : 9000 }); } catch (e) { trouble = e.code === 'EADDRESS' || e.code === 'EPRIVATE' ? `${app.name} is set to an address we can’t reach from here.` : `${app.name} didn’t answer.`; if (e.code === 'EPRIVATE') return { ok: false, trouble }; continue; }
    if (r.status >= 200 && r.status < 300) { let id; if (c.kind === 'telegram') try { id = JSON.parse(r.text).result.message_id; } catch {} return { ok: true, id }; }
    if (r.status === 400 && app.again && shape !== app.again) { shape = app.again; try { const x = shape(c.address, m), r2 = await go(x.url, { method: 'POST', body: x.body }); if (r2.status < 300) return { ok: true }; } catch {} }
    if (c.kind === 'telegram') { try { const o = JSON.parse(r.text); if (o.parameters?.migrate_to_chat_id) return { ok: false, moved: o.parameters.migrate_to_chat_id, trouble: 'The Telegram group moved.' }; } catch {} }
    if ([401, 403, 404, 410].includes(r.status)) return { ok: false, gone: true, trouble: `${app.name} says this connection was removed. Connect it again.` };
    if (r.status === 429) { trouble = `${app.name} says there were too many messages.`; const s = Number(r.headers['retry-after']) || 1; if (s > (m.event === 'person' ? 3 : 60)) break; await nap(s * 1000); continue; }
    trouble = `${app.name} refused the message (${r.status}).`; if (r.status < 500) break;
  }
  return { ok: false, trouble };
}
