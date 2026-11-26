'use strict';

const { createPool, migrate } = require('./src/db');
const { Repo } = require('./src/repo');
const { Auth } = require('./src/auth');
const { createApp } = require('./src/app');

async function main() {
  const pool = createPool();
  await migrate(pool);

  const auth = new Auth(pool);

  // Optional bootstrap: create the first admin from env vars.
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD && (await auth.countAdmins()) === 0) {
    await auth.upsertAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
    console.log(`Created admin account ${process.env.ADMIN_EMAIL}`);
  }
  if ((await auth.countAdmins()) === 0) {
    console.warn('No admin account yet. Create one with:  npm run create-admin -- you@example.com');
  }

  // Env vars are strings: "1" must become the hop count 1 (Express would read
  // the string "1" as an IP address), and "true" must become true.
  const tp = process.env.TRUST_PROXY;
  const trustProxy = !tp ? undefined : /^\d+$/.test(tp) ? Number(tp) : tp === 'true' ? true : tp;

  const app = createApp({ repo: new Repo(pool), auth, trustProxy });
  const port = Number(process.env.PORT) || 4000;
  // HOST is optional: without it Node listens on every interface (IPv4 and IPv6).
  const host = process.env.HOST || undefined;
  const server = app.listen(port, host, () =>
    console.log(`URLTree running on http://${host && host !== '0.0.0.0' ? host : 'localhost'}:${port}  (admin: /admin)`)
  );

  const shutdown = () => {
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
