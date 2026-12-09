import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { verifyStripeSignature } from '../src/payments.js';
import { buildServer } from '../src/server.js';
import { TicketStore } from '../src/tickets.js';

const WHSEC = 'whsec_test_secret';
const env = {
  ALLOW_DEV_LOGIN: 'true', PLATFORM_SERVICE_KEY: 'test-service-key', LOG_LEVEL: 'silent',
  STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: WHSEC, PUBLIC_BASE_URL: 'https://store.example.com',
};
const service = { authorization: 'Bearer test-service-key' };
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

function setup(over: Record<string, string> = {}) {
  let clock = 1_800_000_000_000;
  const now = () => clock;
  const cfg = loadConfig({ ...env, ...over });
  const db = openDb(':memory:');
  const sessions: { body: URLSearchParams; key: string }[] = [];
  const stripeFetch = (async (_url: string, init: RequestInit) => {
    const body = new URLSearchParams(String(init.body));
    sessions.push({ body, key: String((init.headers as Record<string, string>)['Idempotency-Key']) });
    const id = 'cs_test_' + sessions.length;
    return new Response(JSON.stringify({ id, url: 'https://checkout.stripe.com/c/pay/' + id }), { status: 200 });
  }) as typeof fetch;
  const app = buildServer({ cfg, db, tickets: new TicketStore(now), now, stripeFetch });
  return { app, sessions, now };
}

async function player(app: ReturnType<typeof setup>['app'], email: string, own = true) {
  const res = await app.inject({ method: 'POST', url: '/v1/dev/login', payload: { email, displayName: 'Player' } });
  const { accessToken, userId } = res.json();
  if (own) await app.inject({ method: 'POST', url: '/v1/library/railbound/claim', headers: auth(accessToken) });
  return { token: accessToken as string, userId: userId as string };
}

function signed(event: unknown, nowMs: number, secret = WHSEC) {
  const raw = JSON.stringify(event);
  const t = Math.floor(nowMs / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return { raw, header: `t=${t},v1=${v1}` };
}

const completed = (orderId: string, sessionId: string, amount: number, currency = 'usd', paid = 'paid') => ({
  type: 'checkout.session.completed',
  data: { object: { id: sessionId, client_reference_id: orderId, amount_total: amount, currency, payment_status: paid } },
});

async function webhook(app: ReturnType<typeof setup>['app'], event: unknown, nowMs: number, secret = WHSEC) {
  const { raw, header } = signed(event, nowMs, secret);
  return app.inject({ method: 'POST', url: '/v1/payments/webhooks/stripe', headers: { 'content-type': 'application/json', 'stripe-signature': header }, payload: raw });
}

describe('coin packs', () => {
  it('are listed with server prices and whether buying is on', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'GET', url: '/v1/products/railbound/coin-packs' });
    expect(res.json().enabled).toBe(true);
    expect(res.json().packs[0]).toMatchObject({ id: 'coins_1000', coins: 1000, amountCents: 499, currency: 'usd' });
    const off = setup({ STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' });
    expect((await off.app.inject({ method: 'GET', url: '/v1/products/railbound/coin-packs' })).json().enabled).toBe(false);
  });
});

describe('checkout', () => {
  it('opens a Stripe session at the server price for an owner', async () => {
    const { app, sessions } = setup();
    const p = await player(app, 'buyer@example.com');
    const res = await app.inject({ method: 'POST', url: '/v1/payments/checkout', headers: auth(p.token), payload: { productId: 'railbound', packId: 'coins_2200', amountCents: 1 } });
    expect(res.statusCode).toBe(200);
    expect(res.json().url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(sessions[0].body.get('line_items[0][price_data][unit_amount]')).toBe('999');
    expect(sessions[0].body.get('client_reference_id')).toBe(res.json().orderId);
    expect(sessions[0].key).toBe(res.json().orderId);
  });

  it('is refused for an unknown pack, a non-owner, no sign-in, or when Stripe is off', async () => {
    const { app } = setup();
    const owner = await player(app, 'a@example.com');
    const stranger = await player(app, 'b@example.com', false);
    expect((await app.inject({ method: 'POST', url: '/v1/payments/checkout', headers: auth(owner.token), payload: { productId: 'railbound', packId: 'coins_free' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/v1/payments/checkout', headers: auth(stranger.token), payload: { productId: 'railbound', packId: 'coins_1000' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/v1/payments/checkout', payload: { productId: 'railbound', packId: 'coins_1000' } })).statusCode).toBe(401);
    const off = setup({ STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' });
    const p = await player(off.app, 'c@example.com');
    expect((await off.app.inject({ method: 'POST', url: '/v1/payments/checkout', headers: auth(p.token), payload: { productId: 'railbound', packId: 'coins_1000' } })).statusCode).toBe(503);
  });

  it('works for the game backend with the service key only', async () => {
    const { app } = setup();
    const p = await player(app, 'game@example.com');
    const body = { userId: p.userId, productId: 'railbound', packId: 'coins_1000' };
    expect((await app.inject({ method: 'POST', url: '/internal/payments/checkout', payload: body })).statusCode).toBe(401);
    const res = await app.inject({ method: 'POST', url: '/internal/payments/checkout', headers: service, payload: body });
    expect(res.statusCode).toBe(200);
    expect(res.json().coins).toBe(1000);
  });
});

describe('webhook and delivery', () => {
  async function bought(s: ReturnType<typeof setup>) {
    const p = await player(s.app, 'pay@example.com');
    const order = (await s.app.inject({ method: 'POST', url: '/internal/payments/checkout', headers: service, payload: { userId: p.userId, productId: 'railbound', packId: 'coins_4800' } })).json();
    return { p, orderId: order.orderId as string, sessionId: 'cs_test_' + s.sessions.length };
  }
  const pending = (s: ReturnType<typeof setup>, userId: string) =>
    s.app.inject({ method: 'GET', url: `/internal/payments/pending?userId=${userId}&productId=railbound`, headers: service }).then((r) => r.json().orders);

  it('marks the order paid only with a valid signature and the right amount', async () => {
    const s = setup();
    const { p, orderId, sessionId } = await bought(s);
    expect((await webhook(s.app, completed(orderId, sessionId, 1999), s.now(), 'whsec_wrong')).statusCode).toBe(400);
    expect((await webhook(s.app, completed(orderId, sessionId, 1999), s.now() - 10 * 60_000)).statusCode).toBe(400);   // too old
    await webhook(s.app, completed(orderId, sessionId, 1), s.now());           // wrong amount
    await webhook(s.app, completed(orderId, sessionId, 1999, 'eur'), s.now()); // wrong currency
    await webhook(s.app, completed(orderId, 'cs_other', 1999), s.now());       // another session
    await webhook(s.app, completed(orderId, sessionId, 1999, 'usd', 'unpaid'), s.now());
    expect(await pending(s, p.userId)).toEqual([]);
    expect((await webhook(s.app, completed(orderId, sessionId, 1999), s.now())).statusCode).toBe(200);
    expect(await pending(s, p.userId)).toMatchObject([{ orderId, coins: 4800 }]);
    const mine = await s.app.inject({ method: 'GET', url: `/v1/payments/orders/${orderId}`, headers: auth(p.token) });
    expect(mine.json().status).toBe('paid');
    const list = await s.app.inject({ method: 'GET', url: '/v1/payments/orders', headers: auth(p.token) });
    expect(list.json().orders.map((o: { orderId: string }) => o.orderId)).toEqual([orderId]);
  });

  it('delivers once; a repeated webhook or confirmation changes nothing', async () => {
    const s = setup();
    const { p, orderId, sessionId } = await bought(s);
    await webhook(s.app, completed(orderId, sessionId, 1999), s.now());
    await webhook(s.app, completed(orderId, sessionId, 1999), s.now());
    expect((await pending(s, p.userId)).length).toBe(1);
    const first = await s.app.inject({ method: 'POST', url: '/internal/payments/delivered', headers: service, payload: { orderId, userId: p.userId } });
    expect(first.json()).toEqual({ ok: true });
    const again = await s.app.inject({ method: 'POST', url: '/internal/payments/delivered', headers: service, payload: { orderId, userId: p.userId } });
    expect(again.json()).toEqual({ ok: true, already: true });
    await webhook(s.app, completed(orderId, sessionId, 1999), s.now());
    expect(await pending(s, p.userId)).toEqual([]);
  });

  it('does not deliver an unpaid order or someone else\'s', async () => {
    const s = setup();
    const { p, orderId } = await bought(s);
    expect((await s.app.inject({ method: 'POST', url: '/internal/payments/delivered', headers: service, payload: { orderId, userId: p.userId } })).statusCode).toBe(409);
    const other = await player(s.app, 'other@example.com');
    expect((await s.app.inject({ method: 'POST', url: '/internal/payments/delivered', headers: service, payload: { orderId, userId: other.userId } })).statusCode).toBe(404);
    expect((await s.app.inject({ method: 'GET', url: `/v1/payments/orders/${orderId}`, headers: auth(other.token) })).statusCode).toBe(404);
  });
});

describe('verifyStripeSignature', () => {
  it('accepts any matching v1 and rejects junk', () => {
    const now = 1_800_000_000_000;
    const { raw, header } = signed({ a: 1 }, now);
    expect(verifyStripeSignature(raw, header, WHSEC, now)).toBe(true);
    expect(verifyStripeSignature(raw, header + ',v1=00', WHSEC, now)).toBe(true);
    expect(verifyStripeSignature(raw + ' ', header, WHSEC, now)).toBe(false);
    expect(verifyStripeSignature(raw, 't=abc,v1=xyz', WHSEC, now)).toBe(false);
    expect(verifyStripeSignature(raw, '', WHSEC, now)).toBe(false);
  });
});
