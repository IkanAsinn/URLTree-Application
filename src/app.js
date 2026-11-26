'use strict';

const path = require('path');
const express = require('express');
const multer = require('multer');
const { renderPage } = require('./render');
const { sanitizeSite, FONTS, ENUMS, LIMITS } = require('./schema');
const { PRESETS } = require('./defaults');
const { PLATFORMS, ICONS } = require('./icons');
const { EXT } = require('./repo');

const COOKIE = 'urltree_session';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_UPLOAD = 5 * 1024 * 1024;
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|curl|wget|python|headless/i;

const CSP = [
  "default-src 'self'",
  "img-src 'self' https: data: blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "script-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Checks the file's real signature, not just the client-supplied MIME type. */
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 4, 8) === 'ftyp' && /^avi[fs]$/.test(buf.toString('ascii', 8, 12))) return 'image/avif';
  return null;
}

/** Fixed-window, in-memory limiter keyed by IP. */
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    let h = hits.get(key);
    if (!h || h.reset < now) h = { count: 0, reset: now + windowMs };
    h.count += 1;
    hits.set(key, h);
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    if (h.count > max) {
      res.set('Retry-After', Math.ceil((h.reset - now) / 1000));
      return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    }
    next();
  };
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function createApp({ repo, auth, secureCookies = process.env.NODE_ENV === 'production', trustProxy, log = console } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
    });
    next();
  });

  const setSessionCookie = (res, token, maxAge) =>
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: secureCookies, path: '/', maxAge });

  // ---------- Public ----------

  app.get(
    '/',
    wrap(async (req, res) => {
      const site = await repo.getSite();
      res.set('Cache-Control', 'no-cache').type('html').send(renderPage(site));
      if (!BOT_UA.test(req.get('user-agent') || '') && req.get('purpose') !== 'prefetch') {
        repo.recordView().catch((e) => log.error('recordView failed:', e.message));
      }
    })
  );

  app.post(
    '/api/click/:id',
    rateLimit({ windowMs: 60_000, max: 120 }),
    wrap(async (req, res) => {
      const site = await repo.getSite();
      if (site.links.some((l) => l.id === req.params.id && l.type === 'link')) {
        await repo.recordClick(req.params.id);
      }
      res.status(204).end();
    })
  );

  app.get(
    '/img/:name',
    wrap(async (req, res) => {
      if (!/^[a-f0-9]{32}\.(png|jpg|gif|webp|avif)$/.test(req.params.name)) return res.status(404).end();
      const img = await repo.getImage(req.params.name);
      if (!img) return res.status(404).end();
      res.set({ 'Content-Type': img.mime, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(img.data);
    })
  );

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin', 'index.html')));
  app.use(express.static(PUBLIC_DIR, { index: false, maxAge: '1h' }));

  // ---------- Auth ----------

  const api = express.Router();
  api.use(express.json({ limit: '512kb' }));

  // Mutating API calls must carry a custom header. Browsers can't add one
  // cross-site without a CORS preflight (which we never allow), so together
  // with SameSite=Strict cookies this blocks CSRF.
  api.use((req, res, next) => {
    if (req.method !== 'GET' && req.get('x-urltree') !== '1') return res.status(403).json({ error: 'Missing CSRF header' });
    next();
  });

  api.use(
    wrap(async (req, res, next) => {
      req.token = parseCookies(req.headers.cookie)[COOKIE];
      req.user = await auth.userForToken(req.token);
      next();
    })
  );

  api.post(
    '/auth/login',
    rateLimit({ windowMs: 15 * 60_000, max: 10 }),
    wrap(async (req, res) => {
      const { email, password } = req.body || {};
      const result = await auth.login(email, password);
      if (!result) return res.status(401).json({ error: 'Incorrect email or password' });
      setSessionCookie(res, result.token, result.maxAge);
      res.json({ user: { email: result.user.email } });
    })
  );

  api.post(
    '/auth/logout',
    wrap(async (req, res) => {
      await auth.logout(req.token);
      res.clearCookie(COOKIE, { path: '/' });
      res.json({ ok: true });
    })
  );

  api.get(
    '/auth/me',
    wrap(async (req, res) => {
      if (req.user) return res.json({ user: { email: req.user.email } });
      res.json({ user: null, needsSetup: (await auth.countAdmins()) === 0 });
    })
  );

  // ---------- Admin ----------

  const admin = express.Router();
  admin.use((req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Not signed in' })));

  admin.get('/meta', (req, res) => {
    res.json({
      presets: PRESETS,
      fonts: FONTS,
      enums: ENUMS,
      limits: LIMITS,
      platforms: Object.fromEntries(
        Object.entries(PLATFORMS).map(([k, p]) => [k, { label: p.label, placeholder: p.placeholder, icon: ICONS[k] }])
      ),
    });
  });

  admin.get(
    '/site',
    wrap(async (req, res) => res.json(await repo.getSite()))
  );

  admin.put(
    '/site',
    wrap(async (req, res) => {
      const site = sanitizeSite(req.body);
      await repo.saveSite(site);
      res.json(site);
    })
  );

  admin.post('/preview', (req, res) => {
    res.type('html').send(renderPage(sanitizeSite(req.body), { preview: true }));
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1 } });
  admin.post(
    '/upload',
    upload.single('file'),
    wrap(async (req, res) => {
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
      const mime = sniffImage(req.file.buffer);
      if (!mime || !EXT[mime]) return res.status(415).json({ error: 'Use a PNG, JPEG, GIF, WebP or AVIF image' });
      res.json({ url: await repo.saveImage(req.file.buffer, mime) });
    })
  );

  admin.get(
    '/stats',
    wrap(async (req, res) => {
      const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
      res.json(await repo.getStats(days));
    })
  );

  admin.delete(
    '/stats',
    wrap(async (req, res) => {
      await repo.resetStats();
      res.json({ ok: true });
    })
  );

  admin.post(
    '/password',
    rateLimit({ windowMs: 15 * 60_000, max: 10 }),
    wrap(async (req, res) => {
      const { currentPassword, newPassword } = req.body || {};
      if (typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters' });
      }
      const ok = await auth.changePassword(req.user.id, currentPassword, newPassword, req.token);
      if (!ok) return res.status(400).json({ error: 'Current password is incorrect' });
      res.json({ ok: true });
    })
  );

  admin.post(
    '/prune-images',
    wrap(async (req, res) => res.json({ deleted: await repo.pruneImages(await repo.getSite()) }))
  );

  api.use('/admin', admin);
  app.use('/api', api);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      return res.status(413).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : err.message });
    }
    if (err.type === 'entity.parse.failed' || err.message === 'Invalid site payload') {
      return res.status(400).json({ error: 'Invalid request body' });
    }
    log.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

module.exports = { createApp, sniffImage, parseCookies };
