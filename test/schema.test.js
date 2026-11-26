'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeSite, safeLinkUrl, safeImage } = require('../src/schema');
const { defaultSite } = require('../src/defaults');
const { renderPage } = require('../src/render');
const { sniffImage } = require('../src/app');

test('link URLs: allows web, mail and phone; rejects script schemes', () => {
  assert.equal(safeLinkUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeLinkUrl('example.com/page'), 'https://example.com/page');
  assert.equal(safeLinkUrl('mailto:me@example.com'), 'mailto:me@example.com');
  assert.equal(safeLinkUrl('tel:+15551234'), 'tel:+15551234');
  assert.equal(safeLinkUrl('javascript:alert(1)'), '');
  assert.equal(safeLinkUrl(' JaVaScRiPt:alert(1)'), '');
  assert.equal(safeLinkUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeLinkUrl('not a url'), '');
});

test('images: only our own /img paths or clean https URLs', () => {
  assert.equal(safeImage('/img/0123456789abcdef0123456789abcdef.png'), '/img/0123456789abcdef0123456789abcdef.png');
  assert.equal(safeImage('/img/../../etc/passwd'), null);
  assert.equal(safeImage('http://example.com/a.png'), null);
  assert.equal(safeImage("https://example.com/a.png');background:url('x"), null);
  assert.equal(safeImage('https://cdn.example.com/a.png'), 'https://cdn.example.com/a.png');
});

test('sanitizeSite coerces every theme value to a safe shape', () => {
  const input = defaultSite();
  input.theme.textColor = 'red;}</style><script>';
  input.theme.font = 'Comic Sans"';
  input.theme.button.style = 'evil';
  input.theme.button.radius = 1e9;
  input.theme.layout.gap = -5;
  input.theme.background.angle = 'x';
  input.links.push({ type: 'link', title: 'x'.repeat(500), url: 'javascript:alert(1)', enabled: true });
  input.socials.push({ platform: 'myspace', url: 'https://myspace.com' });
  const out = sanitizeSite(input);
  assert.equal(out.theme.textColor, defaultSite().theme.textColor);
  assert.equal(out.theme.font, 'Inter');
  assert.equal(out.theme.button.style, 'fill');
  assert.equal(out.theme.button.radius, 999);
  assert.equal(out.theme.layout.gap, 4);
  assert.equal(out.theme.background.angle, 180);
  const last = out.links.at(-1);
  assert.equal(last.title.length, 120);
  assert.equal(last.url, '');
  assert.match(last.id, /^[a-f0-9]{12}$/);
  assert.equal(out.socials.length, defaultSite().socials.length);
});

test('manual edits mark the theme as custom; presets survive', () => {
  const s = defaultSite();
  assert.equal(sanitizeSite(s).theme.preset, 'minimal');
  s.theme.preset = 'nope';
  assert.equal(sanitizeSite(s).theme.preset, 'custom');
});

test('renderPage escapes user content and hides disabled or empty links', () => {
  const s = defaultSite();
  s.profile.name = '<script>alert(1)</script>';
  s.profile.bio = '"><img src=x onerror=alert(1)>';
  s.links = [
    { id: 'aaaaaaaaaaaa', type: 'link', title: 'Visible <b>', url: 'https://a.example/', thumbnail: null, enabled: true, highlight: 'pulse' },
    { id: 'bbbbbbbbbbbb', type: 'link', title: 'Hidden', url: 'https://b.example/', thumbnail: null, enabled: false, highlight: 'none' },
    { id: 'cccccccccccc', type: 'link', title: 'No URL', url: '', thumbnail: null, enabled: true, highlight: 'none' },
  ];
  const html = renderPage(sanitizeSite(s));
  assert.ok(!html.includes('<script>alert'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('Visible &lt;b&gt;'));
  assert.ok(html.includes('hl-pulse'));
  assert.ok(!html.includes('Hidden'));
  assert.ok(!html.includes('No URL'));
  assert.ok(html.includes('<script src="/page.js"'));
  assert.ok(!renderPage(sanitizeSite(s), { preview: true }).includes('/page.js'));
});

test('sniffImage trusts file signatures, not names', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  assert.equal(sniffImage(png), 'image/png');
  assert.equal(sniffImage(Buffer.from('ffd8ffe000104a4649460001', 'hex')), 'image/jpeg');
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
});
