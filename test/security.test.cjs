// The dev-server side of isAppUrl: with the app not packaged, both loopback spellings are the app.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return { app: { isPackaged: false, getPath: () => root, getVersion: () => '0.0.0' } };
  }
  return originalLoad.call(this, request, ...rest);
};

const { isAppUrl, DEV_ORIGIN, DEV_ORIGIN_IP } = require('../electron/security.cjs');

test('in development both localhost and 127.0.0.1 dev servers count as the app', () => {
  assert.ok(isAppUrl(DEV_ORIGIN));
  assert.ok(isAppUrl(DEV_ORIGIN_IP));
  assert.ok(isAppUrl(`${DEV_ORIGIN}/#/library`));
  assert.ok(isAppUrl(`${DEV_ORIGIN_IP}/#/library`));
  assert.ok(!isAppUrl('http://localhost:1421'));
  assert.ok(!isAppUrl('http://127.0.0.1:9999'));
  assert.ok(!isAppUrl('https://evil.example/'));
});

test('isTrustedSender rejects subframes and foreign urls', () => {
  const { isTrustedSender } = require('../electron/security.cjs');
  const frame = (parent, url) => ({ senderFrame: { parent, url } });
  assert.ok(!isTrustedSender(frame({}, 'https://evil.example/')));
  assert.ok(!isTrustedSender(frame({ not: 'null' }, 'http://localhost:1420')));
  assert.ok(isTrustedSender(frame(null, 'http://127.0.0.1:1420/x')));
  assert.ok(!isTrustedSender(null));
});
