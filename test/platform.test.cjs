// The Platform API allowlist in the main process: only listed routes, games routes gated.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return {
      app: { isPackaged: true, getPath: () => root, getVersion: () => '1.2.0' },
      ipcMain: { handle() {}, on() {} },
      safeStorage: { isEncryptionAvailable: () => false },
      shell: {},
    };
  }
  return originalLoad.call(this, request, ...rest);
};

const { findRoute } = require('../electron/platform.cjs');

test('public routes are reachable without a session', () => {
  assert.ok(findRoute('GET', '/healthz', false));
  assert.ok(findRoute('GET', '/v1/catalog', false));
  assert.ok(findRoute('GET', '/v1/catalog/railbound', false));
  assert.ok(findRoute('POST', '/v1/auth/login', false));
  assert.ok(findRoute('POST', '/v1/auth/register', false));
});

test('session routes need auth and reject lookalikes', () => {
  assert.ok(findRoute('GET', '/v1/me', false));
  assert.equal(findRoute('GET', '/v1/me/extra', false), undefined);
  assert.equal(findRoute('GET', '/v1/library/../admin', false), undefined);
  assert.equal(findRoute('DELETE', '/v1/me', false), undefined);
});

test('games routes exist only when games are enabled', () => {
  assert.equal(findRoute('POST', '/v1/library/railbound/claim', false), undefined);
  assert.ok(findRoute('POST', '/v1/library/railbound/claim', true));
  assert.equal(findRoute('GET', '/v1/products/railbound/builds/latest?platform=win64', false), undefined);
  assert.ok(findRoute('GET', '/v1/products/railbound/builds/latest?platform=win64', true));
  assert.equal(findRoute('GET', '/v1/products/railbound/builds/latest?platform=linux', true), undefined);
  assert.ok(findRoute('POST', '/v1/launch-tickets', true));
});

test('route ids are bounded at 64 characters', () => {
  assert.ok(findRoute('GET', `/v1/catalog/${'a'.repeat(64)}`, false));
  assert.equal(findRoute('GET', `/v1/catalog/${'a'.repeat(65)}`, false), undefined);
});
