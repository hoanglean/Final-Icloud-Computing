const { findSession, newSession } = require('../services/session');
async function resolveAuth(req, res, users, pool) {
      const cookie = /(?:^|;\s*)inventory\.sid=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '');
      let id = cookie?.[1], session = id ? await findSession(pool, id) : null;
      if (!session) ({ id, session } = await newSession(pool, res));
      const user = users.find(u => u.id === session.userId && u.isActive && u.version === session.version && ['admin','staff'].includes(u.role));
  return { id, session, user };
}
function hasRole(user, role) {
  return Boolean(user && (user.role === 'admin' || user.role === role));
}
module.exports = { resolveAuth, hasRole };
