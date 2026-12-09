// The payments bridge: only listed Platform API routes, rebuilt bodies, and Stripe's hosted page.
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

test('payments route allowlist rejects lookalikes and non-listed verbs', () => {
  const { findRoute, cleanBody } = require('../electron/payments.cjs');
  assert.ok(findRoute('GET', '/v1/products/railbound/coin-packs'));
  assert.equal(findRoute('POST', '/v1/products/railbound/coin-packs'), undefined);
  assert.ok(findRoute('GET', '/v1/payments/orders/ord_' + 'a'.repeat(32)));
  assert.equal(findRoute('GET', '/v1/payments/orders/ord_' + 'a'.repeat(32) + '/extra'), undefined);
  assert.equal(findRoute('GET', '/v1/payments/webhooks/stripe'), undefined);
  assert.equal(findRoute('DELETE', '/v1/payments/orders'), undefined);
  assert.equal(cleanBody('/v1/payments/checkout', { productId: 'railbound', packId: 'x'.repeat(65) }), null);
  assert.deepEqual(cleanBody('/v1/payments/checkout', { productId: 'railbound', packId: 'coins_1000', amount: 1 }), { productId: 'railbound', packId: 'coins_1000' });
});

test('stripe checkout url must be https on checkout.stripe.com', () => {
  const { stripeCheckoutUrl } = require('../electron/payments.cjs');
  assert.ok(stripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_abc#fid'));
  assert.ok(stripeCheckoutUrl('https://checkout.stripe.com/g/pay/cs_test_abc'));
  assert.equal(stripeCheckoutUrl('https://checkout.stripe.com/'), '');
  assert.equal(stripeCheckoutUrl('http://checkout.stripe.com/c/pay/cs_test_abc'), '');
  assert.equal(stripeCheckoutUrl('https://checkout.stripe.com.evil.example/c/pay/x'), '');
  assert.equal(stripeCheckoutUrl('https://user:pw@checkout.stripe.com/c/pay/x'), '');
  assert.equal(stripeCheckoutUrl('javascript:alert(1)'), '');
});
