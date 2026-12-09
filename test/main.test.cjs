// Text-level checks of the main process hardening (the window and navigation guards).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');

test('the main window denies navigation away from the app and new windows', () => {
  assert.ok(main.includes("contents.on('will-navigate'"));
  assert.ok(main.includes('setWindowOpenHandler'));
  assert.ok(main.includes("contents.on('will-attach-webview'"));
  assert.ok(main.includes("action: 'deny'"));
});

test('only https links without credentials are opened externally', () => {
  assert.ok(main.includes("parsed.protocol === 'https:'"));
  assert.ok(main.includes('!parsed.username && !parsed.password'));
});

test('permissions are denied for the whole session', () => {
  assert.ok(main.includes('setPermissionRequestHandler'));
  assert.ok(main.includes('setPermissionCheckHandler'));
  assert.ok(main.includes('callback(false)'));
});

test('a second instance just focuses the first window', () => {
  assert.ok(main.includes('requestSingleInstanceLock'));
  assert.ok(main.includes("app.on('second-instance'"));
});

test('devtools are disabled in packaged builds', () => {
  assert.ok(main.includes('devTools: !app.isPackaged'));
  assert.ok(main.includes('webviewTag: false'));
});
