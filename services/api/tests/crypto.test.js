import test from 'node:test';
import assert from 'node:assert/strict';

process.env.CREDENTIAL_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION = 'v1';

const { encryptCredential, decryptCredential, sha256Hex } = await import('../src/auth/crypto.js');
const { getSessionTtlSeconds, ONE_DAY_SECONDS } = await import('../src/auth/sessionService.js');
const { parseSessionCookie } = await import('../src/routes/auth.js');

test('default session duration is 1 day (86400 seconds) and cookie parser extracts fp_session', () => {
  assert.equal(ONE_DAY_SECONDS, 86400);
  assert.equal(getSessionTtlSeconds(), 86400);
  assert.equal(parseSessionCookie('other=1; fp_session=abc.123; path=/'), 'abc.123');
});

test('AES-256-GCM encrypts and decrypts credentials round-trip', () => {
  const secret = { accessToken: 'ya29.test-token', refreshToken: '1//test-refresh' };
  const encrypted = encryptCredential(secret);
  assert.ok(encrypted.encryptedPayload);
  assert.ok(encrypted.iv);
  assert.ok(encrypted.authTag);
  assert.equal(encrypted.encryptionAlgorithm, 'AES-256-GCM');
  assert.equal(encrypted.keyVersion, 'v1');

  const decrypted = decryptCredential(encrypted);
  assert.deepEqual(decrypted, secret);
});

test('sha256Hex produces deterministic hashes', () => {
  const h1 = sha256Hex({ a: 1, b: 'two' });
  const h2 = sha256Hex({ a: 1, b: 'two' });
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});
