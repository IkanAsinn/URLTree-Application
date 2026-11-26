'use strict';

(() => {
  // ------------------------------------------------------------------ utils

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
  const setPath = (obj, path, value) => {
    const keys = path.split('.');
    const last = keys.pop();
    keys.reduce((o, k) => o[k], obj)[last] = value;
  };
  const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const fmt = (n) => Number(n).toLocaleString();

  const stroke = (d, extra = '') =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
  const I = {
    grip: stroke('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
    trash: stroke('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>'),
    image: stroke('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>'),
    sparkle: stroke('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>'),
    up: stroke('<path d="m18 15-6-6-6 6"/>'),
    down: stroke('<path d="m6 9 6 6 6-6"/>'),
    plus: stroke('<path d="M12 5v14M5 12h14"/>'),
    heading: stroke('<path d="M6 4v16M18 4v16M6 12h12"/>'),
    chart: stroke('<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>'),
    list: stroke('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    alignCenter: stroke('<path d="M4 6h16M7 12h10M5 18h14"/>'),
    alignLeft: stroke('<path d="M4 6h16M4 12h10M4 18h14"/>'),
  };

  const LAYOUT_ICONS = {
    list: '<svg class="layout-icon" viewBox="0 0 56 42" fill="currentColor" aria-hidden="true"><rect x="8" y="4" width="40" height="9" rx="3" opacity=".9"/><rect x="8" y="16.5" width="40" height="9" rx="3" opacity=".6"/><rect x="8" y="29" width="40" height="9" rx="3" opacity=".35"/></svg>',
    grid: '<svg class="layout-icon" viewBox="0 0 56 42" fill="currentColor" aria-hidden="true"><rect x="8" y="3" width="19" height="17" rx="3" opacity=".9"/><rect x="29" y="3" width="19" height="17" rx="3" opacity=".6"/><rect x="8" y="22" width="19" height="17" rx="3" opacity=".6"/><rect x="29" y="22" width="19" height="17" rx="3" opacity=".35"/></svg>',
    cards: '<svg class="layout-icon" viewBox="0 0 56 42" fill="currentColor" aria-hidden="true"><rect x="8" y="2" width="40" height="18" rx="3" opacity=".9"/><rect x="8" y="22" width="40" height="5" rx="2" opacity=".6"/><rect x="8" y="31" width="40" height="9" rx="3" opacity=".35"/></svg>',
  };

  // ------------------------------------------------------------------ state

  const state = {
    site: null,
    meta: null,
    user: null,
    tab: 'links',
    stats: null,
    statsDays: 30,
    openExtras: new Set(),
    version: 0,
  };

  // -------------------------------------------------------------- api layer

  async function api(method, url, body) {
    const opts = { method, headers: { 'x-urltree': '1' }, credentials: 'same-origin' };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      showLogin();
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!res.ok) throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), { status: res.status, data });
    return data;
  }

  // ------------------------------------------------------------------ toast

  let toastTimer;
  function toast(message, { error = false, action, onAction, ms = 2600 } = {}) {
    const el = $('#toast');
    el.innerHTML = `${esc(message)}${action ? ` <button class="btn btn-sm" type="button" style="margin-left:10px">${esc(action)}</button>` : ''}`;
    el.classList.toggle('error', error);
    el.style.pointerEvents = action ? 'auto' : 'none';
    el.classList.add('show');
    if (action) {
      el.querySelector('button').onclick = () => {
        el.classList.remove('show');
        onAction();
      };
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : ms);
  }

  // ----------------------------------------------------------------- saving

  let saveTimer;
  let saving = false;
  let saveAgain = false;

  function setStatus(text, error = false) {
    const el = $('#save-status');
    el.textContent = text;
    el.classList.toggle('error', error);
  }

  function changed({ rerender = false } = {}) {
    state.version += 1;
    if (rerender) renderPanel();
    schedulePreview();
    setStatus('Unsaved changes');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 700);
  }

  async function save() {
    if (saving) {
      saveAgain = true;
      return;
    }
    saving = true;
    const version = state.version;
    setStatus('Saving…');
    try {
      const clean = await api('PUT', '/api/admin/site', state.site);
      // Adopt the server's normalized copy (e.g. "example.com" -> "https://example.com/")
      // unless the admin kept typing while the request was in flight.
      if (state.version === version) {
        state.site = clean;
        syncInputs();
      }
      setStatus(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    } catch (err) {
      setStatus('Not saved — retrying', true);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 4000);
      if (err.status !== 401) toast(err.message, { error: true });
    } finally {
      saving = false;
      if (saveAgain) {
        saveAgain = false;
        save();
      }
    }
  }

  window.addEventListener('beforeunload', (e) => {
    if (saving || /^(Unsaved|Not saved)/.test($('#save-status').textContent)) e.preventDefault();
  });

  /** Refresh values of inputs the admin isn't currently editing. */
  function syncInputs() {
    for (const el of $$('[data-bind]', $('#panel'))) {
      if (el === document.activeElement || el.type === 'file') continue;
      const v = getPath(state.site, el.dataset.bind);
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.value !== String(v ?? '')) el.value = v ?? '';
    }
    for (const el of $$('[data-link][data-field="url"], [data-social][data-field="url"]', $('#panel'))) {
      if (el === document.activeElement) continue;
      const list = el.dataset.link ? state.site.links : state.site.socials;
      const item = list.find((x) => x.id === (el.dataset.link || el.dataset.social));
      if (item && el.value !== item.url) el.value = item.url;
      el.classList.remove('invalid');
    }
  }

  // ---------------------------------------------------------------- preview

  let previewTimer;
  let previewCtl;

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreview, 120);
  }

  async function updatePreview() {
    previewCtl?.abort();
    previewCtl = new AbortController();
    let html;
    try {
      const res = await fetch('/api/admin/preview', {
        method: 'POST',
        headers: { 'x-urltree': '1', 'content-type': 'application/json' },
        body: JSON.stringify(state.site),
        signal: previewCtl.signal,
      });
      if (!res.ok) return;
      html = await res.text();
    } catch {
      return;
    }
    // Double-buffer: build the new frame hidden, swap once it has loaded, and
    // keep the scroll position so the preview doesn't jump while editing.
    const host = $('#preview-host');
    const current = host.querySelector('iframe:not(.pending)');
    host.querySelectorAll('iframe.pending').forEach((f) => f.remove());
    let scrollY = 0;
    try {
      scrollY = current?.contentWindow?.scrollY || 0;
    } catch {
      /* ignore */
    }
    const frame = document.createElement('iframe');
    frame.className = 'pending';
    frame.title = 'Page preview';
    // No scripts, no popups, no navigation: the preview is display-only.
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.addEventListener(
      'load',
      () => {
        try {
          frame.contentWindow.scrollTo(0, scrollY);
        } catch {
          /* ignore */
        }
        frame.classList.remove('pending');
        current?.remove();
      },
      { once: true }
    );
    frame.srcdoc = html;
    host.appendChild(frame);
  }

  // ---------------------------------------------------------------- uploads

  function pickImage(onDone) {
    const input = $('#file-input');
    input.value = '';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) return toast('Image must be 5 MB or smaller', { error: true });
      const fd = new FormData();
      fd.append('file', file);
      toast('Uploading…', { ms: 20000 });
      try {
        const { url } = await api('POST', '/api/admin/upload', fd);
        onDone(url);
        toast('Image uploaded');
      } catch (err) {
        toast(err.message, { error: true });
      }
    };
    input.click();
  }

  // ------------------------------------------------------- field builders

  const textField = (label, path, { placeholder = '', max, hint, multiline = false } = {}) => {
    const v = esc(getPath(state.site, path));
    const attrs = `data-bind="${path}" placeholder="${esc(placeholder)}"${max ? ` maxlength="${max}"` : ''}`;
    return `<label class="field"><span>${esc(label)}</span>${
      multiline ? `<textarea ${attrs} rows="3">${v}</textarea>` : `<input type="text" ${attrs} value="${v}">`
    }${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}</label>`;
  };

  const colorField = (label, path) => {
    const v = esc(getPath(state.site, path));
    return `<div class="field"><span>${esc(label)}</span><div class="color">
      <input type="color" data-bind="${path}" value="${v}" aria-label="${esc(label)} picker">
      <input type="text" data-bind="${path}" value="${v}" maxlength="7" spellcheck="false" aria-label="${esc(label)} hex value">
    </div></div>`;
  };

  const rangeField = (label, path, min, max, unit = 'px', step = 1) => {
    const v = getPath(state.site, path);
    return `<div class="field"><span>${esc(label)}</span><div class="range">
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-bind="${path}" data-unit="${unit}" aria-label="${esc(label)}">
      <output data-out="${path}">${v}${unit}</output>
    </div></div>`;
  };

  const seg = (path, options, label) => {
    const v = getPath(state.site, path);
    return `<div class="seg" role="group"${label ? ` aria-label="${esc(label)}"` : ''}>${options
      .map(
        (o) =>
          `<button type="button" data-set="${path}" data-value="${esc(o.value)}" aria-pressed="${String(o.value) === String(v)}">${o.icon || ''}${esc(o.label)}</button>`
      )
      .join('')}</div>`;
  };

  const selectField = (label, path, options) => {
    const v = getPath(state.site, path);
    return `<label class="field"><span>${esc(label)}</span><select data-bind="${path}">${options
      .map((o) => `<option value="${esc(o.value)}"${o.value === v ? ' selected' : ''}>${esc(o.label)}</option>`)
      .join('')}</select></label>`;
  };

  const section = (title, body, sub) =>
    `<section class="card section"><h2>${esc(title)}</h2>${sub ? `<p class="section-sub">${esc(sub)}</p>` : ''}${body}</section>`;

  const backgroundCss = (bg) => (bg.type === 'gradient' ? `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})` : bg.color);

  function buttonSampleCss(style, b, radius = Math.min(b.radius, 13)) {
    const base = `border-radius:${radius}px;`;
    switch (style) {
      case 'outline':
        return `${base}border:2px solid ${b.bg}`;
      case 'soft':
        return `${base}background:color-mix(in srgb, ${b.bg} 22%, transparent)`;
      case 'hardshadow':
        return `${base}background:${b.bg};border:2px solid ${b.shadowColor};box-shadow:3px 3px 0 ${b.shadowColor}`;
      case 'glass':
        return `${base}background:color-mix(in srgb, ${b.bg} 18%, transparent);border:1px solid color-mix(in srgb, ${b.bg} 32%, transparent)`;
      case 'underline':
        return `border-bottom:1.5px solid ${b.bg};border-radius:0;height:20px`;
      default:
        return `${base}background:${b.bg}`;
    }
  }

  // --------------------------------------------------------------- panels

  function renderLinks() {
    const { links } = state.site;
    const clicks = state.stats?.clicks || {};
    const items = links
      .map((l, i) => {
        const isHeader = l.type === 'header';
        const open = state.openExtras.has(l.id);
        const move = `<button class="icon-btn mobile-move" type="button" data-action="move" data-list="links" data-dir="-1" data-id="${l.id}" aria-label="Move up"${i === 0 ? ' disabled' : ''}>${I.up}</button>
          <button class="icon-btn mobile-move" type="button" data-action="move" data-list="links" data-dir="1" data-id="${l.id}" aria-label="Move down"${i === links.length - 1 ? ' disabled' : ''}>${I.down}</button>`;
        const extra =
          !isHeader && open
            ? `<div class="link-extra">
              <div class="thumb-box">${l.thumbnail ? `<img src="${esc(l.thumbnail)}" alt="">` : I.image}</div>
              <div class="inline">
                <button class="btn btn-sm" type="button" data-action="upload-thumb" data-id="${l.id}">${l.thumbnail ? 'Replace' : 'Upload'} thumbnail</button>
                ${l.thumbnail ? `<button class="btn btn-sm btn-ghost" type="button" data-action="remove-thumb" data-id="${l.id}">Remove</button>` : ''}
                <span class="spacer-flex"></span>
                <label class="field" style="flex-direction:row;align-items:center;gap:8px"><span>Highlight</span>
                  <select data-link="${l.id}" data-field="highlight" style="width:auto;height:32px">
                    ${['none', 'pulse', 'shake', 'glow'].map((h) => `<option value="${h}"${l.highlight === h ? ' selected' : ''}>${h === 'none' ? 'None' : h[0].toUpperCase() + h.slice(1)}</option>`).join('')}
                  </select>
                </label>
              </div>
            </div>`
            : '';
        return `<li class="card link-item${isHeader ? ' is-header' : ''}${l.enabled ? '' : ' is-disabled'}" data-id="${l.id}" data-list="links">
          <button class="handle" type="button" aria-label="Reorder ${esc(l.title || (isHeader ? 'header' : 'link'))}. Use arrow keys to move." title="Drag to reorder">${I.grip}</button>
          <div class="link-fields">
            ${isHeader ? '<span class="header-tag">Header</span>' : ''}
            <input class="bare title" type="text" data-link="${l.id}" data-field="title" value="${esc(l.title)}" placeholder="${isHeader ? 'Section title' : 'Title'}" maxlength="${state.meta.limits.title}" aria-label="Title">
            ${isHeader ? '' : `<input class="bare url" type="text" inputmode="url" data-link="${l.id}" data-field="url" value="${esc(l.url)}" placeholder="https://… or mailto:…" aria-label="URL" spellcheck="false">`}
            ${
              isHeader
                ? ''
                : `<div class="link-tools">
              <button class="tool-chip${l.thumbnail ? ' on' : ''}" type="button" data-action="toggle-extra" data-id="${l.id}" aria-expanded="${open}">${I.image}Thumbnail</button>
              <button class="tool-chip${l.highlight !== 'none' ? ' on' : ''}" type="button" data-action="toggle-extra" data-id="${l.id}" aria-expanded="${open}">${I.sparkle}Highlight</button>
              ${move}
              <span class="clicks-badge" title="Total clicks">${I.chart.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px;margin-right:3px"')}${fmt(clicks[l.id] || 0)}</span>
            </div>${extra}`
            }
            ${isHeader ? `<div class="link-tools">${move}</div>` : ''}
          </div>
          <div class="link-side">
            <label class="switch" title="${l.enabled ? 'Visible' : 'Hidden'}"><input type="checkbox" data-link="${l.id}" data-field="enabled"${l.enabled ? ' checked' : ''} aria-label="Show on page"><span></span></label>
            <button class="icon-btn danger" type="button" data-action="delete" data-list="links" data-id="${l.id}" aria-label="Delete">${I.trash}</button>
          </div>
        </li>`;
      })
      .join('');

    return `<div class="panel-inner">
      <div class="panel-title"><div><h1>Links</h1><p>Add, reorder and toggle the links on your page.</p></div></div>
      <div class="add-row">
        <button class="btn btn-primary" type="button" data-action="add-link">${I.plus.replace('<svg', '<svg width="18" height="18"')}Add link</button>
        <button class="btn" type="button" data-action="add-header">${I.heading.replace('<svg', '<svg width="16" height="16"')}Add header</button>
      </div>
      ${links.length ? `<ul class="link-list" data-list="links">${items}</ul>` : '<div class="empty-state">No links yet. Add your first one above.</div>'}
    </div>`;
  }

  function renderAppearance() {
    const { site, meta } = state;
    const t = site.theme;
    const p = site.profile;

    const profile = section(
      'Profile',
      `<div class="avatar-row">
        <div class="avatar-preview" style="border-radius:${{ circle: '50%', rounded: '22%', square: '6px', hidden: '50%' }[t.avatar.shape]}">${
          p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc((p.name || '?').trim().charAt(0).toUpperCase())
        }</div>
        <div class="inline">
          <button class="btn" type="button" data-action="upload-avatar">${p.avatar ? 'Change photo' : 'Upload photo'}</button>
          ${p.avatar ? '<button class="btn btn-ghost" type="button" data-action="remove-avatar">Remove</button>' : ''}
        </div>
      </div>
      ${textField('Display name', 'profile.name', { max: meta.limits.name, placeholder: 'Your name' })}
      ${textField('Bio', 'profile.bio', { max: meta.limits.bio, placeholder: 'A short line about you', multiline: true, hint: `Up to ${meta.limits.bio} characters.` })}
      <label class="check"><input type="checkbox" data-bind="profile.verified"${p.verified ? ' checked' : ''}> Show verified badge</label>
      <div class="field"><span>Photo shape</span>${seg('theme.avatar.shape', [
        { value: 'circle', label: 'Circle' },
        { value: 'rounded', label: 'Rounded' },
        { value: 'square', label: 'Square' },
        { value: 'hidden', label: 'Hidden' },
      ])}</div>
      ${rangeField('Photo size', 'theme.avatar.size', 48, 180)}`
    );

    const presets = section(
      'Themes',
      `<div class="presets">${Object.entries(meta.presets)
        .map(([key, pr]) => {
          const bar = `<span class="preset-bar" style="${buttonSampleCss(pr.button.style, pr.button, Math.min(pr.button.radius, 8))}"></span>`;
          return `<button class="preset" type="button" data-action="apply-preset" data-preset="${key}" aria-pressed="${t.preset === key}">
            <span class="preset-swatch" style="background:${backgroundCss(pr.background)};font-family:'${pr.font}'">
              <span class="preset-dot" style="background:${pr.textColor};opacity:.85"></span>${bar}${bar}${bar}
            </span>${esc(pr.label)}</button>`;
        })
        .join('')}</div>`,
      'Start from a preset, then fine-tune anything below. Your photos, links and layout are kept.'
    );

    const layout = section(
      'Layout',
      `<div class="choices">${['list', 'grid', 'cards']
        .map(
          (k) =>
            `<button class="choice" type="button" data-set="theme.layout.type" data-value="${k}" aria-pressed="${t.layout.type === k}">${LAYOUT_ICONS[k]}${
              { list: 'Stack', grid: 'Grid', cards: 'Cards' }[k]
            }</button>`
        )
        .join('')}</div>
      <p class="field-hint" style="margin:-6px 0 0">${
        { list: 'Classic stacked buttons. Thumbnails show as small icons.', grid: 'Two-column tiles — great with thumbnails.', cards: 'Links with a thumbnail become large image cards.' }[t.layout.type]
      }</p>
      <div class="row">
        <div class="field"><span>Alignment</span>${seg('theme.layout.align', [
          { value: 'center', label: 'Center', icon: I.alignCenter },
          { value: 'left', label: 'Left', icon: I.alignLeft },
        ])}</div>
      </div>
      <div class="row">
        ${rangeField('Spacing between links', 'theme.layout.gap', 4, 40)}
        ${rangeField('Page width', 'theme.layout.maxWidth', 360, 960)}
      </div>`
    );

    const b = t.button;
    const buttons = section(
      'Buttons',
      `<div class="choices">${[
        ['fill', 'Fill'],
        ['outline', 'Outline'],
        ['soft', 'Soft'],
        ['hardshadow', 'Hard shadow'],
        ['glass', 'Glass'],
        ['underline', 'Minimal'],
      ]
        .map(
          ([k, label]) =>
            `<button class="choice" type="button" data-set="theme.button.style" data-value="${k}" aria-pressed="${b.style === k}">
              <span class="sample-wrap" style="background:${backgroundCss(t.background)}"><span class="btn-sample" style="display:block;${buttonSampleCss(k, b)}"></span></span>${label}</button>`
        )
        .join('')}</div>
      <div class="field"><span>Corners</span>
        <div class="inline">${seg('theme.button.radius', [
          { value: 0, label: 'Square' },
          { value: 8, label: 'Soft' },
          { value: 16, label: 'Rounded' },
          { value: 999, label: 'Pill' },
        ])}</div>
      </div>
      ${rangeField('Corner radius', 'theme.button.radius', 0, 40)}
      <div class="row">
        ${colorField(b.style === 'outline' || b.style === 'underline' ? 'Border color' : 'Button color', 'theme.button.bg')}
        ${colorField('Button text', 'theme.button.text')}
        ${b.style === 'hardshadow' || b.style === 'fill' ? colorField(b.style === 'hardshadow' ? 'Shadow & border' : 'Shadow tint', 'theme.button.shadowColor') : ''}
      </div>
      ${selectField('Hover effect', 'theme.button.hover', [
        { value: 'lift', label: 'Lift' },
        { value: 'grow', label: 'Grow' },
        { value: 'press', label: 'Press' },
        { value: 'none', label: 'None' },
      ])}`
    );

    const bg = t.background;
    let bgBody = '';
    if (bg.type === 'solid') bgBody = `<div class="row">${colorField('Color', 'theme.background.color')}</div>`;
    if (bg.type === 'gradient')
      bgBody = `<div class="row">${colorField('From', 'theme.background.from')}${colorField('To', 'theme.background.to')}</div>${rangeField('Angle', 'theme.background.angle', 0, 360, '°')}`;
    if (bg.type === 'image')
      bgBody = `<div class="avatar-row">
          <div class="thumb-box" style="width:96px;height:72px">${bg.image ? `<img src="${esc(bg.image)}" alt="">` : I.image}</div>
          <div class="inline">
            <button class="btn" type="button" data-action="upload-bg">${bg.image ? 'Replace image' : 'Upload image'}</button>
            ${bg.image ? '<button class="btn btn-ghost" type="button" data-action="remove-bg">Remove</button>' : ''}
          </div>
        </div>
        <div class="row">
          ${rangeField('Darken', 'theme.background.overlay', 0, 90, '%')}
          ${rangeField('Blur', 'theme.background.blur', 0, 20)}
        </div>
        <div class="row">${colorField('Fallback color', 'theme.background.color')}</div>`;

    const background = section(
      'Background',
      `${seg('theme.background.type', [
        { value: 'solid', label: 'Solid' },
        { value: 'gradient', label: 'Gradient' },
        { value: 'image', label: 'Image' },
      ])}${bgBody}`
    );

    const typography = section(
      'Text',
      `<div class="row">
        ${selectField('Font', 'theme.font', meta.fonts.map((f) => ({ value: f, label: f })))}
        ${colorField('Text color', 'theme.textColor')}
      </div>
      <div class="font-preview" style="font-family:'${esc(t.font)}'">The quick brown fox jumps over the lazy dog</div>`
    );

    return `<div class="panel-inner">
      <div class="panel-title"><div><h1>Appearance</h1><p>Make the page yours. Changes appear in the preview instantly.</p></div></div>
      ${profile}${presets}${layout}${buttons}${background}${typography}
    </div>`;
  }

  function renderSocials() {
    const { site, meta } = state;
    const platformOptions = (sel) =>
      Object.entries(meta.platforms)
        .map(([k, p]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(p.label)}</option>`)
        .join('');
    const items = site.socials
      .map(
        (s, i) => `<li class="card social-item" data-id="${s.id}" data-list="socials">
        <button class="handle" type="button" aria-label="Reorder ${esc(meta.platforms[s.platform].label)}. Use arrow keys to move." title="Drag to reorder">${I.grip}</button>
        <span class="social-icon">${meta.platforms[s.platform].icon}</span>
        <select data-social="${s.id}" data-field="platform" aria-label="Platform">${platformOptions(s.platform)}</select>
        <input type="text" inputmode="url" data-social="${s.id}" data-field="url" value="${esc(s.url)}" placeholder="${esc(meta.platforms[s.platform].placeholder)}" aria-label="Profile URL" spellcheck="false">
        <button class="icon-btn mobile-move" type="button" data-action="move" data-list="socials" data-dir="-1" data-id="${s.id}" aria-label="Move up"${i === 0 ? ' disabled' : ''}>${I.up}</button>
        <button class="icon-btn danger" type="button" data-action="delete" data-list="socials" data-id="${s.id}" aria-label="Delete">${I.trash}</button>
      </li>`
      )
      .join('');

    return `<div class="panel-inner">
      <div class="panel-title"><div><h1>Social icons</h1><p>Small icons shown with your profile.</p></div></div>
      ${section(
        'Placement',
        seg('theme.layout.socialsPosition', [
          { value: 'top', label: 'Under bio' },
          { value: 'bottom', label: 'Page bottom' },
          { value: 'hidden', label: 'Hidden' },
        ])
      )}
      ${site.socials.length ? `<ul class="link-list" data-list="socials">${items}</ul>` : '<div class="empty-state">No social icons yet. Pick a platform below.</div>'}
      ${section(
        'Add a platform',
        `<div class="platform-grid">${Object.entries(meta.platforms)
          .map(([k, p]) => `<button type="button" data-action="add-social" data-platform="${k}">${p.icon}${esc(p.label)}</button>`)
          .join('')}</div>`
      )}
    </div>`;
  }

  function renderAnalytics() {
    const s = state.stats;
    const body = !s
      ? '<div class="empty-state">Loading…</div>'
      : (() => {
          const ctr = s.totals.views ? ((s.totals.clicks / s.totals.views) * 100).toFixed(1) : '0.0';
          const rangeViews = s.daily.reduce((n, d) => n + d.views, 0);
          const rangeClicks = s.daily.reduce((n, d) => n + d.clicks, 0);
          const links = state.site.links
            .filter((l) => l.type === 'link')
            .map((l) => ({ ...l, clicks: s.clicks[l.id] || 0 }))
            .sort((a, b) => b.clicks - a.clicks);
          const max = Math.max(1, ...links.map((l) => l.clicks));
          const total = links.reduce((n, l) => n + l.clicks, 0);
          return `
          <div class="stat-tiles">
            <div class="card stat"><div class="stat-label">Page views</div><div class="stat-value">${fmt(s.totals.views)}</div><div class="stat-sub">${fmt(rangeViews)} in last ${state.statsDays} days</div></div>
            <div class="card stat"><div class="stat-label">Link clicks</div><div class="stat-value">${fmt(s.totals.clicks)}</div><div class="stat-sub">${fmt(rangeClicks)} in last ${state.statsDays} days</div></div>
            <div class="card stat"><div class="stat-label">Click rate</div><div class="stat-value">${ctr}%</div><div class="stat-sub">Clicks per page view, all time</div></div>
          </div>
          <section class="card section">
            <div class="inline"><h2>Page views per day</h2><span class="spacer-flex"></span>${segStats()}</div>
            <div class="chart" id="views-chart"></div>
          </section>
          <section class="card section">
            <h2>Clicks by link</h2>
            ${
              links.length
                ? `<ul class="link-stats">${links
                    .map(
                      (l) => `<li><div class="link-stat-top"><span title="${esc(l.url)}">${esc(l.title || l.url)}${l.enabled ? '' : ' <em style="color:var(--text-3)">(hidden)</em>'}</span><span>${fmt(l.clicks)} · ${
                        total ? Math.round((l.clicks / total) * 100) : 0
                      }%</span></div><div class="meter" aria-hidden="true"><span style="width:${(l.clicks / max) * 100}%"></span></div></li>`
                    )
                    .join('')}</ul>`
                : '<p class="section-sub" style="margin:0">No links yet.</p>'
            }
          </section>`;
        })();
    return `<div class="panel-inner">
      <div class="panel-title"><div><h1>Analytics</h1><p>Views and clicks from real visitors. Bots and link previews are ignored.</p></div>
        <button class="btn btn-danger btn-sm" type="button" data-action="reset-stats">Reset stats</button></div>
      ${body}
    </div>`;
  }

  const segStats = () =>
    `<div class="seg" role="group" aria-label="Date range">${[7, 30, 90]
      .map((d) => `<button type="button" data-action="stats-range" data-days="${d}" aria-pressed="${state.statsDays === d}">${d}d</button>`)
      .join('')}</div>`;

  function drawChart() {
    const host = $('#views-chart');
    if (!host || !state.stats) return;
    const data = state.stats.daily;
    const W = Math.max(280, host.clientWidth);
    const H = 200;
    const pad = { top: 10, right: 4, bottom: 24, left: 34 };
    const pw = W - pad.left - pad.right;
    const ph = H - pad.top - pad.bottom;
    const maxV = Math.max(...data.map((d) => d.views), 0);
    const step = niceStep(maxV / 3);
    const top = Math.max(step * 3, step);
    const gap = data.length > 60 ? 1 : 2;
    const bw = Math.max(1, (pw - gap * (data.length - 1)) / data.length);
    const y = (v) => pad.top + ph - (v / top) * ph;
    const r = Math.min(4, bw / 2);

    let grid = '';
    for (let i = 0; i <= 3; i += 1) {
      const v = step * i;
      grid += `<line class="grid-line" x1="${pad.left}" x2="${W - pad.right}" y1="${y(v)}" y2="${y(v)}"/><text class="axis-label" x="${pad.left - 8}" y="${y(v) + 4}" text-anchor="end">${fmtShort(v)}</text>`;
    }
    const bars = data
      .map((d, i) => {
        const x = pad.left + i * (bw + gap);
        const h = (d.views / top) * ph;
        const bar =
          h > 0
            ? `<path class="bar" d="M${x},${pad.top + ph} V${pad.top + ph - h + r} Q${x},${pad.top + ph - h} ${x + r},${pad.top + ph - h} H${x + bw - r} Q${x + bw},${pad.top + ph - h} ${x + bw},${pad.top + ph - h + r} V${pad.top + ph} Z"/>`
            : '<path class="bar"/>';
        return `<rect class="hit" data-i="${i}" x="${x - gap / 2}" y="${pad.top}" width="${bw + gap}" height="${ph}" fill="transparent"/>${bar}`;
      })
      .join('');
    const labelIdx = [0, Math.floor((data.length - 1) / 2), data.length - 1];
    const xLabels = labelIdx
      .map((i, k) => {
        const x = pad.left + i * (bw + gap) + bw / 2;
        const anchor = k === 0 ? 'start' : k === 2 ? 'end' : 'middle';
        return `<text class="axis-label" x="${k === 0 ? pad.left : k === 2 ? W - pad.right : x}" y="${H - 4}" text-anchor="${anchor}">${fmtDay(data[i].day)}</text>`;
      })
      .join('');

    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Bar chart of daily page views over the last ${data.length} days. Total ${fmt(
      data.reduce((n, d) => n + d.views, 0)
    )} views.">${grid}${bars}${xLabels}</svg><div class="chart-tip" hidden></div>`;

    const tip = host.querySelector('.chart-tip');
    const svg = host.querySelector('svg');
    svg.addEventListener('mousemove', (e) => {
      const hit = e.target.closest('.hit');
      svg.querySelectorAll('.bar.active').forEach((b) => b.classList.remove('active'));
      if (!hit) return (tip.hidden = true);
      const d = data[hit.dataset.i];
      hit.nextElementSibling.classList.add('active');
      tip.innerHTML = `<strong>${fmtDay(d.day, true)}</strong>${fmt(d.views)} views · ${fmt(d.clicks)} clicks`;
      tip.hidden = false;
      const x = Number(hit.getAttribute('x')) + Number(hit.getAttribute('width')) / 2;
      tip.style.left = `${Math.min(W - 70, Math.max(70, x))}px`;
      tip.style.top = `${Math.max(36, y(d.views))}px`;
    });
    svg.addEventListener('mouseleave', () => {
      tip.hidden = true;
      svg.querySelectorAll('.bar.active').forEach((b) => b.classList.remove('active'));
    });
  }

  function niceStep(v) {
    if (v <= 1) return 1;
    const p = 10 ** Math.floor(Math.log10(v));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  const fmtShort = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : String(v));
  const fmtDay = (day, long) =>
    new Date(`${day}T00:00:00`).toLocaleDateString([], long ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });

  function renderSettings() {
    const { meta } = state;
    return `<div class="panel-inner">
      <div class="panel-title"><div><h1>Settings</h1></div></div>
      ${section(
        'Search & sharing',
        `${textField('Page title', 'seo.title', { max: meta.limits.seoTitle, placeholder: state.site.profile.name || 'Defaults to your name', hint: 'Shown in browser tabs, search results and link previews.' })}
         ${textField('Description', 'seo.description', { max: meta.limits.seoDescription, placeholder: state.site.profile.bio || 'Defaults to your bio', multiline: true })}`
      )}
      ${section(
        'Password',
        `<form id="password-form" class="row" style="align-items:end" novalidate>
          <input type="text" name="username" value="${esc(state.user.email)}" autocomplete="username" hidden>
          <label class="field"><span>Current password</span><input type="password" name="currentPassword" autocomplete="current-password" required></label>
          <label class="field"><span>New password</span><input type="password" name="newPassword" autocomplete="new-password" minlength="8" required></label>
          <button class="btn" type="submit">Update password</button>
        </form>
        <p class="form-error" id="password-error" role="alert"></p>`,
        'Updating your password signs out your other devices.'
      )}
      ${section(
        'Storage',
        '<div class="inline"><button class="btn" type="button" data-action="prune-images">Delete unused images</button></div>',
        'Removes uploaded images that are no longer used on your page (older than one day).'
      )}
      ${section(
        'Account',
        `<div class="inline"><span>Signed in as <strong>${esc(state.user.email)}</strong></span><span class="spacer-flex"></span><button class="btn" type="button" data-action="logout">Sign out</button></div>`
      )}
    </div>`;
  }

  const RENDERERS = {
    links: renderLinks,
    appearance: renderAppearance,
    socials: renderSocials,
    analytics: renderAnalytics,
    settings: renderSettings,
  };

  function renderPanel() {
    const panel = $('#panel');
    // Preserve focus across re-renders where possible.
    const active = document.activeElement;
    const focusKey = active && panel.contains(active) ? focusSelector(active) : null;
    panel.innerHTML = RENDERERS[state.tab]();
    if (focusKey) $(focusKey, panel)?.focus();
    if (state.tab === 'analytics') drawChart();
  }

  function focusSelector(el) {
    if (el.dataset.action && el.dataset.id) return `[data-action="${el.dataset.action}"][data-id="${el.dataset.id}"]`;
    if (el.classList.contains('handle')) return `[data-id="${el.closest('[data-id]').dataset.id}"] .handle`;
    if (el.dataset.set) return `[data-set="${el.dataset.set}"][data-value="${CSS.escape(el.dataset.value)}"]`;
    if (el.dataset.preset) return `[data-preset="${el.dataset.preset}"]`;
    if (el.dataset.bind) return `[data-bind="${el.dataset.bind}"]`;
    return null;
  }

  function setTab(tab) {
    state.tab = tab;
    for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    renderPanel();
    $('#panel').scrollIntoView({ block: 'start' });
    window.scrollTo(0, 0);
    if (tab === 'analytics' || (tab === 'links' && !state.stats)) loadStats();
  }

  async function loadStats() {
    try {
      state.stats = await api('GET', `/api/admin/stats?days=${state.statsDays}`);
      if (state.tab === 'analytics' || state.tab === 'links') {
        if (state.tab === 'links') {
          // Only refresh click badges, without disturbing inputs.
          for (const li of $$('.link-item[data-id]')) {
            const badge = $('.clicks-badge', li);
            if (badge) badge.lastChild.textContent = fmt(state.stats.clicks[li.dataset.id] || 0);
          }
        } else renderPanel();
      }
    } catch (err) {
      toast(err.message, { error: true });
    }
  }

  // --------------------------------------------------------- interactions

  const PRESET_KEYS = /^theme\.(font|textColor|background\.(type|color|from|to|angle)|button\.)/;

  function setValue(path, value) {
    setPath(state.site, path, value);
    if (PRESET_KEYS.test(path)) state.site.theme.preset = 'custom';
  }

  function onInput(e) {
    const el = e.target;
    if (el.dataset.bind) {
      const path = el.dataset.bind;
      let value;
      if (el.type === 'checkbox') value = el.checked;
      else if (el.type === 'range') value = Number(el.value);
      else if (el.closest('.color')) {
        value = el.value.trim().toLowerCase();
        if (el.type === 'text') {
          if (!/^#[0-9a-f]{6}$/.test(value)) return el.classList.add('invalid');
          el.classList.remove('invalid');
        }
        const sibling = $(`input[data-bind="${path}"]:not([type="${el.type}"])`, el.closest('.color'));
        if (sibling) sibling.value = value;
      } else value = el.value;
      setValue(path, value);
      const out = $(`output[data-out="${path}"]`);
      if (out) out.textContent = `${value}${$(`input[type="range"][data-bind="${path}"]`)?.dataset.unit ?? ''}`;
      if (path === 'theme.font') $('.font-preview').style.fontFamily = `'${value}'`;
      if (PRESET_KEYS.test(path)) updateSamples();
      if (path === 'theme.button.radius') syncRadiusSeg();
      changed();
      return;
    }
    if (el.dataset.link) {
      const link = state.site.links.find((l) => l.id === el.dataset.link);
      if (!link) return;
      const f = el.dataset.field;
      if (f === 'enabled') {
        link.enabled = el.checked;
        el.closest('.link-item').classList.toggle('is-disabled', !el.checked);
        el.closest('.switch').title = el.checked ? 'Visible' : 'Hidden';
      } else if (f === 'url') {
        link.url = el.value.trim();
        el.classList.toggle('invalid', !!link.url && !looksLikeUrl(link.url));
      } else link[f] = el.value;
      if (f === 'highlight') return changed({ rerender: true });
      return changed();
    }
    if (el.dataset.social) {
      const s = state.site.socials.find((x) => x.id === el.dataset.social);
      if (!s) return;
      if (el.dataset.field === 'platform') {
        s.platform = el.value;
        return changed({ rerender: true });
      }
      s.url = el.value.trim();
      el.classList.toggle('invalid', !!s.url && !looksLikeUrl(s.url));
      changed();
    }
  }

  const looksLikeUrl = (s) => /^(https?:\/\/[^\s]+\.[^\s]+|mailto:[^\s]+@[^\s]+|tel:[+\d][\d\s()-]+|[\w-]+(\.[\w-]+)+(\/\S*)?)$/i.test(s);

  /** Refresh the small button/background swatches without re-rendering inputs. */
  function updateSamples() {
    const t = state.site.theme;
    for (const wrap of $$('.sample-wrap')) {
      wrap.style.background = backgroundCss(t.background);
      const btn = wrap.firstElementChild;
      const style = wrap.closest('[data-value]').dataset.value;
      btn.setAttribute('style', `display:block;${buttonSampleCss(style, t.button)}`);
    }
    for (const p of $$('.preset')) p.setAttribute('aria-pressed', String(p.dataset.preset === t.preset));
  }

  function syncRadiusSeg() {
    const r = state.site.theme.button.radius;
    for (const b of $$('[data-set="theme.button.radius"]')) b.setAttribute('aria-pressed', String(Number(b.dataset.value) === r));
  }

  function listFor(name) {
    return name === 'socials' ? state.site.socials : state.site.links;
  }

  function move(listName, id, dir) {
    const list = listFor(listName);
    const i = list.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    return true;
  }

  async function onClick(e) {
    const setBtn = e.target.closest('[data-set]');
    if (setBtn) {
      const path = setBtn.dataset.set;
      const raw = setBtn.dataset.value;
      const current = getPath(state.site, path);
      setValue(path, typeof current === 'number' ? Number(raw) : raw);
      return changed({ rerender: true });
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    const site = state.site;
    const link = id && site.links.find((l) => l.id === id);

    switch (action) {
      case 'add-link':
      case 'add-header': {
        const item = {
          id: newId(),
          type: action === 'add-link' ? 'link' : 'header',
          title: '',
          url: '',
          thumbnail: null,
          enabled: true,
          highlight: 'none',
        };
        site.links.unshift(item);
        changed({ rerender: true });
        $(`[data-link="${item.id}"][data-field="title"]`)?.focus();
        break;
      }
      case 'delete': {
        const list = listFor(btn.dataset.list);
        const i = list.findIndex((x) => x.id === id);
        if (i < 0) break;
        const [removed] = list.splice(i, 1);
        changed({ rerender: true });
        toast(`Deleted ${removed.title || PLATFORM_LABEL(removed) || 'item'}`, {
          action: 'Undo',
          onAction: () => {
            list.splice(i, 0, removed);
            changed({ rerender: true });
          },
        });
        break;
      }
      case 'move':
        if (move(btn.dataset.list, id, Number(btn.dataset.dir))) changed({ rerender: true });
        break;
      case 'toggle-extra':
        state.openExtras.has(id) ? state.openExtras.delete(id) : state.openExtras.add(id);
        renderPanel();
        break;
      case 'upload-thumb':
        pickImage((url) => {
          link.thumbnail = url;
          changed({ rerender: true });
        });
        break;
      case 'remove-thumb':
        link.thumbnail = null;
        changed({ rerender: true });
        break;
      case 'apply-preset': {
        const p = state.meta.presets[btn.dataset.preset];
        const t = site.theme;
        t.preset = btn.dataset.preset;
        t.font = p.font;
        t.textColor = p.textColor;
        t.background = { ...t.background, ...p.background };
        t.button = { ...p.button };
        changed({ rerender: true });
        break;
      }
      case 'upload-avatar':
        pickImage((url) => {
          site.profile.avatar = url;
          if (site.theme.avatar.shape === 'hidden') site.theme.avatar.shape = 'circle';
          changed({ rerender: true });
        });
        break;
      case 'remove-avatar':
        site.profile.avatar = null;
        changed({ rerender: true });
        break;
      case 'upload-bg':
        pickImage((url) => {
          site.theme.background.image = url;
          site.theme.background.type = 'image';
          changed({ rerender: true });
        });
        break;
      case 'remove-bg':
        site.theme.background.image = null;
        changed({ rerender: true });
        break;
      case 'add-social': {
        const s = { id: newId(), platform: btn.dataset.platform, url: '' };
        site.socials.push(s);
        changed({ rerender: true });
        $(`[data-social="${s.id}"][data-field="url"]`)?.focus();
        break;
      }
      case 'stats-range':
        state.statsDays = Number(btn.dataset.days);
        state.stats = null;
        renderPanel();
        loadStats();
        break;
      case 'reset-stats':
        if (!confirm('Reset all views and clicks? This cannot be undone.')) break;
        try {
          await api('DELETE', '/api/admin/stats');
          toast('Stats reset');
          loadStats();
        } catch (err) {
          toast(err.message, { error: true });
        }
        break;
      case 'prune-images':
        try {
          const { deleted } = await api('POST', '/api/admin/prune-images');
          toast(deleted ? `Deleted ${deleted} unused image${deleted === 1 ? '' : 's'}` : 'No unused images found');
        } catch (err) {
          toast(err.message, { error: true });
        }
        break;
      case 'logout':
        await api('POST', '/api/auth/logout').catch(() => {});
        showLogin();
        break;
      case 'open-preview':
        $('.preview-pane').classList.add('open');
        break;
      case 'close-preview':
        $('.preview-pane').classList.remove('open');
        break;
      default:
    }
  }

  const PLATFORM_LABEL = (item) => (item.platform ? state.meta.platforms[item.platform]?.label : '');

  // Drag-and-drop reordering (mouse) + arrow keys on the handle (keyboard).
  let dragId = null;
  let dragList = null;

  function initDrag(panel) {
    panel.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('.handle');
      if (handle) handle.closest('[data-id]').draggable = true;
    });
    panel.addEventListener('dragstart', (e) => {
      const item = e.target.closest('[data-list][data-id]');
      if (!item) return;
      dragId = item.dataset.id;
      dragList = item.dataset.list;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
      requestAnimationFrame(() => item.classList.add('dragging'));
    });
    panel.addEventListener('dragover', (e) => {
      const over = e.target.closest('[data-list][data-id]');
      if (!dragId || !over || over.dataset.list !== dragList) return;
      e.preventDefault();
      const after = e.clientY > over.getBoundingClientRect().top + over.offsetHeight / 2;
      $$('.drop-before, .drop-after', panel).forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      if (over.dataset.id !== dragId) over.classList.add(after ? 'drop-after' : 'drop-before');
    });
    panel.addEventListener('drop', (e) => {
      const over = e.target.closest('[data-list][data-id]');
      if (!dragId || !over || over.dataset.list !== dragList) return;
      e.preventDefault();
      const list = listFor(dragList);
      const from = list.findIndex((x) => x.id === dragId);
      const after = over.classList.contains('drop-after');
      const [item] = list.splice(from, 1);
      let to = list.findIndex((x) => x.id === over.dataset.id);
      if (after) to += 1;
      list.splice(to, 0, item);
      dragId = null;
      changed({ rerender: true });
    });
    panel.addEventListener('dragend', () => {
      dragId = null;
      $$('[draggable="true"]', panel).forEach((x) => (x.draggable = false));
      $$('.dragging, .drop-before, .drop-after', panel).forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after'));
    });
    panel.addEventListener('keydown', (e) => {
      const handle = e.target.closest('.handle');
      if (!handle || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const item = handle.closest('[data-id]');
      if (move(item.dataset.list, item.dataset.id, e.key === 'ArrowUp' ? -1 : 1)) changed({ rerender: true });
    });
  }

  // --------------------------------------------------------------- boot

  function showLogin(needsSetup = false) {
    $('#app-view').hidden = true;
    $('#login-view').hidden = false;
    $('#setup-hint').hidden = !needsSetup;
    $('#login-form [name=email]').focus();
  }

  async function showApp() {
    const [meta, site] = await Promise.all([api('GET', '/api/admin/meta'), api('GET', '/api/admin/site')]);
    state.meta = meta;
    state.site = site;
    // Load every selectable font once so previews in the admin render correctly.
    if (!$('#admin-fonts')) {
      const link = document.createElement('link');
      link.id = 'admin-fonts';
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?${meta.fonts
        .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}`)
        .join('&')}&display=swap`;
      document.head.appendChild(link);
    }
    $('#login-view').hidden = true;
    $('#app-view').hidden = false;
    setStatus('All changes saved');
    setTab(state.tab);
    updatePreview();
  }

  async function boot() {
    const panel = $('#panel');
    const host = $('#preview-host');
    new ResizeObserver(() => host.style.setProperty('--scale', String(host.clientWidth / 390 || 1))).observe(host);
    panel.addEventListener('input', onInput);
    // One delegated listener for the whole app (panel re-renders detach targets,
    // so a second "outside the panel" listener would double-handle clicks).
    $('#app-view').addEventListener('click', onClick);
    initDrag(panel);
    $('.tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) setTab(b.dataset.tab);
    });
    $('.tabs').addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tabs = $$('.tabs button');
      const i = tabs.findIndex((t) => t.dataset.tab === state.tab);
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      setTab(next.dataset.tab);
      next.focus();
    });
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => state.tab === 'analytics' && drawChart(), 150);
    });

    panel.addEventListener('submit', async (e) => {
      if (e.target.id !== 'password-form') return;
      e.preventDefault();
      const form = e.target;
      const err = $('#password-error');
      err.textContent = '';
      const body = Object.fromEntries(new FormData(form));
      if (body.newPassword.length < 8) return (err.textContent = 'New password must be at least 8 characters.');
      try {
        await api('POST', '/api/admin/password', { currentPassword: body.currentPassword, newPassword: body.newPassword });
        form.reset();
        toast('Password updated');
      } catch (ex) {
        err.textContent = ex.message;
      }
    });

    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const err = $('#login-error');
      const button = $('button[type=submit]', form);
      err.textContent = '';
      button.disabled = true;
      try {
        const { user } = await api('POST', '/api/auth/login', Object.fromEntries(new FormData(form)));
        state.user = user;
        form.reset();
        await showApp();
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        button.disabled = false;
      }
    });

    try {
      const { user, needsSetup } = await api('GET', '/api/auth/me');
      if (!user) return showLogin(needsSetup);
      state.user = user;
      await showApp();
    } catch (err) {
      showLogin();
      $('#login-error').textContent = err.message;
    }
  }

  boot();
})();
