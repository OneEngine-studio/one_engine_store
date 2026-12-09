// Coin packs for the page: lists them, opens Stripe Checkout and watches orders, all on the OneEngine Platform API.
//
// Like platform.cjs, the page never holds a token: this process adds the player's OneEngine sign-in to each call.
// Only the routes below can be called, request bodies are rebuilt from known fields, and only Stripe's own
// checkout address is ever opened in the system browser. Prices come from the Platform API, never from the page.
// Coins are game currency: the game's backend delivers a paid order into the game account.
const { ipcMain, shell } = require('electron');
const appConfig = require('./config.cjs');
const { isTrustedSender } = require('./security.cjs');
const platform = require('./platform.cjs');

const problem = (status, code, message) => ({ status, data: { error: { code, message } } });
const PRODUCT = /^[A-Za-z0-9._-]{1,64}$/;
const PACK = /^[A-Za-z0-9_-]{1,64}$/;
// [method, path pattern, needs a signed-in player]
const ROUTES = [
  ['GET', /^\/v1\/products\/[A-Za-z0-9._-]{1,64}\/coin-packs$/, false],
  ['GET', /^\/v1\/payments\/orders$/, true],
  ['GET', /^\/v1\/payments\/orders\/ord_[a-f0-9]{32}$/, true],
  ['POST', /^\/v1\/payments\/checkout$/, true],
];

const findRoute = (method, route) => ROUTES.find(([m, pattern]) => m === method && pattern.test(route));

/** The only fields each POST may carry; anything else the page sends is dropped. */
function cleanBody(route, body) {
  if (route === '/v1/payments/checkout') {
    return body && typeof body.productId === 'string' && typeof body.packId === 'string' && PRODUCT.test(body.productId) && PACK.test(body.packId)
      ? { productId: body.productId, packId: body.packId }
      : null;
  }
  return undefined;
}

async function rawFetch(baseUrl, route, method, body, token) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    return { status: res.status, data };
  } catch (err) {
    return err && err.name === 'AbortError'
      ? problem(0, 'timeout', 'The store did not answer in time.')
      : problem(0, 'unreachable', "Can't reach the store. Check your connection.");
  } finally {
    clearTimeout(timer);
  }
}

/** Stripe's hosted page only (any path on checkout.stripe.com; Stripe changes its path layout): nothing else is ever opened. */
function stripeCheckoutUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com' && url.pathname.length > 1 && !url.username && !url.password
      ? url.href
      : '';
  } catch {
    return '';
  }
}

async function request({ path: route, method = 'GET', body } = {}) {
  const baseUrl = appConfig.get().platformApiUrl;
  if (!baseUrl) return problem(0, 'not_configured', 'The store is not set up in this build of OneEngine Store.');
  if (typeof route !== 'string' || typeof method !== 'string') return problem(0, 'bad_request', 'Invalid request.');
  const verb = method.toUpperCase();
  const match = findRoute(verb, route);
  if (!match) return problem(0, 'not_allowed', 'That request is not available from the app.');
  const clean = verb === 'POST' ? cleanBody(route, body) : undefined;
  if (verb === 'POST' && !clean) return problem(0, 'bad_request', 'Invalid request.');

  let token;
  if (match[2]) {
    token = await platform.accessToken();
    if (!token) return problem(401, 'auth_required', 'Sign in to buy coins.');
  }
  const res = await rawFetch(baseUrl, route, verb, clean, token);

  if (route === '/v1/payments/checkout' && res.status === 200) {
    const url = stripeCheckoutUrl(res.data && res.data.url);
    if (!url) return problem(502, 'bad_checkout', 'The payment page could not be opened. Nothing was charged.');
    shell.openExternal(url);
    const { url: _hidden, ...rest } = res.data;
    return { status: 200, data: { ...rest, opened: true } };
  }
  return res;
}

function registerPaymentsIpc() {
  ipcMain.handle('payments-request', (event, payload) =>
    isTrustedSender(event) ? request(payload || {}) : problem(0, 'forbidden', 'Request refused.')
  );
}

module.exports = { registerPaymentsIpc, findRoute, cleanBody, stripeCheckoutUrl };
