// The web side: one password for everyone, a signed cookie, the run board's API, and share links.
// No user accounts: anyone with the password sees every run, and every run's issues.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkInput } from '../factory/fence.mjs';
import { ROOT } from '../factory/config.mjs';

const WEB = path.join(ROOT, 'web');
const DAY = 24 * 3600 * 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const BOARD_CSP = "default-src 'self'; img-src 'self' data:; frame-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'";
// sandbox: a drawing gets an opaque origin, so even a script that got in could not read the board or its cookie
const DRAWING_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; worker-src blob:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

// What the board may see of a run: never anything typed, because nothing typed is stored.
const PUBLIC_FIELDS = ['id', 'status', 'label', 'area', 'created', 'started', 'finished', 'steps', 'issues', 'usd', 'reason', 'share'];
const view = r => Object.fromEntries(PUBLIC_FIELDS.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
const slug = s => String(s || 'drawing').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'drawing';

export function createApp({ cfg, store, ledger, queue }) {
  const secret = cfg.sessionSecret || crypto.randomBytes(32).toString('hex');
  const sign = v => crypto.createHmac('sha256', secret).update(v).digest('base64url');
  const issue = () => { const exp = String(Date.now() + 7 * DAY); return `${exp}.${sign(exp)}`; };
  const valid = c => {
    const [exp, mac] = String(c || '').split('.');
    if (!exp || !mac || +exp < Date.now()) return false;
    const want = Buffer.from(sign(exp)), got = Buffer.from(mac);
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  };
  const pwHash = crypto.createHash('sha256').update(cfg.password).digest();
  const pwOk = p => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(p || '')).digest(), pwHash);
  const failures = new Map();   // ip -> { n, until }

  const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, v.join('=')]));
  const signedIn = req => valid(cookies(req).pf);
  const sameOrigin = req => { const o = req.headers.origin; return !o || o === `http://${req.headers.host}` || o === `https://${req.headers.host}`; };

  function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
    res.writeHead(status, { 'content-type': type, ...extra });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  }
  const file = (res, name, extra = {}) => {
    const p = path.join(WEB, path.basename(name));
    if (!fs.existsSync(p)) return send(res, 404, { error: 'not found' });
    send(res, 200, fs.readFileSync(p), TYPES[path.extname(p)] || 'application/octet-stream', { 'content-security-policy': BOARD_CSP, ...extra });
  };
  const body = req => new Promise((resolve, reject) => {
    let data = ''; req.on('data', c => { data += c; if (data.length > 4096) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => resolve(data)); req.on('error', reject);
  });

  return http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader('x-frame-options', 'SAMEORIGIN');
    if (cfg.hosted) res.setHeader('strict-transport-security', 'max-age=31536000');
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    try {
      if (req.method === 'GET' && p === '/healthz') return send(res, 200, { ok: true });

      // share links: anyone with the link, when SHARE_PUBLIC is on
      const share = p.match(/^\/d\/([A-Za-z0-9_-]{20,40})$/);
      if (req.method === 'GET' && share) {
        const r = (cfg.sharePublic || signedIn(req)) && store.byShare(share[1]);
        if (!r || !fs.existsSync(store.drawingPath(r.id))) return send(res, 404, 'Not found', 'text/plain');
        return send(res, 200, fs.readFileSync(store.drawingPath(r.id)), TYPES['.html'], { 'content-security-policy': DRAWING_CSP, 'x-robots-tag': 'noindex' });
      }

      if (req.method === 'POST' && p === '/login') {
        const ip = req.socket.remoteAddress, f = failures.get(ip);
        if (f && f.n >= 10 && f.until > Date.now()) return send(res, 429, 'Too many tries. Wait fifteen minutes.', 'text/plain');
        if (!sameOrigin(req)) return send(res, 403, 'Forbidden', 'text/plain');
        // count the guess before reading it, so guesses sent all at once cannot slip past the limit
        failures.set(ip, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 15 * 60_000 });
        const pw = new URLSearchParams(await body(req)).get('password');
        if (!pwOk(pw)) {
          return send(res, 401, fs.readFileSync(path.join(WEB, 'login.html'), 'utf8').replace('<!--error-->', '<p class="error" role="alert">That is not the password.</p>'), TYPES['.html'], { 'content-security-policy': BOARD_CSP });
        }
        failures.delete(ip);
        return send(res, 303, '', 'text/plain', { location: '/', 'set-cookie': `pf=${issue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}${cfg.hosted ? '; Secure' : ''}` });
      }

      if (!signedIn(req)) {
        if (req.method === 'GET' && (p === '/' || p === '/login.css')) return file(res, p === '/' ? 'login.html' : 'login.css');
        return send(res, 401, { error: 'Sign in first.' });
      }

      if (req.method === 'POST' && p === '/logout') return send(res, 303, '', 'text/plain', { location: '/', 'set-cookie': 'pf=; Path=/; Max-Age=0' });
      if (req.method === 'GET' && p === '/') return file(res, 'index.html');
      if (req.method === 'GET' && /^\/[a-z-]+\.(js|css|svg)$/.test(p)) return file(res, p.slice(1));

      if (p.startsWith('/api/') && req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });

      if (req.method === 'GET' && p === '/api/runs') return send(res, 200, { runs: store.list().slice(0, 200).map(view), waiting: queue.waiting() });
      if (req.method === 'GET' && p === '/api/budget') { const s = ledger.state(); return send(res, 200, { spent: s.spent, reserved: s.reserved, left: s.left, cap: s.cap, model: cfg.modelMode }); }
      if (req.method === 'POST' && p === '/api/runs') {
        let place;
        try { place = JSON.parse(await body(req)).place; } catch { return send(res, 400, { reason: 'Send the place as JSON.' }); }
        const c = checkInput(place);
        if (!c.ok) return send(res, 400, { reason: c.reason });
        const q = queue.submit(c.text);
        return q.ok ? send(res, 202, { id: q.id }) : send(res, 429, { reason: q.reason });
      }
      const one = p.match(/^\/api\/runs\/([a-z0-9-]{6,40})(\/drawing|\/picture)?$/);
      if (req.method === 'GET' && one) {
        const r = store.get(one[1]);
        if (!r) return send(res, 404, { error: 'No such run.' });
        if (!one[2]) return send(res, 200, view(r));
        if (r.status !== 'done') return send(res, 404, { error: 'Not drawn.' });   // nothing unchecked is ever served
        const f = one[2] === '/drawing' ? store.drawingPath(r.id) : store.picturePath(r.id);
        if (!fs.existsSync(f)) return send(res, 404, { error: 'Not drawn.' });
        if (one[2] === '/picture') return send(res, 200, fs.readFileSync(f), TYPES['.png'], { 'cache-control': 'private, max-age=3600' });
        const extra = { 'content-security-policy': DRAWING_CSP };
        if (url.searchParams.get('download')) extra['content-disposition'] = `attachment; filename="pocket-city-${slug(r.label)}.html"`;
        return send(res, 200, fs.readFileSync(f), TYPES['.html'], extra);
      }
      return send(res, 404, { error: 'Not found.' });
    } catch (e) {
      console.error('request:', e.message);
      if (!res.headersSent) send(res, 500, { error: 'Something broke.' });
    }
  });
}
