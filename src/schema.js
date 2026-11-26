'use strict';

const { PLATFORMS } = require('./icons');
const { PRESETS, defaultSite, newId } = require('./defaults');

/**
 * Everything the admin saves passes through here. Values end up inside HTML
 * attributes and inline CSS on the public page, so every field is coerced to
 * a known-safe shape (whitelisted enums, clamped numbers, hex colors, vetted
 * URLs) instead of being trusted.
 */

const FONTS = [
  'Inter',
  'Poppins',
  'DM Sans',
  'Space Grotesk',
  'Bricolage Grotesque',
  'Outfit',
  'Playfair Display',
  'Lora',
  'Fraunces',
  'JetBrains Mono',
  'Caveat',
];

const ENUMS = {
  bgType: ['solid', 'gradient', 'image'],
  buttonStyle: ['fill', 'outline', 'soft', 'hardshadow', 'glass', 'underline'],
  hover: ['lift', 'grow', 'press', 'none'],
  avatarShape: ['circle', 'rounded', 'square', 'hidden'],
  layoutType: ['list', 'grid', 'cards'],
  align: ['center', 'left'],
  socialsPosition: ['top', 'bottom', 'hidden'],
  linkType: ['link', 'header'],
  highlight: ['none', 'pulse', 'shake', 'glow'],
};

const LIMITS = {
  links: 100,
  socials: 30,
  title: 120,
  url: 2048,
  name: 80,
  bio: 300,
  seoTitle: 120,
  seoDescription: 300,
};

const str = (v, max, fallback = '') =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : fallback;

const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);

const num = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : fallback;
};

const color = (v, fallback) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : fallback);

const bool = (v) => v === true;

/** Links may point to web pages, email or phone. Anything else (javascript:, data:…) is rejected. */
function safeLinkUrl(v) {
  let s = str(v, LIMITS.url);
  if (!s) return '';
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol)) return u.href;
  } catch {
    /* fall through */
  }
  return '';
}

/** Images are either files we stored ourselves or plain https URLs. */
function safeImage(v) {
  if (typeof v !== 'string' || !v) return null;
  if (/^\/uploads\/[a-f0-9]{32}\.(png|jpe?g|gif|webp|avif)$/.test(v)) return v;
  try {
    const u = new URL(v);
    if (u.protocol === 'https:' && !/["'()\\\s<>]/.test(u.href) && u.href.length <= LIMITS.url) return u.href;
  } catch {
    /* fall through */
  }
  return null;
}

function sanitizeSite(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid site payload');
  const d = defaultSite();
  const p = input.profile || {};
  const t = input.theme || {};
  const bg = t.background || {};
  const btn = t.button || {};
  const av = t.avatar || {};
  const lay = t.layout || {};
  const seo = input.seo || {};

  const links = (Array.isArray(input.links) ? input.links : []).slice(0, LIMITS.links).map((l) => {
    const type = oneOf(l?.type, ENUMS.linkType, 'link');
    return {
      id: typeof l?.id === 'string' && /^[a-f0-9]{12}$/.test(l.id) ? l.id : newId(),
      type,
      title: str(l?.title, LIMITS.title),
      url: type === 'link' ? safeLinkUrl(l?.url) : '',
      thumbnail: type === 'link' ? safeImage(l?.thumbnail) : null,
      enabled: l?.enabled !== false,
      highlight: type === 'link' ? oneOf(l?.highlight, ENUMS.highlight, 'none') : 'none',
    };
  });

  const socials = (Array.isArray(input.socials) ? input.socials : [])
    .slice(0, LIMITS.socials)
    .filter((s) => s && Object.hasOwn(PLATFORMS, s.platform))
    .map((s) => ({
      id: typeof s.id === 'string' && /^[a-f0-9]{12}$/.test(s.id) ? s.id : newId(),
      platform: s.platform,
      url: safeLinkUrl(s.url),
    }));

  return {
    profile: {
      name: str(p.name, LIMITS.name),
      bio: str(p.bio, LIMITS.bio),
      avatar: safeImage(p.avatar),
      verified: bool(p.verified),
    },
    links,
    socials,
    theme: {
      preset: Object.hasOwn(PRESETS, t.preset) ? t.preset : 'custom',
      font: oneOf(t.font, FONTS, d.theme.font),
      textColor: color(t.textColor, d.theme.textColor),
      background: {
        type: oneOf(bg.type, ENUMS.bgType, 'solid'),
        color: color(bg.color, d.theme.background.color),
        from: color(bg.from, d.theme.background.from),
        to: color(bg.to, d.theme.background.to),
        angle: num(bg.angle, 0, 360, 180),
        image: safeImage(bg.image),
        overlay: num(bg.overlay, 0, 90, 30),
        blur: num(bg.blur, 0, 20, 0),
      },
      button: {
        style: oneOf(btn.style, ENUMS.buttonStyle, 'fill'),
        radius: num(btn.radius, 0, 999, 12),
        bg: color(btn.bg, d.theme.button.bg),
        text: color(btn.text, d.theme.button.text),
        shadowColor: color(btn.shadowColor, d.theme.button.shadowColor),
        hover: oneOf(btn.hover, ENUMS.hover, 'lift'),
      },
      avatar: {
        shape: oneOf(av.shape, ENUMS.avatarShape, 'circle'),
        size: num(av.size, 48, 180, 96),
      },
      layout: {
        type: oneOf(lay.type, ENUMS.layoutType, 'list'),
        align: oneOf(lay.align, ENUMS.align, 'center'),
        gap: num(lay.gap, 4, 40, 14),
        maxWidth: num(lay.maxWidth, 360, 960, 580),
        socialsPosition: oneOf(lay.socialsPosition, ENUMS.socialsPosition, 'top'),
      },
    },
    seo: {
      title: str(seo.title, LIMITS.seoTitle),
      description: str(seo.description, LIMITS.seoDescription),
    },
  };
}

module.exports = { sanitizeSite, safeLinkUrl, safeImage, FONTS, ENUMS, LIMITS };
