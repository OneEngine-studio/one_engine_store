// Build-time config: packaged builds read the shipped app-config.json and validate its shape.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');
const configPath = path.join(root, 'electron', 'app-config.json');

function loadWith(shipped, packaged = true) {
  const original = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'electron') {
      return { app: { isPackaged: packaged, getPath: () => root, getVersion: () => '1.2.0' } };
    }
    return original.call(this, request, ...rest);
  };
  delete require.cache[require.resolve('../electron/config.cjs')];
  const had = fs.existsSync(configPath);
  const prev = had ? fs.readFileSync(configPath) : null;
  if (shipped === null) fs.rmSync(configPath, { force: true });
  else fs.writeFileSync(configPath, typeof shipped === 'string' ? shipped : JSON.stringify(shipped));
  try {
    return require('../electron/config.cjs').get();
  } finally {
    Module._load = original;
    if (prev) fs.writeFileSync(configPath, prev);
    else if (had) fs.writeFileSync(configPath, '');
    else fs.rmSync(configPath, { force: true });
    delete require.cache[require.resolve('../electron/config.cjs')];
  }
}

test('a malformed shipped config is ignored, not fatal', () => {
  const cfg = loadWith('not json at all');
  assert.equal(cfg.platformApiUrl, '');
  const arr = loadWith([1, 2, 3]);
  assert.equal(arr.platformApiUrl, '');
});

test('a packaged build uses only the shipped https address', () => {
  const cfg = loadWith({ platformApiUrl: 'https://api.example.com', gamesEnabled: true });
  assert.equal(cfg.platformApiUrl, 'https://api.example.com');
  assert.equal(cfg.gamesEnabled, true);
});

test('an unpackaged build may use the env address, still local-only by default', () => {
  const prev = process.env.ONEENGINE_API_URL;
  process.env.ONEENGINE_API_URL = 'https://dev.example.com';
  try {
    const cfg = loadWith(null, false);
    assert.equal(cfg.platformApiUrl, 'https://dev.example.com');
  } finally {
    if (prev === undefined) delete process.env.ONEENGINE_API_URL;
    else process.env.ONEENGINE_API_URL = prev;
  }
});
