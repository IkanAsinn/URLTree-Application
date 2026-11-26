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

  const app = createApp({ repo: new Repo(pool), auth, trustProxy: process.env.TRUST_PROXY });
  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, () => console.log(`URLTree running on http://localhost:${port}  (admin: /admin)`));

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
