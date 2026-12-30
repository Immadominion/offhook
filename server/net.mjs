// Going out to addresses other people typed in. Only https, only the public internet, never inside our own network, and never following a redirect to somewhere else.
import https from 'node:https'; import http from 'node:http'; import dns from 'node:dns'; import { BlockList, isIP } from 'node:net';
const in4 = new BlockList(), in6 = new BlockList();   // two lists, because one mixed list treats every ordinary address as a mapped one and blocks it
for (const x of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4']) { const [a, n] = x.split('/'); in4.addSubnet(a, +n, 'ipv4'); }
for (const x of ['::/96', '::ffff:0:0/96', '64:ff9b::/96', '64:ff9b:1::/48', '100::/64', '2001::/23', '2001:db8::/32', '2002::/16', 'fc00::/7', 'fe80::/10', 'fec0::/10', 'ff00::/8']) { const [a, n] = x.split('/'); in6.addSubnet(a, +n, 'ipv6'); }
export const isPublic = (ip) => { const v = isIP(ip); return v === 4 ? !in4.check(ip, 'ipv4') : v === 6 ? !in6.check(ip, 'ipv6') : false; };
// The address is checked at the moment of connecting, so a name can't point somewhere safe first and somewhere else a second later.
const lookup = (host, o, cb) => dns.lookup(host, { ...o, all: true }, (e, list) => { if (e) return cb(e); const good = list.filter((x) => isPublic(x.address)); if (!good.length) return cb(Object.assign(new Error('Not a public address'), { code: 'EPRIVATE' })); o.all ? cb(null, good) : cb(null, good[0].address, good[0].family); });

export function address(text) {                                               // → a URL we are willing to call, or null
  let u; try { u = new URL(String(text || '').trim()); } catch { return null; } const host = u.hostname.replace(/^\[|\]$/g, '');
  if (u.protocol !== 'https:' || u.username || u.password || !host.includes('.') && !host.includes(':') || (isIP(host) && !isPublic(host)) || /\.(?:local|localhost|internal|home|lan|test|example|invalid)$/i.test(host) || u.href.length > 2000) return null; return u;
}
// STANDIN is for tests on this computer: everything that would go out goes to one local server instead, with the real address in the path.
const standin = () => (['127.0.0.1', undefined, ''].includes(process.env.HOST) && process.env.STANDIN) || null;
export function go(url, { method = 'GET', headers = {}, body, ms = 7000, max = 65536, hops = 0 } = {}) {
  return new Promise((ok, no) => {
    const u = address(url); if (!u) return no(Object.assign(new Error('That address can’t be used.'), { code: 'EADDRESS' })); const s = standin(), to = s ? new URL(`${s}/${u.host}${u.pathname}${u.search}`) : u, data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const q = (s ? http : https).request(to, { method, ...(s ? {} : { lookup }), agent: false, headers: { 'user-agent': 'offhook/1', accept: '*/*', ...(data ? { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length } : {}), ...headers } }, (r) => {
      if (hops > 0 && r.statusCode >= 301 && r.statusCode <= 308 && r.headers.location) { r.resume(); clearTimeout(t); let next; try { next = new URL(r.headers.location, u).href; } catch { return no(new Error('Bad redirect')); } return go(next, { method, headers, body, ms, max, hops: hops - 1 }).then(ok, no); }
      const a = []; let n = 0; r.on('data', (d) => { n += d.length; if (n > max) { q.destroy(new Error('Too much came back')); } else a.push(d); }); r.on('end', () => { clearTimeout(t); ok({ status: r.statusCode, headers: r.headers, text: Buffer.concat(a).toString() }); }); r.on('error', no);
    }); const t = setTimeout(() => q.destroy(Object.assign(new Error('No answer in time'), { code: 'ETIMEDOUT' })), ms); q.on('error', (e) => { clearTimeout(t); no(e); }); q.end(data || undefined);
  });
}

// Who is this, for counting? One home or phone on IPv6 owns 2^64 addresses and can use a new one every time, so all of them count as one.
export function person(address) {
  const a = String(address || '').split('%')[0]; if (!a.includes(':')) return a; let h; try { h = new URL(`http://[${a}]`).hostname.slice(1, -1); } catch { return 'unknown'; }
  const [left, right] = h.split('::').map((x) => (x ? x.split(':') : [])), all = right ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left, n = all.map((x) => parseInt(x, 16));
  if (n.slice(0, 5).every((x) => !x) && n[5] === 0xffff) return [n[6] >> 8, n[6] & 255, n[7] >> 8, n[7] & 255].join('.');      // an ordinary address, written the new way
  return `${all.slice(0, 4).join(':')}::/64`;
}
// Some providers hand out a bigger block, so making new lines is also counted for the block 65,536 of those homes would share.
export const wide = (person) => (person.endsWith('::/64') ? `${person.split(':').slice(0, 3).join(':')}::/48` : `${person} `);
