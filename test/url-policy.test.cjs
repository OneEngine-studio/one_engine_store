// The address policy shared by the build script and the main process. Run with "npm test".
const test = require('node:test');
const assert = require('node:assert/strict');

const { cleanUrl, isLocalHost } = require('../electron/url-policy.cjs');

test('isLocalHost covers the usual local names', () => {
  for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '::1', '[::1]', '0.0.0.0']) {
    assert.ok(isLocalHost(host), host);
  }
  for (const host of ['example.com', '127.0.0.1.evil.example', 'localhost.evil.example', '8.8.8.8']) {
    assert.ok(!isLocalHost(host), host);
  }
});

test('cleanUrl keeps a public https origin and strips trailing slashes from the path', () => {
  assert.equal(cleanUrl('https://api.example.com/'), 'https://api.example.com');
  assert.equal(cleanUrl('https://api.example.com/v1///'), 'https://api.example.com/v1');
  assert.equal(cleanUrl('  https://api.example.com  '), 'https://api.example.com');
});

test('cleanUrl refuses anything that is not public https', () => {
  for (const bad of ['', '   ', 'http://api.example.com', 'ftp://api.example.com', 'https://user:pass@api.example.com', 'not a url', 'https://localhost:8080', 'https://127.0.0.1:8080', 'https://0.0.0.0']) {
    assert.equal(cleanUrl(bad), '', bad);
  }
});

test('cleanUrl allows a local address only when explicitly permitted (local test builds)', () => {
  assert.equal(cleanUrl('http://127.0.0.1:8080', { allowLocal: true }), 'http://127.0.0.1:8080');
  assert.equal(cleanUrl('http://127.0.0.1:8080'), '');
  // A local host over https is fine too once local builds are allowed.
  assert.equal(cleanUrl('https://localhost:8080', { allowLocal: true }), 'https://localhost:8080');
  assert.equal(cleanUrl('ftp://127.0.0.1:8080', { allowLocal: true }), '');
});

test('a trailing dot does not disguise a local host', () => {
  assert.equal(cleanUrl('https://localhost.:8080'), '');
  assert.equal(cleanUrl('https://127.0.0.1.:8080'), '');
  assert.ok(isLocalHost('localhost.'));
  assert.ok(isLocalHost('127.0.0.1.'));
});

test('octal and hex spellings of 127.0.0.1 are local too', () => {
  // Note: new URL() normalizes 0127.0.0.1 to 87.0.0.1 (a public IP) before we ever see it.
  for (const host of ['0177.0.0.1', '0x7f000001']) {
    assert.ok(isLocalHost(host), host);
    assert.equal(cleanUrl(`https://${host}:8080`), '', host);
  }
});

test('cleanUrl keeps a meaningful path prefix', () => {
  assert.equal(cleanUrl('https://api.example.com/platform'), 'https://api.example.com/platform');
});
