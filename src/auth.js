'use strict';

const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const SESSION_DAYS = 14;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return crypto.timingSafeEqual(actual, expected);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const normalizeEmail = (e) => String(e || '').trim().toLowerCase();

// Spent on unknown emails so response time doesn't reveal which emails exist.
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));

class Auth {
  constructor(pool) {
    this.pool = pool;
  }

  async countAdmins() {
    const { rows } = await this.pool.query('SELECT count(*)::int AS n FROM admin_users');
    return rows[0].n;
  }

  /** Creates an admin, or resets the password if the email already exists. */
  async upsertAdmin(email, password) {
    email = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('A valid email is required');
    if (typeof password !== 'string' || password.length < 8) throw new Error('Password must be at least 8 characters');
    const hash = await hashPassword(password);
    const { rows } = await this.pool.query(
      `INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       RETURNING id, email, (xmax = 0) AS created`,
      [email, hash]
    );
    // A password reset logs out every existing session for that admin.
    if (!rows[0].created) await this.pool.query('DELETE FROM admin_sessions WHERE user_id = $1', [rows[0].id]);
    return rows[0];
  }

  /** @returns {Promise<{token, user}|null>} */
  async login(email, password) {
    const { rows } = await this.pool.query('SELECT id, email, password_hash FROM admin_users WHERE email = $1', [
      normalizeEmail(email),
    ]);
    const user = rows[0];
    const ok = await verifyPassword(String(password || ''), user ? user.password_hash : await DUMMY_HASH);
    if (!user || !ok) return null;
    const token = crypto.randomBytes(32).toString('base64url');
    await this.pool.query(
      `INSERT INTO admin_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
      [sha256(token), user.id, SESSION_DAYS]
    );
    // Opportunistic cleanup of expired sessions.
    await this.pool.query('DELETE FROM admin_sessions WHERE expires_at < now()');
    return { token, user: { id: user.id, email: user.email }, maxAge: SESSION_DAYS * 864e5 };
  }

  /** @returns {Promise<{id, email}|null>} */
  async userForToken(token) {
    if (!token) return null;
    const { rows } = await this.pool.query(
      `SELECT u.id, u.email FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [sha256(token)]
    );
    return rows[0] || null;
  }

  async logout(token) {
    if (token) await this.pool.query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha256(token)]);
  }

  async changePassword(userId, currentPassword, newPassword, keepToken) {
    const { rows } = await this.pool.query('SELECT password_hash FROM admin_users WHERE id = $1', [userId]);
    if (!rows[0] || !(await verifyPassword(String(currentPassword || ''), rows[0].password_hash))) return false;
    if (typeof newPassword !== 'string' || newPassword.length < 8) throw new Error('Password must be at least 8 characters');
    await this.pool.query('UPDATE admin_users SET password_hash = $1 WHERE id = $2', [await hashPassword(newPassword), userId]);
    // Sign out every other device.
    await this.pool.query('DELETE FROM admin_sessions WHERE user_id = $1 AND token_hash <> $2', [userId, sha256(keepToken)]);
    return true;
  }
}

module.exports = { Auth, hashPassword, verifyPassword };
