const crypto = require('node:crypto');

const ttlSeconds = 7200;
const digest = id => crypto.createHash('sha256').update(id).digest('hex');

function setCookie(res, id, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `inventory.sid=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
}

async function findSession(pool, id) {
  const { rows } = await pool.query(
    'SELECT user_id AS "userId", version, csrf FROM public.app_sessions WHERE token_hash = $1 AND expires_at > now()',
    [digest(id)]
  );
  return rows[0];
}

async function newSession(pool, res, user = null) {
  const id = crypto.randomBytes(32).toString('hex');
  const session = { userId: user?.id ?? null, version: user?.version ?? null, csrf: crypto.randomBytes(32).toString('hex') };
  await pool.query(
    'INSERT INTO public.app_sessions (token_hash, user_id, version, csrf, expires_at) VALUES ($1, $2, $3, $4, now() + $5 * interval \'1 second\')',
    [digest(id), session.userId, session.version, session.csrf, ttlSeconds]
  );
  setCookie(res, id, ttlSeconds);
  return { id, session };
}

async function destroySession(pool, res, id) {
  await pool.query('DELETE FROM public.app_sessions WHERE token_hash = $1', [digest(id)]);
  setCookie(res, '', 0);
}

module.exports = { findSession, newSession, destroySession };
