import admin from 'firebase-admin';
import { config } from '../config/env.js';
import { logger } from '../config/databases.js';

let firebaseApp = null;

export function getFirebaseAuth() {
  if (!firebaseApp) {
    if (!config.firebase.projectId) {
      logger.warn('FIREBASE_PROJECT_ID is not configured; token verification will fail until configured.');
      return null;
    }
    if (config.firebase.clientEmail && config.firebase.privateKey) {
      firebaseApp = admin.initializeApp({
        credential: admin.credential.cert({
          projectId: config.firebase.projectId,
          clientEmail: config.firebase.clientEmail,
          privateKey: config.firebase.privateKey,
        }),
      });
    } else {
      // Allows verifyIdToken() using Google's public certificates when service account key creation is restricted
      firebaseApp = admin.initializeApp({
        projectId: config.firebase.projectId,
      });
    }
  }
  return admin.auth(firebaseApp);
}

export async function verifyFirebaseIdToken(idToken) {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Admin SDK is not configured on the backend');
  }
  const hasServiceAccount = Boolean(config.firebase.clientEmail && config.firebase.privateKey);
  return auth.verifyIdToken(idToken, hasServiceAccount);
}
