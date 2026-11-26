'use strict';

// Usage: npm run create-admin -- you@example.com
// Creates an admin account, or resets the password of an existing one.
// The password is read from ADMIN_PASSWORD, or prompted for (hidden).

const readline = require('readline');
const { createPool, migrate } = require('../src/db');
const { Auth } = require('../src/auth');

function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : '');
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: npm run create-admin -- you@example.com');
    process.exit(1);
  }
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    password = await promptHidden('Password (min 8 characters): ');
    if (password !== (await promptHidden('Repeat password: '))) throw new Error('Passwords do not match');
  }

  const pool = createPool();
  try {
    await migrate(pool);
    const row = await new Auth(pool).upsertAdmin(email, password);
    console.log(row.created ? `Created admin ${row.email}` : `Password updated for ${row.email}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
