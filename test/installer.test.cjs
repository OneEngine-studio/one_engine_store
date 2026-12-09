// The pure path guards of the installer: library root, game folder and executable containment.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return { ipcMain: { handle() {}, on() {} } };
  }
  return originalLoad.call(this, request, ...rest);
};

const { libraryRoot, gameDir, executableIn, countFiles, MAX_UNPACKED_BYTES, MAX_DOWNLOAD_BYTES } = require('../electron/installer.cjs');

test('libraryRoot needs a full path to a folder, not a drive root', () => {
  assert.equal(libraryRoot(''), path.join(require('node:os').homedir(), 'OneEngine', 'Games'));
  assert.equal(libraryRoot('  '), path.join(require('node:os').homedir(), 'OneEngine', 'Games'));
  assert.throws(() => libraryRoot('relative/dir'), /full path/);
  assert.throws(() => libraryRoot(path.parse(root).root), /whole drive/);
});

test('gameDir only accepts a safe game id', () => {
  assert.equal(gameDir('/lib', 'railbound'), path.join('/lib', 'railbound'));
  assert.throws(() => gameDir('/lib', '../evil'), /Unknown game/);
  assert.throws(() => gameDir('/lib', ''), /Unknown game/);
});

test('executableIn keeps the server-named exe inside the game folder', () => {
  const dir = path.join(root, 'current');
  assert.equal(executableIn(dir, 'Game.exe'), path.join(dir, 'Game.exe'));
  assert.equal(executableIn(dir, 'sub/Tools/thing.exe'), path.join(dir, 'sub', 'Tools', 'thing.exe'));
  assert.throws(() => executableIn(dir, '..\\..\\evil.exe'), /valid executable/);
  assert.throws(() => executableIn(dir, 'C:\\evil.exe'), /valid executable/);
  assert.throws(() => executableIn(dir, ''), /valid executable/);
});

test('countFiles counts files recursively', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oe-count-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'b.txt'), 'b');
  assert.equal(countFiles(dir), 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('build size caps are finite and equal', () => {
  assert.equal(MAX_UNPACKED_BYTES, 32 * 1024 ** 3);
  assert.equal(MAX_DOWNLOAD_BYTES, 32 * 1024 ** 3);
});

test('libraryRoot accepts a normal absolute folder', () => {
  const dir = path.join(require('node:os').tmpdir(), 'oe-lib');
  assert.equal(libraryRoot(dir), path.resolve(dir));
});
