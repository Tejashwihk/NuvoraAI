import { config } from '../config.js';
import { getUserBySessionToken } from '../services/auth.js';

export function attachUser(req, _res, next) {
  const token = req.cookies?.[config.cookieName];
  req.user = token ? getUserBySessionToken(token) : null;
  req.sessionToken = token || null;
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
      code: 'UNAUTHORIZED',
    });
  }
  next();
}
