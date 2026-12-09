import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, createToken, readToken } from '../src/security.js';

process.env.JWT_SECRET = 'live-bot-manager-test-secret-with-more-than-32-characters';

test('passwords are stored as salted scrypt hashes and verified safely', async () => {
  const first = await hashPassword('Correct-Horse-Battery-42');
  const second = await hashPassword('Correct-Horse-Battery-42');
  assert.match(first, /^scrypt:/);
  assert.notEqual(first, second, 'each password hash should use a fresh salt');
  assert.equal(await verifyPassword('Correct-Horse-Battery-42', first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
  assert.equal(await verifyPassword('anything', 'invalid-hash'), false);
});

test('JWT tokens are accepted only with a valid signature and configured secret', () => {
  const token = createToken({ id: 42, role: 'user' });
  const claims = readToken(token);
  assert.equal(claims.sub, '42');
  assert.equal(claims.role, 'user');
  assert.equal(readToken(token + 'tampered'), null);
  assert.equal(readToken('not-a-token'), null);

  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'too-short';
  assert.equal(readToken(token), null);
  process.env.JWT_SECRET = previousSecret;
});


test('LIVE runtime module can be loaded without eagerly loading the TikTok package', async () => {
  const live = await import('../src/live.js');
  assert.deepEqual(live.getLiveRuntime('missing'), { connected: false, connecting: false });
});
