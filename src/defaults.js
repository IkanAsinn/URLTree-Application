'use strict';

const crypto = require('crypto');

const newId = () => crypto.randomBytes(6).toString('hex');

/**
 * Theme presets. Applying a preset overwrites font, colors, background and
 * button styling, but leaves layout, images and content untouched.
 */
const PRESETS = {
  minimal: {
    label: 'Minimal',
    font: 'Inter',
    textColor: '#111827',
    background: { type: 'solid', color: '#f5f5f4', from: '#f5f5f4', to: '#e7e5e4', angle: 180 },
    button: { style: 'fill', radius: 12, bg: '#ffffff', text: '#111827', shadowColor: '#111827', hover: 'lift' },
  },
  midnight: {
    label: 'Midnight',
    font: 'Space Grotesk',
    textColor: '#f8fafc',
    background: { type: 'gradient', color: '#0f172a', from: '#0f172a', to: '#312e81', angle: 160 },
    button: { style: 'glass', radius: 16, bg: '#ffffff', text: '#f8fafc', shadowColor: '#000000', hover: 'grow' },
  },
  sunset: {
    label: 'Sunset',
    font: 'Poppins',
    textColor: '#ffffff',
    background: { type: 'gradient', color: '#f97316', from: '#f97316', to: '#db2777', angle: 135 },
    button: { style: 'fill', radius: 999, bg: '#ffffff', text: '#be185d', shadowColor: '#7c2d12', hover: 'lift' },
  },
  forest: {
    label: 'Forest',
    font: 'DM Sans',
    textColor: '#ecfdf5',
    background: { type: 'solid', color: '#14532d', from: '#14532d', to: '#052e16', angle: 180 },
    button: { style: 'outline', radius: 10, bg: '#bbf7d0', text: '#ecfdf5', shadowColor: '#052e16', hover: 'lift' },
  },
  brutal: {
    label: 'Brutal',
    font: 'Space Grotesk',
    textColor: '#111111',
    background: { type: 'solid', color: '#fde047', from: '#fde047', to: '#facc15', angle: 180 },
    button: { style: 'hardshadow', radius: 0, bg: '#ffffff', text: '#111111', shadowColor: '#111111', hover: 'press' },
  },
  paper: {
    label: 'Paper',
    font: 'Playfair Display',
    textColor: '#292524',
    background: { type: 'solid', color: '#faf7f0', from: '#faf7f0', to: '#f1ebdd', angle: 180 },
    button: { style: 'soft', radius: 6, bg: '#e7dcc6', text: '#292524', shadowColor: '#292524', hover: 'lift' },
  },
  ocean: {
    label: 'Ocean',
    font: 'Bricolage Grotesque',
    textColor: '#f0f9ff',
    background: { type: 'gradient', color: '#0369a1', from: '#0ea5e9', to: '#1e3a8a', angle: 200 },
    button: { style: 'soft', radius: 14, bg: '#ffffff', text: '#f0f9ff', shadowColor: '#082f49', hover: 'grow' },
  },
  mono: {
    label: 'Terminal',
    font: 'JetBrains Mono',
    textColor: '#4ade80',
    background: { type: 'solid', color: '#0a0a0a', from: '#0a0a0a', to: '#171717', angle: 180 },
    button: { style: 'outline', radius: 2, bg: '#4ade80', text: '#4ade80', shadowColor: '#000000', hover: 'none' },
  },
};

function defaultSite() {
  const p = PRESETS.minimal;
  return {
    profile: {
      name: 'Your Name',
      bio: 'Creator · Builder · Coffee enthusiast',
      avatar: null,
      verified: false,
    },
    links: [
      { id: newId(), type: 'link', title: 'My website', url: 'https://example.com', thumbnail: null, enabled: true, highlight: 'none' },
      { id: newId(), type: 'header', title: 'Latest work', url: '', thumbnail: null, enabled: true, highlight: 'none' },
      { id: newId(), type: 'link', title: 'Read my blog', url: 'https://example.com/blog', thumbnail: null, enabled: true, highlight: 'none' },
      { id: newId(), type: 'link', title: 'Get in touch', url: 'mailto:hello@example.com', thumbnail: null, enabled: true, highlight: 'none' },
    ],
    socials: [
      { id: newId(), platform: 'instagram', url: 'https://instagram.com/' },
      { id: newId(), platform: 'github', url: 'https://github.com/' },
    ],
    theme: {
      preset: 'minimal',
      font: p.font,
      textColor: p.textColor,
      background: { ...p.background, image: null, overlay: 30, blur: 0 },
      button: { ...p.button },
      avatar: { shape: 'circle', size: 96 },
      layout: { type: 'list', align: 'center', gap: 14, maxWidth: 580, socialsPosition: 'top' },
    },
    seo: { title: '', description: '' },
  };
}

module.exports = { PRESETS, defaultSite, newId };
