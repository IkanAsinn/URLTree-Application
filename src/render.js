'use strict';

const { platformIcon, PLATFORMS } = require('./icons');

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const fontHref = (font) =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, '+')}:wght@400;500;600;700&display=swap`;

const VERIFIED = `<svg class="verified" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="Verified"><path fill="#3b82f6" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3 3.2.1z"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M8 12.3l2.7 2.7L16.2 9.5"/></svg>`;

const SHARE = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>`;

function backgroundCss(bg) {
  switch (bg.type) {
    case 'gradient':
      return `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})`;
    case 'image':
      return bg.color;
    default:
      return bg.color;
  }
}

function renderSocials(socials, preview) {
  const items = socials.filter((s) => s.url);
  if (!items.length) return '';
  return `<nav class="socials" aria-label="Social profiles">${items
    .map(
      (s) =>
        `<a class="social" href="${esc(s.url)}"${preview ? ' target="_blank"' : ' rel="noopener me"'} aria-label="${esc(
          PLATFORMS[s.platform]?.label || s.platform
        )}" title="${esc(PLATFORMS[s.platform]?.label || s.platform)}">${platformIcon(s.platform)}</a>`
    )
    .join('')}</nav>`;
}

function renderLink(link, preview) {
  if (link.type === 'header') {
    return `<h2 class="section-header">${esc(link.title)}</h2>`;
  }
  const thumb = link.thumbnail
    ? `<span class="thumb"><img src="${esc(link.thumbnail)}" alt="" loading="lazy"></span>`
    : '';
  const cls = ['link', link.thumbnail ? 'has-thumb' : '', link.highlight !== 'none' ? `hl-${link.highlight}` : '']
    .filter(Boolean)
    .join(' ');
  return `<a class="${cls}" href="${esc(link.url)}" data-id="${esc(link.id)}"${preview ? ' target="_blank"' : ' rel="noopener"'}>${thumb}<span class="label">${esc(
    link.title || link.url
  )}</span><span class="spacer" aria-hidden="true"></span></a>`;
}

function renderPage(site, { preview = false } = {}) {
  const { profile, theme, seo } = site;
  const { background: bg, button: btn, avatar, layout } = theme;
  const links = site.links.filter((l) => l.enabled && (l.type === 'header' ? l.title : l.url));
  const title = seo.title || profile.name || 'Links';
  const description = seo.description || profile.bio || '';

  const vars = [
    `--font:'${theme.font}'`,
    `--text:${theme.textColor}`,
    `--page-bg:${backgroundCss(bg)}`,
    `--btn-bg:${btn.bg}`,
    `--btn-text:${btn.text}`,
    `--btn-radius:${btn.radius}px`,
    `--btn-shadow:${btn.shadowColor}`,
    `--gap:${layout.gap}px`,
    `--maxw:${layout.maxWidth}px`,
    `--avatar:${avatar.size}px`,
    `--overlay:${bg.overlay / 100}`,
    `--blur:${bg.blur}px`,
  ].join(';');

  const bodyClass = [
    `layout-${layout.type}`,
    `align-${layout.align}`,
    `btn-${btn.style}`,
    `hover-${btn.hover}`,
    `avatar-${avatar.shape}`,
    preview ? 'is-preview' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const bgLayer =
    bg.type === 'image' && bg.image
      ? `<div class="bg-image" style="background-image:url('${esc(bg.image)}')" aria-hidden="true"></div><div class="bg-overlay" aria-hidden="true"></div>`
      : '';

  const avatarHtml =
    avatar.shape !== 'hidden' && profile.avatar
      ? `<img class="avatar" src="${esc(profile.avatar)}" alt="${esc(profile.name)}" width="${avatar.size}" height="${avatar.size}">`
      : avatar.shape !== 'hidden'
        ? `<div class="avatar avatar-fallback" aria-hidden="true">${esc((profile.name || '?').trim().charAt(0).toUpperCase())}</div>`
        : '';

  const socials = renderSocials(site.socials, preview);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${profile.avatar ? `<meta property="og:image" content="${esc(profile.avatar)}">` : ''}
<meta name="theme-color" content="${esc(bg.type === 'gradient' ? bg.from : bg.color)}">
${profile.avatar ? `<link rel="icon" href="${esc(profile.avatar)}">` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fontHref(theme.font))}">
<link rel="stylesheet" href="/page.css">
</head>
<body class="${bodyClass}" style="${vars}">
${bgLayer}
<button class="share" type="button" aria-label="Share this page" title="Share">${SHARE}</button>
<main class="page">
  <header class="profile">
    ${avatarHtml}
    <h1 class="name">${esc(profile.name)}${profile.verified ? VERIFIED : ''}</h1>
    ${profile.bio ? `<p class="bio">${esc(profile.bio)}</p>` : ''}
    ${layout.socialsPosition === 'top' ? socials : ''}
  </header>
  <section class="links">
    ${links.map((l) => renderLink(l, preview)).join('\n    ')}
    ${links.length ? '' : '<p class="empty">No links yet.</p>'}
  </section>
  ${layout.socialsPosition === 'bottom' ? `<footer class="bottom">${socials}</footer>` : ''}
</main>
<div class="toast" role="status" aria-live="polite"></div>
${preview ? '' : '<script src="/page.js" defer></script>'}
</body>
</html>`;
}

module.exports = { renderPage, esc };
