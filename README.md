# URLTree

A self-hosted link-in-bio page (like Linktree) with an admin panel where you
can customize the layout, link styles, pictures, colors and fonts, and see a
live preview while you edit.

**Stack:** Node.js + Express, PostgreSQL. There is no build step, and the admin
UI is plain HTML/CSS/JS.

## Features

**Public page** (`/`)
- Profile photo, name, bio and an optional verified badge.
- Links with optional thumbnails, section headers, and a hide/show toggle per link.
- Highlight effects on individual links: pulse, shake and glow.
- Social icons for about 28 platforms (Instagram, X, TikTok, YouTube, GitHub, LinkedIn, email, phone and more).
- A share button (native share sheet on phones, copies the link elsewhere).
- Open Graph tags, so link previews show your name, bio and photo.
- Respects `prefers-reduced-motion`.

**Admin panel** (`/admin`)
- **Links:** add, edit, drag to reorder (or arrow keys on the handle), hide/show, delete with undo, upload thumbnails, set a highlight.
- **Appearance:**
  - 8 theme presets: Minimal, Midnight, Sunset, Forest, Brutal, Paper, Ocean, Terminal.
  - **Layout:** Stack, Grid (2 columns) or Cards (large image cards); center/left alignment; spacing; page width.
  - **Buttons:** Fill, Outline, Soft, Hard shadow, Glass, Minimal; corner radius; colors; hover effect (lift / grow / press / none).
  - **Background:** solid color, gradient (two colors + angle) or an uploaded image with darken and blur.
  - **Profile photo:** shape (circle / rounded / square / hidden) and size.
  - **Text:** 11 Google Fonts and the text color.
- **Socials:** add platforms, reorder, and place them under the bio, at the page bottom, or hide them.
- **Analytics:** page views, link clicks, click rate, a daily views chart (7/30/90 days) and clicks per link. Bots and link-preview crawlers are ignored.
- **Settings:** page title and description for search and sharing, change password, delete unused images.
- Changes save automatically, and the phone-frame preview updates as you type.

## Quick start

Requirements: Node.js 18.17+ and PostgreSQL 12+.

```bash
npm install
```

Create a database, for example `createdb urltree`. Then point the app at it:

```bash
cp .env.example .env
```

```bash
export DATABASE_URL=postgres://user:password@localhost:5432/urltree
```

Create your admin account. You'll be prompted for a password:

```bash
npm run create-admin -- you@example.com
```

Start the server:

```bash
npm start
```

Open <http://localhost:4000/admin> to edit, and <http://localhost:4000/> to see the page.

Database tables are created automatically on startup (`migrations/*.sql`, tracked
in a `schema_migrations` table). Running `create-admin` again with an existing
email resets that account's password.

### Deploying on Dokploy

1. Create a PostgreSQL database in Dokploy and copy its internal connection URL.
2. Create an **Application** from this repository with the **Dockerfile** build type.
3. Under **Environment**, set:
   - `DATABASE_URL`: the internal connection URL from step 1.
   - `TRUST_PROXY=1`, because Dokploy's Traefik proxy sits in front of the app.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`, for the first login. They only create
     the first admin, and only when no admin exists yet.
4. Under **Domains**, add your domain with container port **4000**, with HTTPS enabled.

The image sets `NODE_ENV=production`, so the login cookie is only sent over HTTPS.
If you test over plain `http://`, set `NODE_ENV=development` or signing in will
not stick.

You don't need to publish a host port on Dokploy. Traefik routes traffic to the
container, so the app's port never conflicts with Dokploy's own UI on port 3000.

To build and run the image somewhere else:

```bash
docker build -t urltree .
```

```bash
docker run -p 4000:4000 -e DATABASE_URL=postgres://user:password@host:5432/urltree -e NODE_ENV=development urltree
```

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — (required) | PostgreSQL connection string. Add `?sslmode=require` for hosted databases. |
| `PORT` | `4000` | Port the app listens on inside the container or host. |
| `HOST` | all interfaces | Address to bind to (the Docker image sets `0.0.0.0`). |
| `NODE_ENV` | — | Set to `production` when served over HTTPS (marks the session cookie `Secure`). |
| `TRUST_PROXY` | — | Set (e.g. `1`) behind a reverse proxy so rate limiting sees real client IPs. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | — | Bootstrap the first admin on startup. |
| `PGSSL` | — | `true` forces TLS to the database even without `sslmode` in the URL. |
| `PGSSL_REJECT_UNAUTHORIZED` | `true` | Set `false` only for providers with self-signed certificates. |
| `PG_POOL_MAX` | `10` | Max database connections. |

## How data is stored

All data lives in PostgreSQL, so the Node process is stateless. You can restart
it, redeploy it or run several copies.

| Table | Contents |
|---|---|
| `site_config` | One row: the whole page (profile, links, socials, theme, SEO) as `jsonb`. |
| `admin_users` | Admin accounts, with scrypt password hashes. |
| `admin_sessions` | Login sessions. Only a SHA-256 of the session token is stored. |
| `images` | Uploaded images as `bytea`, served from `/img/<name>` with long-lived cache headers. |
| `link_clicks`, `daily_stats` | Analytics counters, updated with atomic upserts. |

Back up with `pg_dump`. That includes your images.

## Security notes

- Everything the admin saves is validated on the server (`src/schema.js`):
  - Colors must be hex values.
  - Fonts, styles and layouts must come from a whitelist.
  - Numbers are clamped to allowed ranges.
  - Link URLs must be `http(s)`, `mailto:` or `tel:`, so `javascript:` URLs are rejected.
- All text on the public page is HTML-escaped, and a strict Content-Security-Policy is sent.
- Uploads are limited to 5 MB. Images are checked by their real file signature (PNG, JPEG, GIF, WebP, AVIF); SVG is not accepted.
- Session cookies are `HttpOnly` and `SameSite=Strict`. Every state-changing API call must also carry an `X-URLTree` header, which blocks CSRF.
- Login and password changes are rate-limited (10 attempts per 15 minutes per IP).
- The admin preview runs in a sandboxed iframe with no scripts.

## Development

Restart automatically on file changes:

```bash
npm run dev
```

Run the tests. The API tests need a throwaway database, because its `public`
schema is **dropped**; without `TEST_DATABASE_URL` they are skipped:

```bash
TEST_DATABASE_URL=postgres://user:password@localhost:5432/urltree_test npm test
```

### Project layout

```
server.js              entry point: DB pool, migrations, HTTP server
src/app.js             Express routes (public page, auth, admin API)
src/render.js          server-side renderer for the public page (also used for previews)
src/schema.js          validation/sanitization of the page config
src/defaults.js        default content and theme presets
src/icons.js           social platform list and icons
src/repo.js            PostgreSQL data access (site, analytics, images)
src/auth.js            admin accounts, password hashing, sessions
src/db.js              connection pool and migration runner
migrations/            SQL migrations, applied in order on startup
public/page.css|js     public page styles and click tracking/share script
public/admin/          admin single-page app
scripts/create-admin.js
```

Social icons come from [Simple Icons](https://simpleicons.org) (CC0). Brand
names and logos belong to their owners.
