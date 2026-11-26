'use strict';

const crypto = require('crypto');
const { defaultSite } = require('./defaults');
const { sanitizeSite } = require('./schema');

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif' };
const CACHE_MS = 5000;

/** Page content, analytics and image storage on PostgreSQL. */
class Repo {
  constructor(pool) {
    this.pool = pool;
    this.cache = null;
  }

  async getSite() {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return structuredClone(this.cache.site);
    const { rows } = await this.pool.query('SELECT data FROM site_config WHERE id = 1');
    let site;
    if (rows.length) {
      // Re-validate on read so older saved data picks up new defaults.
      site = sanitizeSite(rows[0].data);
    } else {
      site = defaultSite();
      await this.pool.query('INSERT INTO site_config (id, data) VALUES (1, $1) ON CONFLICT (id) DO NOTHING', [site]);
    }
    this.cache = { site, at: Date.now() };
    return structuredClone(site);
  }

  async saveSite(site) {
    await this.pool.query(
      `INSERT INTO site_config (id, data, updated_at) VALUES (1, $1, now())
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [site]
    );
    this.cache = { site: structuredClone(site), at: Date.now() };
    return site;
  }

  async recordView() {
    await this.pool.query(
      `INSERT INTO daily_stats (day, views) VALUES (CURRENT_DATE, 1)
       ON CONFLICT (day) DO UPDATE SET views = daily_stats.views + 1`
    );
  }

  async recordClick(linkId) {
    await this.pool.query(
      `WITH c AS (
         INSERT INTO link_clicks (link_id, clicks) VALUES ($1, 1)
         ON CONFLICT (link_id) DO UPDATE SET clicks = link_clicks.clicks + 1
       )
       INSERT INTO daily_stats (day, clicks) VALUES (CURRENT_DATE, 1)
       ON CONFLICT (day) DO UPDATE SET clicks = daily_stats.clicks + 1`,
      [linkId]
    );
  }

  async getStats(days = 30) {
    const [totals, clicks, daily] = await Promise.all([
      this.pool.query('SELECT COALESCE(SUM(views),0)::bigint AS views, COALESCE(SUM(clicks),0)::bigint AS clicks FROM daily_stats'),
      this.pool.query('SELECT link_id, clicks FROM link_clicks'),
      this.pool.query(
        `SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(s.views,0)::bigint AS views, COALESCE(s.clicks,0)::bigint AS clicks
           FROM generate_series(CURRENT_DATE - ($1::int - 1), CURRENT_DATE, interval '1 day') AS d
           LEFT JOIN daily_stats s ON s.day = d::date
          ORDER BY d`,
        [days]
      ),
    ]);
    return {
      totals: { views: Number(totals.rows[0].views), clicks: Number(totals.rows[0].clicks) },
      clicks: Object.fromEntries(clicks.rows.map((r) => [r.link_id, Number(r.clicks)])),
      daily: daily.rows.map((r) => ({ day: r.day, views: Number(r.views), clicks: Number(r.clicks) })),
    };
  }

  async resetStats() {
    await this.pool.query('TRUNCATE link_clicks, daily_stats');
  }

  async saveImage(buffer, mime) {
    const name = `${crypto.randomBytes(16).toString('hex')}.${EXT[mime]}`;
    await this.pool.query('INSERT INTO images (name, mime, data) VALUES ($1, $2, $3)', [name, mime, buffer]);
    return `/img/${name}`;
  }

  async getImage(name) {
    const { rows } = await this.pool.query('SELECT mime, data FROM images WHERE name = $1', [name]);
    return rows[0] || null;
  }

  /** Deletes uploaded images the current page no longer references. */
  async pruneImages(site) {
    const used = JSON.stringify(site).match(/\/img\/[a-f0-9]{32}\.[a-z]+/g) || [];
    const names = [...new Set(used.map((u) => u.slice(5)))];
    const { rowCount } = await this.pool.query(
      `DELETE FROM images WHERE NOT (name = ANY($1::text[])) AND created_at < now() - interval '1 day'`,
      [names]
    );
    return rowCount;
  }
}

module.exports = { Repo, EXT };
