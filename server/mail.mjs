// Email: who has a caller, what was booked, and links to sign in. Off until EMAIL_FROM and either a key or an address that adds the key itself (a Sprites connector) are set.
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), one = (t) => String(t).replace(/[\r\n]+/g, ' ').slice(0, 180);
export const mailOn = () => !!(process.env.EMAIL_FROM && (process.env.EMAIL_KEY || process.env.EMAIL_URL));
const page = ({ title, text, button, foot }) => `<!doctype html><html><body style="margin:0;background:#fff;color:#000;font:17px/1.5 Arial,Helvetica,sans-serif"><div style="max-width:520px;margin:0 auto;padding:32px 24px"><p style="font-weight:700;font-size:18px;margin:0 0 28px">Offhook</p><h1 style="font-size:28px;line-height:1.15;letter-spacing:-.02em;margin:0 0 14px">${esc(title)}</h1><p style="margin:0 0 26px;white-space:pre-line">${esc(text)}</p>${button ? `<p style="margin:0 0 26px"><a href="${esc(button.url)}" style="display:inline-block;background:#000;color:#fff;text-decoration:none;font-weight:700;border-radius:99px;padding:15px 26px">${esc(button.text)}</a></p>` : ''}<p style="margin:0;color:#5b5b5b;font-size:14px">${esc(foot || '')}</p></div></body></html>`;
export async function mail(to, m) {                                           // m = { title, text, button, foot, files, id }
  if (!mailOn()) return { ok: false, trouble: 'Email isn’t switched on yet.' };
  for (const wait of [0, 1500]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetch(process.env.EMAIL_URL || 'https://api.resend.com/emails', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(9000), headers: { 'content-type': 'application/json', ...(process.env.EMAIL_KEY ? { authorization: `Bearer ${process.env.EMAIL_KEY}` } : {}), ...(m.id ? { 'idempotency-key': m.id } : {}) },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: one(m.title), html: page(m), text: [m.title, m.text, m.button && `${m.button.text}: ${m.button.url}`, m.foot].filter(Boolean).join('\n\n'), ...(m.files ? { attachments: m.files.map((f) => ({ filename: f.name, content: Buffer.from(f.text).toString('base64'), content_type: f.type })) } : {}) }) });
      if (r.ok) return { ok: true }; console.error('email said', r.status); if (r.status < 500 && r.status !== 429) return { ok: false, trouble: 'The email was refused.' };
    } catch (e) { console.error('email trouble', e.name); }
  }
  return { ok: false, trouble: 'The email didn’t go out.' };
}
