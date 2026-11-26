'use strict';

const si = require('simple-icons');

const svg = (inner) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="currentColor">${inner}</svg>`;

const fromSimpleIcons = (key) => {
  const icon = si[key];
  return icon ? svg(`<path d="${icon.path}"/>`) : null;
};

const strokeIcon = (inner) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

const CUSTOM = {
  linkedin: svg(
    '<path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/>'
  ),
  email: strokeIcon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  phone: strokeIcon(
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>'
  ),
  website: strokeIcon(
    '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>'
  ),
};

/** Supported social platforms: key -> { label, simple-icons key, url placeholder }. */
const PLATFORMS = {
  instagram: { label: 'Instagram', si: 'siInstagram', placeholder: 'https://instagram.com/username' },
  x: { label: 'X (Twitter)', si: 'siX', placeholder: 'https://x.com/username' },
  tiktok: { label: 'TikTok', si: 'siTiktok', placeholder: 'https://tiktok.com/@username' },
  youtube: { label: 'YouTube', si: 'siYoutube', placeholder: 'https://youtube.com/@channel' },
  facebook: { label: 'Facebook', si: 'siFacebook', placeholder: 'https://facebook.com/username' },
  threads: { label: 'Threads', si: 'siThreads', placeholder: 'https://threads.net/@username' },
  bluesky: { label: 'Bluesky', si: 'siBluesky', placeholder: 'https://bsky.app/profile/handle' },
  mastodon: { label: 'Mastodon', si: 'siMastodon', placeholder: 'https://mastodon.social/@username' },
  linkedin: { label: 'LinkedIn', placeholder: 'https://linkedin.com/in/username' },
  github: { label: 'GitHub', si: 'siGithub', placeholder: 'https://github.com/username' },
  dribbble: { label: 'Dribbble', si: 'siDribbble', placeholder: 'https://dribbble.com/username' },
  behance: { label: 'Behance', si: 'siBehance', placeholder: 'https://behance.net/username' },
  pinterest: { label: 'Pinterest', si: 'siPinterest', placeholder: 'https://pinterest.com/username' },
  snapchat: { label: 'Snapchat', si: 'siSnapchat', placeholder: 'https://snapchat.com/add/username' },
  twitch: { label: 'Twitch', si: 'siTwitch', placeholder: 'https://twitch.tv/username' },
  discord: { label: 'Discord', si: 'siDiscord', placeholder: 'https://discord.gg/invite' },
  spotify: { label: 'Spotify', si: 'siSpotify', placeholder: 'https://open.spotify.com/artist/…' },
  applemusic: { label: 'Apple Music', si: 'siApplemusic', placeholder: 'https://music.apple.com/…' },
  soundcloud: { label: 'SoundCloud', si: 'siSoundcloud', placeholder: 'https://soundcloud.com/username' },
  whatsapp: { label: 'WhatsApp', si: 'siWhatsapp', placeholder: 'https://wa.me/15551234567' },
  telegram: { label: 'Telegram', si: 'siTelegram', placeholder: 'https://t.me/username' },
  medium: { label: 'Medium', si: 'siMedium', placeholder: 'https://medium.com/@username' },
  substack: { label: 'Substack', si: 'siSubstack', placeholder: 'https://name.substack.com' },
  patreon: { label: 'Patreon', si: 'siPatreon', placeholder: 'https://patreon.com/username' },
  kofi: { label: 'Ko-fi', si: 'siKofi', placeholder: 'https://ko-fi.com/username' },
  email: { label: 'Email', placeholder: 'mailto:you@example.com' },
  phone: { label: 'Phone', placeholder: 'tel:+15551234567' },
  website: { label: 'Website', placeholder: 'https://example.com' },
};

const ICONS = {};
for (const [key, p] of Object.entries(PLATFORMS)) {
  ICONS[key] = CUSTOM[key] || (p.si && fromSimpleIcons(p.si)) || CUSTOM.website;
}

const platformIcon = (key) => ICONS[key] || CUSTOM.website;

module.exports = { PLATFORMS, platformIcon, ICONS };
