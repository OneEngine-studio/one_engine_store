// The payments token expiry hint: read without re-verifying (the token arrives over TLS from our
// own service), but an implausible expiry must fall back to the short default.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return { ipcMain: { handle() {} }, shell: {} };
  }
  return originalLoad.call(this, request, ...rest);
};

// payments.cjs pulls in platform.cjs, which needs more of the electron surface.
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return {
      ipcMain: { handle() {}, on() {} },
      shell: {},
      app: { isPackaged: true, getPath: () => root, getVersion: () => '1.2.0' },
      safeStorage: { isEncryptionAvailable: () => false },
    };
  }
  return originalLoad.call(this, request, ...rest);
};

const { jwtExpiry } = require('../electron/payments.cjs');

const tokenWithExp = (exp) => `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`;

test('jwtExpiry trusts a near-future exp and rejects implausible ones', () => {
  const soon = Math.floor(Date.now() / 1000) + 600;
  assert.equal(jwtExpiry(tokenWithExp(soon)), soon * 1000);
  // No exp, past exp (still returned as-is; the caller treats past as expired) and garbage.
  assert.equal(jwtExpiry('h.' + Buffer.from('{}').toString('base64url') + '.s'), 0);
  assert.equal(jwtExpiry('not-a-jwt'), 0);
  // Absurdly far ahead (> 24 h) is not trusted.
  const far = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
  assert.equal(jwtExpiry(tokenWithExp(far)), 0);
});

test('payments route allowlist rejects lookalikes and non-listed verbs', () => {
  const { findRoute, cleanBody } = require('../electron/payments.cjs');
  assert.ok(findRoute('GET', '/api/v1/coin-bundles'));
  assert.equal(findRoute('POST', '/api/v1/coin-bundles'), undefined);
  assert.equal(findRoute('GET', '/api/v1/wallet/me/extra'), undefined);
  assert.equal(findRoute('GET', '/api/v1/admin'), undefined);
  assert.equal(cleanBody('/api/v1/shop/purchases', { itemSku: 'x'.repeat(65) }), null);
  assert.deepEqual(cleanBody('/api/v1/shop/purchases', { itemSku: 'ok_1' }), { itemSku: 'ok_1' });
});

test('stripe checkout url must be a hosted /c/ page', () => {
  const { stripeCheckoutUrl } = require('../electron/payments.cjs');
  assert.ok(stripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_abc'));
  assert.equal(stripeCheckoutUrl('https://checkout.stripe.com/'), '');
  assert.equal(stripeCheckoutUrl('https://checkout.stripe.com/session/abc'), '');
});
