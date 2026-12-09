// Launcher checks that need no window: address policy, the request allowlist, the build-time config writer
// and the installer settings in package.json. Run with "npm test".
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

// electron/platform.cjs and security.cjs require 'electron'; give them a stand-in.
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') {
    return { app: { isPackaged: true, getPath: () => root, getVersion: () => pkg.version }, ipcMain: { handle() {}, on() {} }, safeStorage: {} };
  }
  return originalLoad.call(this, request, ...rest);
};
const { cleanUrl } = require('../electron/url-policy.cjs');
const { findRoute } = require('../electron/platform.cjs');
const { isAppUrl } = require('../electron/security.cjs');

test('service address: https only, no localhost, no credentials', () => {
  assert.equal(cleanUrl('https://api.example.com'), 'https://api.example.com');
  assert.equal(cleanUrl('https://api.example.com/base/'), 'https://api.example.com/base');
  for (const bad of ['', 'api.example.com', 'http://api.example.com', 'ftp://api.example.com', 'https://user:pw@api.example.com', 'http://localhost:8080', 'https://127.0.0.1', 'https://[::1]']) {
    assert.equal(cleanUrl(bad), '', `${bad} must be refused`);
  }
  assert.equal(cleanUrl('http://127.0.0.1:8080', { allowLocal: true }), 'http://127.0.0.1:8080');
});

test('the page can only reach the listed routes', () => {
  const ok = (m, p, games = false) => !!findRoute(m, p, games);
  assert.ok(ok('GET', '/healthz'));
  assert.ok(ok('GET', '/v1/catalog'));
  assert.ok(ok('POST', '/v1/auth/login'));
  assert.ok(ok('PATCH', '/v1/me'));
  assert.ok(!ok('POST', '/v1/auth/refresh'), 'token refresh is main-process only');
  assert.ok(!ok('POST', '/v1/auth/logout'));
  assert.ok(!ok('POST', '/v1/dev/login'));
  assert.ok(!ok('POST', '/internal/tickets/redeem'));
  assert.ok(!ok('DELETE', '/v1/me'));
  assert.ok(!ok('GET', 'http://evil.example/v1/catalog'));
  assert.ok(!ok('GET', '/v1/catalog/../../etc/passwd'));
  assert.ok(!ok('POST', '/v1/library/railbound/claim'), 'game routes are closed while games are off');
  assert.ok(ok('POST', '/v1/library/railbound/claim', true));
  assert.ok(ok('GET', '/v1/products/railbound/builds/latest?platform=win64', true));
  assert.ok(!ok('GET', '/v1/depot/railbound/win64/x.zip', true));
  assert.ok(ok('GET', '/v1/me/achievements?productId=railbound', true));
  assert.ok(ok('GET', '/v1/me/playtime', true));
  assert.ok(!ok('GET', '/v1/me/playtime'), 'play time is a game route');
  assert.ok(!ok('GET', '/v1/me/achievements?productId=railbound&x=1', true));
  assert.ok(!ok('POST', '/internal/achievements/unlock', true), 'unlocks come only from game servers');
  assert.ok(!ok('POST', '/internal/playtime', true));
});

test('only the packaged index.html counts as the app', () => {
  const index = require('node:url').pathToFileURL(path.join(root, 'dist', 'index.html')).href;
  assert.ok(isAppUrl(index));
  assert.ok(!isAppUrl('https://evil.example/'));
  assert.ok(!isAppUrl('file:///C:/Users/someone/Downloads/evil.html'));
  assert.ok(!isAppUrl(undefined));
});

function runWriter(env) {
  const config = path.join(root, 'electron', 'app-config.json');
  const previous = fs.existsSync(config) ? fs.readFileSync(config) : null;
  fs.rmSync(config, { force: true });
  try {
    const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'write-app-config.cjs')], {
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
    });
    const written = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')) : null;
    return { status: result.status, stderr: result.stderr, written };
  } finally {
    if (previous) fs.writeFileSync(config, previous);
    else fs.rmSync(config, { force: true });
  }
}

test('a release build refuses a missing, plain-http or localhost service address', () => {
  assert.notEqual(runWriter({}).status, 0);
  assert.notEqual(runWriter({ PLATFORM_API_URL: 'http://api.example.com' }).status, 0);
  assert.notEqual(runWriter({ PLATFORM_API_URL: 'https://localhost:8080' }).status, 0);
  assert.notEqual(runWriter({ PLATFORM_API_URL: 'http://127.0.0.1:8080' }).status, 0);
});

test('a release build records the https address and leaves games off by default', () => {
  const out = runWriter({ PLATFORM_API_URL: 'https://api.example.com' });
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.written, { platformApiUrl: 'https://api.example.com', gamesEnabled: false, allowLocal: false });
  assert.equal(runWriter({ PLATFORM_API_URL: 'https://api.example.com', ENABLE_GAMES: 'true' }).written.gamesEnabled, true);
});

test('a local test build must be asked for explicitly', () => {
  const out = runWriter({ ALLOW_LOCAL_BUILD: '1' });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.written.allowLocal, true);
});

test('installer settings', () => {
  const b = pkg.build;
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(b.win.artifactName, 'OneEngine-Store-Setup-${version}.${ext}');
  assert.equal(b.nsis.oneClick, false);
  assert.equal(b.nsis.createStartMenuShortcut, true);
  assert.equal(b.nsis.createDesktopShortcut, true);
  assert.equal(b.nsis.deleteAppDataOnUninstall, false, 'uninstalling must not delete the player data');
  assert.ok(b.files.includes('electron/**/*'));
  assert.ok(!pkg.dependencies['extract-zip'], 'extract-zip silently truncates archives');
});

test('the shipped page has a content security policy and no local server address', { skip: !fs.existsSync(path.join(root, 'dist', 'index.html')) }, () => {
  const html = fs.readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /unsafe-eval/);
  const assets = path.join(root, 'dist', 'assets');
  for (const file of fs.readdirSync(assets).filter((n) => n.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(assets, file), 'utf8');
    assert.doesNotMatch(code, /127\.0\.0\.1|localhost/, `${file} must not point at a local server`);
  }
});

test('the window is created with the hardened settings', () => {
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  for (const setting of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'webSecurity: true']) {
    assert.ok(main.includes(setting), `${setting} missing in main.cjs`);
  }
  assert.ok(main.includes('setWindowOpenHandler') && main.includes('will-navigate'));
});

// ---- payments client ----
const payments = require('../electron/payments.cjs');

test('payments: only the listed routes are reachable', () => {
  assert.ok(payments.findRoute('GET', '/v1/products/railbound/coin-packs'));
  assert.ok(payments.findRoute('POST', '/v1/payments/checkout'));
  assert.ok(payments.findRoute('GET', '/v1/payments/orders'));
  assert.ok(payments.findRoute('GET', '/v1/payments/orders/ord_0123456789abcdef0123456789abcdef'));
  assert.equal(payments.findRoute('GET', '/v1/payments/orders/ord_1'), undefined);
  assert.equal(payments.findRoute('POST', '/v1/payments/webhooks/stripe'), undefined);
  assert.equal(payments.findRoute('POST', '/internal/payments/checkout'), undefined);
  assert.equal(payments.findRoute('GET', '/internal/payments/pending'), undefined);
  assert.equal(payments.findRoute('GET', '/v1/payments/orders/../admin'), undefined);
});

test('payments: request bodies are rebuilt from known fields only', () => {
  assert.deepEqual(payments.cleanBody('/v1/payments/checkout', { productId: 'railbound', packId: 'coins_1000', amountCents: 1 }), {
    productId: 'railbound',
    packId: 'coins_1000',
  });
  assert.equal(payments.cleanBody('/v1/payments/checkout', { productId: 'railbound', packId: '../x' }), null);
  assert.equal(payments.cleanBody('/v1/payments/checkout', {}), null);
});

test('payments: only Stripe\'s hosted checkout page is ever opened', () => {
  assert.ok(payments.stripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_abc'));
  for (const bad of ['http://checkout.stripe.com/x', 'https://checkout.stripe.com.evil.example/x', 'https://evil.example/checkout.stripe.com', 'https://u:p@checkout.stripe.com/x', 'file:///c:/x', '', 'nope']) {
    assert.equal(payments.stripeCheckoutUrl(bad), '', bad);
  }
});

test('a release build records no separate payments address (coins go through the Platform API)', () => {
  const ok = runWriter({ PLATFORM_API_URL: 'https://api.example.com', PAYMENTS_API_URL: 'https://pay.example.com/' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.written.paymentsApiUrl, undefined);
});

test('the page loads no fonts from the internet (they are bundled)', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
});

// ---- publisher ----
test('publisher: suggests the game exe at the top or inside one folder, never the crash handler', () => {
  const { exeCandidates } = require('../electron/publisher.cjs');
  assert.deepEqual(
    exeCandidates(['Railbound-Client/Railbound.exe', 'Railbound-Client/UnityCrashHandler64.exe', 'Railbound-Client/Railbound_Data/x.exe']),
    ['Railbound.exe']
  );
  assert.deepEqual(exeCandidates(['Game.exe', 'Game_Data/level0']), ['Game.exe']);
  assert.deepEqual(exeCandidates(['A/Game.exe', 'B/Other.exe']), []);
});

// ---- launcher updates ----
test('updates: version comparison is numeric, not alphabetical', () => {
  const { compareVersions } = require('../electron/updates.cjs');
  assert.equal(compareVersions('1.10.0', '1.9.3'), 1);
  assert.equal(compareVersions('v1.2.0', '1.2.0'), 0);
  assert.equal(compareVersions('1.1.0', '1.2.0'), -1);
});

test('updates: only offers installers from the official releases repo', () => {
  const { summarize } = require('../electron/updates.cjs');
  const release = (url) => ({
    tag_name: 'v9.0.0',
    html_url: 'https://github.com/oneenginedev/oneengine/releases/tag/v9.0.0',
    assets: [{ name: 'OneEngine-Store-Setup-9.0.0.exe', size: 1, browser_download_url: url }],
  });
  const ok = summarize(release('https://github.com/oneenginedev/oneengine/releases/download/v9.0.0/OneEngine-Store-Setup-9.0.0.exe'), '1.2.0');
  assert.equal(ok.available, true);
  assert.match(ok.downloadUrl, /^https:\/\/github\.com\/oneenginedev\/oneengine\/releases\//);
  const evil = summarize(release('https://evil.example/OneEngine-Store-Setup.exe'), '1.2.0');
  assert.equal(evil.downloadUrl, '');
  assert.equal(summarize({ ...release(''), tag_name: 'v1.0.0' }, '1.2.0').available, false);
  assert.equal(summarize({ ...release(''), prerelease: true }, '1.2.0').available, false);
});

// ---- achievement notifications and development game arguments ----
test('achievement notification: plain one-line text, length-capped, nothing without a name', () => {
  const { achievementNotice } = require('../electron/notify.cjs');
  const n = achievementNotice({ gameTitle: 'Railbound', name: 'End of the Line', description: 'Win a match.' });
  assert.equal(n.title, 'Achievement unlocked');
  assert.equal(n.body, 'End of the Line · Win a match.\nRailbound');
  assert.equal(achievementNotice({ name: '' }), null);
  assert.equal(achievementNotice(null), null);
  assert.equal(achievementNotice({ name: 42 }), null);
  const odd = achievementNotice({ name: 'A\u0000\nB', description: 'x'.repeat(500) });
  assert.ok(odd.body.startsWith('A B · '));
  assert.ok(odd.body.length < 220);
});

test('development game arguments: tokens only, and never in a packaged launcher', () => {
  const { devArgs, get } = require('../electron/config.cjs');
  assert.deepEqual(devArgs('-test-nakama http://127.0.0.1:17350  -test-nakama-key testkey'), ['-test-nakama', 'http://127.0.0.1:17350', '-test-nakama-key', 'testkey']);
  assert.deepEqual(devArgs(undefined), []);
  assert.equal(devArgs(Array(40).fill('-x').join(' ')).length, 16);
  assert.deepEqual(devArgs('ok caf\u00e9'), ['ok']);
  // the electron stand-in above is a packaged app: the environment is not read at all
  process.env.ONEENGINE_GAME_ARGS = '-test-nakama http://127.0.0.1:17350';
  assert.deepEqual(get().devGameArgs, []);
});

test('the installer caps build sizes and verifies size plus file count', () => {
  const installer = fs.readFileSync(path.join(root, 'electron', 'installer.cjs'), 'utf8');
  assert.ok(installer.includes('MAX_UNPACKED_BYTES = 32 * 1024 ** 3'));
  assert.ok(installer.includes('MAX_DOWNLOAD_BYTES = 32 * 1024 ** 3'));
  assert.ok(installer.includes('fileCount'), 'install.json should record the file count');
  assert.ok(installer.includes('countFiles(currentDir) !== record.fileCount'), 'verify should check the file count');
});

test('release notes shown to the player are capped in length', () => {
  const updates = fs.readFileSync(path.join(root, 'electron', 'updates.cjs'), 'utf8');
  assert.ok(updates.includes("release.body.slice(0, 2000)"));
});

test('the preload exposes only the fixed channel set', () => {
  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  for (const ch of ['platform-request', 'payments-request', 'install-game', 'launch-game', 'update-check', 'open-external']) {
    assert.ok(preload.includes(ch), ch);
  }
  const sends = [...preload.matchAll(/ipcRenderer\.send\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(sends.sort(), ['window-close', 'window-maximize', 'window-minimize']);
});
