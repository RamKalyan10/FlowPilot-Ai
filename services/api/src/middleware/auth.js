import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { verifyFirebaseIdToken } from '../auth/firebase.js';
import { verifyAppSessionToken } from '../auth/sessionService.js';
import { parseSessionCookie } from '../routes/auth.js';
import { findOrCreateUserByFirebase, findUserById } from '../repositories/userRepo.js';
import { recordPresentActiveUser } from '../observability/metrics.js';

export async function requireAuth(req, _res, next) {
  try {
    // 1. Check 1-day (86400s) FlowPilot session token (header or HttpOnly cookie)
    const sessionToken = req.headers['x-session-token'] || parseSessionCookie(req.headers.cookie);
    if (sessionToken) {
      const sessionData = await verifyAppSessionToken(String(sessionToken)).catch(() => null);
      if (sessionData?.userId) {
        const user = await findUserById(sessionData.userId);
        if (user) {
          req.user = user;
          req.sessionData = sessionData;
          recordPresentActiveUser(user.id);
          return next();
        }
      }
    }

    // 2. Fallback to Firebase ID Bearer token verification
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Missing or invalid Authorization header', 401);
    }
    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Empty bearer token', 401);
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    const user = await findOrCreateUserByFirebase({
      firebaseUid: decoded.uid,
      email: decoded.email || `${decoded.uid}@firebase.local`,
      displayName: decoded.name || '',
      avatarUrl: decoded.picture || null,
    });

    req.user = user;
    req.firebaseClaims = decoded;
    recordPresentActiveUser(user.id);
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    console.error('Auth error:', err.message);
    return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid or expired authentication token', 401));
  }
}
