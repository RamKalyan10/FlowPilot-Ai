import { Router } from 'express';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { verifyFirebaseIdToken } from '../auth/firebase.js';
import { findOrCreateUserByFirebase } from '../repositories/userRepo.js';
import { createAppSession, revokeAppSessionToken } from '../auth/sessionService.js';
import { config } from '../config/env.js';
import { recordPresentActiveUser } from '../observability/metrics.js';

const router = Router();

export function parseSessionCookie(cookieHeader = '') {
  const parts = String(cookieHeader || '').split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'fp_session') return decodeURIComponent(rest.join('='));
  }
  return null;
}

router.post('/session', async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const idToken = req.body?.idToken || bearer;
    if (!idToken) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Firebase ID token is required to create session', 401);
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    const user = await findOrCreateUserByFirebase({
      firebaseUid: decoded.uid,
      email: decoded.email || `${decoded.uid}@firebase.local`,
      displayName: decoded.name || '',
      avatarUrl: decoded.picture || null,
    });

    const session = await createAppSession({ userId: user.id, firebaseUid: decoded.uid });
    recordPresentActiveUser(user.id);
    const isProd = config.nodeEnv === 'production';

    res.cookie('fp_session', session.sessionToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
      maxAge: session.ttlSeconds * 1000,
      path: '/',
    });

    res.status(201).json({
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
      ttlSeconds: session.ttlSeconds,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = req.headers['x-session-token'] || parseSessionCookie(req.headers.cookie);
    if (token) {
      await revokeAppSessionToken(String(token));
    }
    res.clearCookie('fp_session', { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
