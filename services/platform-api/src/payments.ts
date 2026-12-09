import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Config } from './config.js';

/**
 * Coin packs bought with real money through Stripe Checkout, delivered to the game by the game's own backend.
 *
 * Prices live here (never sent by a client). The player pays on Stripe's own page (no card ever reaches the store);
 * only Stripe's signed webhook marks an order paid. The game's backend (Railbound: its Nakama module) then delivers it:
 *   GET  /v1/products/:productId/coin-packs          the packs and whether buying is on (public)
 *   POST /v1/payments/checkout                       launcher: { productId, packId } -> { orderId, url } (signed-in owner)
 *   GET  /v1/payments/orders/:orderId                launcher: the order's state
 *   POST /internal/payments/checkout                 game backend: the same for a store user (service key)
 *   GET  /internal/payments/pending?userId&productId game backend: paid orders not delivered yet (service key)
 *   POST /internal/payments/delivered                game backend: { orderId } once its coins are in the player's profile
 *   POST /v1/payments/webhooks/stripe                Stripe (Stripe-Signature checked)
 * An order is pending -> paid (webhook, amount and currency checked) -> delivered. The game backend credits by order id
 * first and confirms after, so a lost confirmation never pays twice and a lost credit is retried.
 */

export interface CoinPack { id: string; coins: number; amountCents: number; currency: string; name: string; bonus: string }

export const COIN_PACKS: Record<string, CoinPack[]> = {
  railbound: [
    { id: 'coins_1000', coins: 1000, amountCents: 499, currency: 'usd', name: '1,000 Railbound Coins', bonus: '' },
    { id: 'coins_2200', coins: 2200, amountCents: 999, currency: 'usd', name: '2,200 Railbound Coins', bonus: '+10%' },
    { id: 'coins_4800', coins: 4800, amountCents: 1999, currency: 'usd', name: '4,800 Railbound Coins', bonus: '+20%' },
    { id: 'coins_12500', coins: 12500, amountCents: 4999, currency: 'usd', name: '12,500 Railbound Coins', bonus: '+25%' },
  ],
};

const fail = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.code(status).send({ error: { code, message } });

const safeEqual = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

const productId = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/);
const orderId = z.string().regex(/^ord_[a-f0-9]{32}$/);

export function createPaymentTables(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS coin_orders (
      order_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES accounts(user_id),
      product_id TEXT NOT NULL,
      pack_id TEXT NOT NULL,
      coins INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL,
      stripe_session_id TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      paid_at INTEGER,
      delivered_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS coin_orders_user ON coin_orders (user_id, product_id, status);
  `);
}

interface Deps {
  cfg: Config;
  db: DatabaseSync;
  now: () => number;
  requireUser: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  /** Stripe's API, replaced in tests. */
  stripeFetch?: typeof fetch;
}

type OrderRow = {
  order_id: string; user_id: string; product_id: string; pack_id: string; coins: number; amount_cents: number;
  currency: string; stripe_session_id: string | null; status: string; created_at: number; paid_at: number | null; delivered_at: number | null;
};

const publicOrder = (o: OrderRow) => ({
  orderId: o.order_id, productId: o.product_id, packId: o.pack_id, coins: o.coins, amountCents: o.amount_cents,
  currency: o.currency, status: o.status, createdAt: o.created_at, paidAt: o.paid_at, deliveredAt: o.delivered_at,
});

/** Checks a Stripe-Signature header ("t=...,v1=...,v1=...") over the raw body; 5 minutes tolerance. */
export function verifyStripeSignature(raw: string, header: string, secret: string, nowMs: number): boolean {
  if (!header || !secret) return false;
  let t = '';
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=', 2).map((s) => s.trim());
    if (k === 't') t = v ?? '';
    else if (k === 'v1' && v) sigs.push(v);
  }
  if (!/^\d+$/.test(t) || sigs.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

export function registerPaymentRoutes(app: FastifyInstance, { cfg, db, now, requireUser, stripeFetch }: Deps) {
  createPaymentTables(db);
  const stripe = stripeFetch ?? fetch;
  const enabled = () => !!cfg.stripeSecretKey && !!cfg.stripeWebhookSecret && !!cfg.publicBaseUrl;

  async function requireService(req: FastifyRequest, reply: FastifyReply) {
    const header = req.headers.authorization ?? '';
    const key = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!key || !safeEqual(key, cfg.serviceKey)) return fail(reply, 401, 'auth_invalid', 'Service key required.');
  }

  const entitled = (userId: string, id: string) =>
    !!db.prepare('SELECT 1 FROM entitlements WHERE user_id = ? AND product_id = ? AND revoked_at IS NULL').get(userId, id);
  const activeAccount = (userId: string) =>
    !!db.prepare("SELECT 1 FROM accounts WHERE user_id = ? AND status = 'active'").get(userId);
  const getOrder = (id: string) => db.prepare('SELECT * FROM coin_orders WHERE order_id = ?').get(id) as OrderRow | undefined;

  /** Creates the order and its Stripe Checkout Session; the caller already checked the account and the product. */
  async function checkout(reply: FastifyReply, userId: string, pid: string, packId: string) {
    if (!enabled()) return fail(reply, 503, 'payments_off', 'Purchases are not available right now.');
    const pack = (COIN_PACKS[pid] ?? []).find((p) => p.id === packId);
    if (!pack) return fail(reply, 404, 'unknown_pack', 'That coin pack does not exist.');
    if (!activeAccount(userId)) return fail(reply, 403, 'account_blocked', 'This account cannot buy.');
    if (!entitled(userId, pid)) return fail(reply, 403, 'not_owned', 'Add the game to your library first.');

    const id = 'ord_' + randomUUID().replace(/-/g, '');
    const back = `${cfg.publicBaseUrl}/payments/return?order=${id}`;
    const form = new URLSearchParams({
      mode: 'payment',
      success_url: back + '&result=paid',
      cancel_url: back + '&result=cancelled',
      client_reference_id: id,
      'metadata[order_id]': id,
      'payment_intent_data[metadata][order_id]': id,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': pack.currency,
      'line_items[0][price_data][unit_amount]': String(pack.amountCents),
      'line_items[0][price_data][product_data][name]': pack.name,
    });
    let session: { id?: string; url?: string; error?: { message?: string } };
    try {
      const res = await stripe(`${cfg.stripeApiUrl}/v1/checkout/sessions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.stripeSecretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': id },
        body: form.toString(),
      });
      session = (await res.json()) as typeof session;
      if (!res.ok || !session.id || !session.url) throw new Error(session.error?.message ?? `HTTP ${res.status}`);
    } catch (e) {
      app.log.warn({ err: (e as Error).message }, 'stripe checkout failed');
      return fail(reply, 502, 'payments_unavailable', 'The payment page could not be opened. Try again in a moment.');
    }
    if (!session.url.startsWith('https://checkout.stripe.com/')) return fail(reply, 502, 'payments_unavailable', 'Unexpected payment page.');
    db.prepare(
      'INSERT INTO coin_orders (order_id, user_id, product_id, pack_id, coins, amount_cents, currency, stripe_session_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, pid, pack.id, pack.coins, pack.amountCents, pack.currency, session.id, now());
    return { orderId: id, url: session.url, coins: pack.coins };
  }

  const checkoutBody = z.object({ productId, packId: z.string().max(64) });

  // ---------- public / launcher ----------
  app.get('/v1/products/:productId/coin-packs', async (req, reply) => {
    const pid = productId.safeParse((req.params as { productId: string }).productId);
    if (!pid.success) return fail(reply, 404, 'not_found', 'Product not found.');
    return { enabled: enabled(), packs: (COIN_PACKS[pid.data] ?? []).map(({ id, coins, amountCents, currency, name, bonus }) => ({ id, coins, amountCents, currency, name, bonus })) };
  });

  app.post('/v1/payments/checkout', { preHandler: requireUser }, async (req, reply) => {
    const body = checkoutBody.safeParse(req.body);
    if (!body.success) return fail(reply, 400, 'bad_request', 'productId and packId are required.');
    return checkout(reply, req.user!.sub, body.data.productId, body.data.packId);
  });

  app.get('/v1/payments/orders', { preHandler: requireUser }, async (req) => {
    const rows = db.prepare("SELECT * FROM coin_orders WHERE user_id = ? AND status != 'pending' ORDER BY created_at DESC LIMIT 10").all(req.user!.sub) as OrderRow[];
    return { orders: rows.map(publicOrder) };
  });

  app.get('/v1/payments/orders/:orderId', { preHandler: requireUser }, async (req, reply) => {
    const id = orderId.safeParse((req.params as { orderId: string }).orderId);
    const o = id.success ? getOrder(id.data) : undefined;
    if (!o || o.user_id !== req.user!.sub) return fail(reply, 404, 'not_found', 'Order not found.');
    return publicOrder(o);
  });

  // where Stripe sends the browser back: a plain page (the game and the launcher watch the order themselves)
  app.get('/payments/return', async (req, reply) => {
    const paid = (req.query as Record<string, string>).result === 'paid';
    reply.type('text/html; charset=utf-8');
    return `<!doctype html><meta name="viewport" content="width=device-width"><title>OneEngine</title>
<body style="background:#0b0d10;color:#e8eaed;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><h2>${paid ? 'Payment received' : 'Payment cancelled'}</h2>
<p>${paid ? 'Your coins arrive in the game in a moment. You can close this tab.' : 'Nothing was charged. You can close this tab.'}</p></div></body>`;
  });

  // ---------- internal (the game's backend) ----------
  const internalCheckout = z.object({ userId: z.string().min(1).max(64), productId, packId: z.string().max(64) });
  app.post('/internal/payments/checkout', { preHandler: requireService }, async (req, reply) => {
    const body = internalCheckout.safeParse(req.body);
    if (!body.success) return fail(reply, 400, 'bad_request', 'userId, productId and packId are required.');
    return checkout(reply, body.data.userId, body.data.productId, body.data.packId);
  });

  app.get('/internal/payments/pending', { preHandler: requireService }, async (req, reply) => {
    const q = req.query as Record<string, string>;
    const pid = productId.safeParse(q.productId);
    if (!pid.success || !q.userId) return fail(reply, 400, 'bad_request', 'userId and productId are required.');
    const rows = db
      .prepare("SELECT * FROM coin_orders WHERE user_id = ? AND product_id = ? AND status = 'paid' ORDER BY paid_at LIMIT 50")
      .all(q.userId, pid.data) as OrderRow[];
    return { orders: rows.map((o) => ({ orderId: o.order_id, coins: o.coins, packId: o.pack_id, paidAt: o.paid_at })) };
  });

  const delivered = z.object({ orderId, userId: z.string().min(1).max(64) });
  app.post('/internal/payments/delivered', { preHandler: requireService }, async (req, reply) => {
    const body = delivered.safeParse(req.body);
    if (!body.success) return fail(reply, 400, 'bad_request', 'orderId and userId are required.');
    const o = getOrder(body.data.orderId);
    if (!o || o.user_id !== body.data.userId) return fail(reply, 404, 'not_found', 'Order not found.');
    if (o.status === 'delivered') return { ok: true, already: true };
    if (o.status !== 'paid') return fail(reply, 409, 'not_paid', 'The order is not paid.');
    db.prepare("UPDATE coin_orders SET status = 'delivered', delivered_at = ? WHERE order_id = ? AND status = 'paid'").run(now(), o.order_id);
    return { ok: true };
  });

  // ---------- Stripe webhook (raw body for the signature; JSON parsing only in this scope) ----------
  app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 512 * 1024 }, (_req, body, done) => done(null, body));
    scope.post('/v1/payments/webhooks/stripe', async (req, reply) => {
      const raw = typeof req.body === 'string' ? req.body : '';
      const sig = String(req.headers['stripe-signature'] ?? '');
      if (!verifyStripeSignature(raw, sig, cfg.stripeWebhookSecret, now())) return fail(reply, 400, 'bad_signature', 'Invalid signature.');
      let event: { type?: string; data?: { object?: Record<string, unknown> } };
      try { event = JSON.parse(raw); } catch { return fail(reply, 400, 'bad_request', 'Invalid JSON.'); }
      const type = event.type ?? '';
      const s = event.data?.object ?? {};
      if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
        const ref = String(s.client_reference_id ?? (s.metadata as Record<string, string> | undefined)?.order_id ?? '');
        const o = orderId.safeParse(ref).success ? getOrder(ref) : undefined;
        if (!o) { app.log.warn({ ref }, 'stripe webhook: unknown order'); return { received: true }; }
        const matches = s.id === o.stripe_session_id && Number(s.amount_total) === o.amount_cents && String(s.currency).toLowerCase() === o.currency;
        if (!matches) { app.log.warn({ order: o.order_id }, 'stripe webhook: session, amount or currency differ from the order'); return { received: true }; }
        if (s.payment_status === 'paid' && o.status === 'pending') {
          db.prepare("UPDATE coin_orders SET status = 'paid', paid_at = ? WHERE order_id = ? AND status = 'pending'").run(now(), o.order_id);
          app.log.info({ order: o.order_id, coins: o.coins }, 'coin order paid');
        }
      } else if (type === 'checkout.session.expired') {
        const ref = String(s.client_reference_id ?? '');
        if (orderId.safeParse(ref).success) db.prepare("UPDATE coin_orders SET status = 'expired' WHERE order_id = ? AND status = 'pending'").run(ref);
      }
      return { received: true };
    });
  });
}
