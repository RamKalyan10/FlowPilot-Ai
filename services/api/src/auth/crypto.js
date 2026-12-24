import crypto from 'node:crypto';
import { config } from '../config/env.js';

function getKeyBuffer() {
  const raw = config.encryption.key;
  if (!raw) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY is not configured');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  const b64 = Buffer.from(raw, 'base64');
  if (b64.length === 32) {
    return b64;
  }
  throw new Error('CREDENTIAL_ENCRYPTION_KEY must be 32 bytes (64 hex chars or 32-byte base64)');
}

/**
 * Encrypts a JSON-serializable credential object using AES-256-GCM.
 * Returns ciphertext, iv, authTag, and keyVersion.
 */
export function encryptCredential(payload) {
  const key = getKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedPayload: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    encryptionAlgorithm: 'AES-256-GCM',
    keyVersion: config.encryption.keyVersion || 'v1',
  };
}

/**
 * Decrypts a credential vault document back to its JSON object.
 */
export function decryptCredential(doc) {
  const key = getKeyBuffer();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(doc.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(doc.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(doc.encryptedPayload, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}

export function sha256Hex(input) {
  const data = typeof input === 'string' ? input : JSON.stringify(input);
  return crypto.createHash('sha256').update(data).digest('hex');
}
