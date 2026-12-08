// Launcher update checks: version ordering, release summarising, and the offline cache fallback.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return { app: { isPackaged: true, getPath: () => root, getVersion: () => '1.2.0' }, ipcMain: { handle() {} }, shell: {} };
  }
  return originalLoad.call(this, request, ...rest);
};

const { compareVersions, summarize, check } = require('../electron/updates.cjs');

test('compareVersions is numeric per segment and ignores a leading v', () => {
  assert.equal(compareVersions('1.10.0', '1.9.3'), 1);
  assert.equal(compareVersions('v1.2.0', '1.2.0'), 0);
  assert.equal(compareVersions('1.1.0', '1.2.0'), -1);
  assert.equal(compareVersions('1.0.3v', '1.0.3'), 0);
  assert.equal(compareVersions('2.0', '1.9.9'), 1);
});

test('summarize ignores drafts, prereleases and tags without a number', () => {
  assert.equal(summarize(null, '1.2.0').available, false);
  assert.equal(summarize({ tag_name: 'v2.0.0', draft: true }, '1.2.0').available, false);
  assert.equal(summarize({ tag_name: 'v2.0.0', prerelease: true }, '1.2.0').available, false);
  assert.equal(summarize({ tag_name: 'nightly', html_url: 'https://github.com/oneenginedev/oneengine/releases/tag/nightly' }, '1.2.0').available, false);
});

test('summarize only offers assets from the official releases repo', () => {
  const base = { tag_name: 'v9.0.0', html_url: 'https://github.com/oneenginedev/oneengine/releases/tag/v9.0.0' };
  const good = summarize({ ...base, assets: [{ name: 'Setup.exe', browser_download_url: 'https://github.com/oneenginedev/oneengine/releases/download/v9.0.0/Setup.exe', size: 10 }] }, '1.2.0');
  assert.equal(good.available, true);
  assert.equal(good.downloadUrl, 'https://github.com/oneenginedev/oneengine/releases/download/v9.0.0/Setup.exe');
  const evil = summarize({ ...base, assets: [{ name: 'Setup.exe', browser_download_url: 'https://evil.example/Setup.exe', size: 10 }] }, '1.2.0');
  // The off-repo installer link is dropped; only the official release page remains.
  assert.equal(evil.downloadUrl, '');
  assert.equal(evil.pageUrl, 'https://github.com/oneenginedev/oneengine/releases/tag/v9.0.0');
});

test('check falls back to the cached answer when GitHub is unreachable', async () => {
  const release = { tag_name: 'v9.0.0', html_url: 'https://github.com/oneenginedev/oneengine/releases/tag/v9.0.0', assets: [] };
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => release });
  try {
    const first = await check(true);
    assert.equal(first.available, true);
    global.fetch = async () => { throw new Error('offline'); };
    const second = await check(true);
    assert.equal(second.available, true, 'stale cache should be served offline');
    assert.equal(second.latest, '9.0.0');
  } finally {
    global.fetch = realFetch;
  }
});

test('check falls back to cache on a non-ok GitHub answer too', async () => {
  const release = { tag_name: 'v9.0.0', html_url: 'https://github.com/oneenginedev/oneengine/releases/tag/v9.0.0', assets: [] };
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => release });
  try {
    await check(true);
    global.fetch = async () => ({ ok: false, status: 403, json: async () => ({}) });
    const res = await check(true);
    assert.equal(res.latest, '9.0.0');
  } finally {
    global.fetch = realFetch;
  }
});

test('compareVersions handles suffixes and short versions', () => {
  assert.equal(compareVersions('1.0.0-beta', '1.0.0'), 0);
  assert.equal(compareVersions('1', '1.0.1'), -1);
  assert.equal(compareVersions('v2.0.0', '2.0.0'), 0);
});
