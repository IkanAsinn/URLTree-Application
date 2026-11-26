'use strict';

// Integration tests against a real PostgreSQL database.
// Set TEST_DATABASE_URL to a throwaway database: its public schema is DROPPED.
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/urltree_test npm test

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPool, migrate } = require('../src/db');
const { Repo } = require('../src/repo');
const { Auth } = require('../src/auth');
const { createApp } = require('../src/app');

const url = process.env.TEST_DATABASE_URL;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

test('API', { skip: !url && 'TEST_DATABASE_URL not set' }, async (t) => {
  const pool = createPool(url);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, { log: () => {} });
  const auth = new Auth(pool);
  await auth.upsertAdmin('Admin@Example.com', 'correct horse');
  const app = createApp({ repo: new Repo(pool), auth, log: { error: () => {} } });
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}`;
  t.after(async () => {
    server.close();
    await pool.end();
  });

  let cookie = '';
  const req = async (method, path, { body, headers = {}, csrf = true, raw } = {}) => {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    if (csrf) h['x-urltree'] = '1';
    let payload = raw;
    if (body !== undefined) {
      h['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + path, { method, headers: h, body: payload, redirect: 'manual' });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
  };

  await t.test('public page renders the default site with security headers', async () => {
    const r = await req('GET', '/', { headers: { 'user-agent': 'Mozilla/5.0' } });
    assert.equal(r.status, 200);
    assert.match(r.body, /Your Name/);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  });

  await t.test('admin API requires a session', async () => {
    assert.equal((await req('GET', '/api/admin/site')).status, 401);
    const me = await req('GET', '/api/auth/me');
    assert.deepEqual(me.body, { user: null, needsSetup: false });
  });

  await t.test('mutations without the CSRF header are refused', async () => {
    const r = await req('POST', '/api/auth/login', { body: { email: 'admin@example.com', password: 'correct horse' }, csrf: false });
    assert.equal(r.status, 403);
  });

  await t.test('wrong password is rejected', async () => {
    const r = await req('POST', '/api/auth/login', { body: { email: 'admin@example.com', password: 'nope' } });
    assert.equal(r.status, 401);
    assert.equal(cookie, '');
  });

  await t.test('login sets an httpOnly SameSite=Strict cookie (email is case-insensitive)', async () => {
    const r = await req('POST', '/api/auth/login', { body: { email: 'ADMIN@example.com', password: 'correct horse' } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('set-cookie'), /HttpOnly/i);
    assert.match(r.headers.get('set-cookie'), /SameSite=Strict/i);
    assert.equal((await req('GET', '/api/auth/me')).body.user.email, 'admin@example.com');
  });

  let site;
  await t.test('saving the site sanitizes input and persists it', async () => {
    site = (await req('GET', '/api/admin/site')).body;
    site.profile.name = 'Ada';
    site.links[0].url = 'javascript:alert(1)';
    site.links[2].url = 'example.org/blog';
    site.theme.layout.type = 'grid';
    const r = await req('PUT', '/api/admin/site', { body: site });
    assert.equal(r.status, 200);
    assert.equal(r.body.links[0].url, '');
    assert.equal(r.body.links[2].url, 'https://example.org/blog');
    site = r.body;
    const page = await req('GET', '/');
    assert.match(page.body, /Ada/);
    assert.match(page.body, /layout-grid/);
  });

  await t.test('preview renders without tracking script', async () => {
    const r = await req('POST', '/api/admin/preview', { body: site });
    assert.equal(r.status, 200);
    assert.ok(!r.body.includes('/page.js'));
  });

  await t.test('uploads accept real images and serve them back', async () => {
    const fd = new FormData();
    fd.append('file', new Blob([PNG], { type: 'image/png' }), 'dot.png');
    const r = await fetch(`${base}/api/admin/upload`, { method: 'POST', headers: { cookie, 'x-urltree': '1' }, body: fd });
    assert.equal(r.status, 200);
    const { url: imgUrl } = await r.json();
    assert.match(imgUrl, /^\/img\/[a-f0-9]{32}\.png$/);
    const img = await fetch(base + imgUrl);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await img.arrayBuffer()), PNG);
  });

  await t.test('uploads reject SVG and other non-images', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/png' }), 'x.png');
    const r = await fetch(`${base}/api/admin/upload`, { method: 'POST', headers: { cookie, 'x-urltree': '1' }, body: fd });
    assert.equal(r.status, 415);
  });

  await t.test('clicks are counted for real links only', async () => {
    const linkId = site.links.find((l) => l.type === 'link' && l.url).id;
    assert.equal((await req('POST', `/api/click/${linkId}`, { csrf: false })).status, 204);
    await req('POST', `/api/click/${linkId}`, { csrf: false });
    await req('POST', '/api/click/doesnotexist', { csrf: false });
    const stats = (await req('GET', '/api/admin/stats?days=7')).body;
    assert.equal(stats.clicks[linkId], 2);
    assert.equal(Object.keys(stats.clicks).length, 1);
    assert.equal(stats.daily.length, 7);
    assert.ok(stats.totals.views >= 1);
  });

  await t.test('bots do not count as views', async () => {
    const before = (await req('GET', '/api/admin/stats')).body.totals.views;
    await req('GET', '/', { headers: { 'user-agent': 'Googlebot/2.1' } });
    const after = (await req('GET', '/api/admin/stats')).body.totals.views;
    assert.equal(after, before);
  });

  await t.test('password change requires the current password', async () => {
    let r = await req('POST', '/api/admin/password', { body: { currentPassword: 'wrong', newPassword: 'a new password' } });
    assert.equal(r.status, 400);
    r = await req('POST', '/api/admin/password', { body: { currentPassword: 'correct horse', newPassword: 'a new password' } });
    assert.equal(r.status, 200);
  });

  await t.test('logout ends the session', async () => {
    const old = cookie;
    await req('POST', '/api/auth/logout');
    cookie = old;
    assert.equal((await req('GET', '/api/admin/site')).status, 401);
  });
});
