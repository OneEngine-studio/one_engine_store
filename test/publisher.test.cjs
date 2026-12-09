// zipEntryNames reads a real zip's central directory (a hand-built minimal one) and rejects non-zips.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { zipEntryNames, exeCandidates } = require('../electron/publisher.cjs');

/** Builds a minimal stored (uncompressed) zip containing the given names. */
function makeZip(names) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const name of names) {
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(0, 14); // crc
    local.writeUInt32LE(0, 18); // comp size
    local.writeUInt32LE(0, 22); // uncomp size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, nameBuf);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0, 22);
    entry.writeUInt16LE(nameBuf.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([entry, nameBuf]));

    offset += 30 + nameBuf.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, eocd]);
}

test('zipEntryNames lists every entry of a real zip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oe-zip-'));
  const file = path.join(dir, 'build.zip');
  fs.writeFileSync(file, makeZip(['Game.exe', 'Game_Data/level0', 'README.txt']));
  try {
    assert.deepEqual(zipEntryNames(file), ['Game.exe', 'Game_Data/level0', 'README.txt']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('zipEntryNames rejects a file that is not a zip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oe-zip-'));
  const file = path.join(dir, 'nope.zip');
  fs.writeFileSync(file, Buffer.from('this is not a zip archive at all'));
  try {
    assert.throws(() => zipEntryNames(file), /not a zip/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('exeCandidates strips one wrapping folder and drops crash handlers', () => {
  assert.deepEqual(exeCandidates(['Build/Game.exe', 'Build/UnityCrashHandler64.exe']), ['Game.exe']);
  assert.deepEqual(exeCandidates(['Game.exe', 'Game_Data/x']), ['Game.exe']);
});

test('exeCandidates ignores a lone crash handler', () => {
  assert.deepEqual(exeCandidates(['UnityCrashHandler64.exe']), []);
  assert.deepEqual(exeCandidates([]), []);
});
