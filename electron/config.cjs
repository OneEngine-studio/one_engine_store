// Build-time settings of this installation, read by the main process only.
//
// `npm run dist` writes electron/app-config.json (see scripts/write-app-config.cjs) with the public
// address of the OneEngine Platform API. The page cannot change it: it asks the main process.
// During development (not packaged) ONEENGINE_API_URL or the local default is used instead.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { cleanUrl } = require('./url-policy.cjs');

function readShipped() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'app-config.json'), 'utf8'));
  } catch {
    return {};
  }
}

function load() {
  const packaged = app.isPackaged;
  const shipped = readShipped();
  const env = packaged ? {} : process.env;

  const platformApiUrl = packaged
    ? cleanUrl(shipped.platformApiUrl, { allowLocal: shipped.allowLocal === true })
    : cleanUrl(env.ONEENGINE_API_URL || shipped.platformApiUrl || 'http://127.0.0.1:8080', { allowLocal: true });

  // Optional: where coin purchases (Stripe checkout) are served. Without it the page offers no payments.
  const paymentsApiUrl = packaged
    ? cleanUrl(shipped.paymentsApiUrl, { allowLocal: shipped.allowLocal === true })
    : cleanUrl(env.ONEENGINE_PAYMENTS_URL || shipped.paymentsApiUrl || '', { allowLocal: true });

  // Game download, install and launch ship switched off until that phase is released.
  const gamesEnabled = packaged ? shipped.gamesEnabled === true : env.ONEENGINE_ENABLE_GAMES === 'true' || shipped.gamesEnabled === true;

  // Development only (never in a packaged launcher): extra arguments for every game it starts, for example a local
  // game backend: ONEENGINE_GAME_ARGS="-test-nakama http://127.0.0.1:17350 -test-nakama-key testkey".
  const devGameArgs = packaged ? [] : devArgs(env.ONEENGINE_GAME_ARGS);

  return { packaged, platformApiUrl, paymentsApiUrl, gamesEnabled, devGameArgs, version: app.getVersion() };
}

/** Space-separated arguments (no quoting); at most 16, each a short printable token. */
function devArgs(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(/\s+/)
    .filter((a) => a && a.length <= 200 && /^[\x21-\x7e]+$/.test(a))
    .slice(0, 16);
}

let cached = null;
module.exports = { get: () => (cached ??= load()), devArgs };
