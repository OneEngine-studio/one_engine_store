// Client for Railbound coin packs (OneEngine Platform API + Stripe Checkout).
// Every call goes through the desktop app's main process (electron/payments.cjs), which adds the sign-in,
// only forwards a fixed set of routes and opens Stripe's checkout page itself. There is no browser fallback:
// outside the desktop app the screen simply reports that payments are unavailable.
// Coins are game currency: once Stripe confirms a payment, the game delivers it to the player's Railbound account.

export interface CoinBundle {
  sku: string;
  title: string;
  baseCoins: number;
  bonusCoins: number;
  totalCoins: number;
  fiatAmountMinor: number;
  currency: string;
  badgeText?: string | null;
  sortOrder?: number;
}

export type OrderStatus = 'CREATED' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'EXPIRED' | 'REFUNDED';

export interface PaymentOrderInfo {
  orderId: string;
  status: OrderStatus;
  bundleSku: string;
  coinsToCredit: number;
  amountMinor: number;
  currency: string;
  createdAt?: string;
  completedAt?: string | null;
}

export class PaymentsError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface Reply {
  status: number;
  data: Record<string, unknown>;
}

const bridge = () => (typeof window !== 'undefined' ? window.electronAPI?.payments : undefined);

async function call<T>(path: string, method = 'GET', body?: unknown, idempotencyKey?: string): Promise<T> {
  const b = bridge();
  if (!b) throw new PaymentsError('Payments are only available in the OneEngine desktop app.', 0);
  const res = (await b.request({ path, method, body, idempotencyKey })) as Reply;
  if (res.status >= 200 && res.status < 300) return res.data as T;
  const err = res.data as { error?: { message?: string }; message?: string };
  throw new PaymentsError(err?.error?.message || err?.message || 'Payments are not available right now.', res.status);
}

const PRODUCT = 'railbound';

interface Pack { id: string; coins: number; amountCents: number; currency: string; name: string; bonus: string }
interface Order { orderId: string; packId: string; coins: number; amountCents: number; currency: string; status: string; createdAt: number; paidAt: number | null }

// a paid order is the player's: the game delivers its coins the next time it talks to the server
const STATUS: Record<string, OrderStatus> = { pending: 'PENDING', paid: 'COMPLETED', delivered: 'COMPLETED', expired: 'EXPIRED' };
const toOrder = (o: Order): PaymentOrderInfo => ({
  orderId: o.orderId, status: STATUS[o.status] ?? 'PENDING', bundleSku: o.packId, coinsToCredit: o.coins, amountMinor: o.amountCents,
  currency: o.currency.toUpperCase(), createdAt: new Date(o.createdAt).toISOString(), completedAt: o.paidAt ? new Date(o.paidAt).toISOString() : null,
});

export const paymentsApi = {
  isAvailable: () => !!bridge(),
  bundles: async (): Promise<CoinBundle[]> => {
    const r = await call<{ enabled: boolean; packs: Pack[] }>(`/v1/products/${PRODUCT}/coin-packs`);
    if (!r.enabled) return [];
    return r.packs.map((p, i) => ({
      sku: p.id, title: p.name, baseCoins: p.coins, bonusCoins: 0, totalCoins: p.coins, fiatAmountMinor: p.amountCents,
      currency: p.currency.toUpperCase(), badgeText: p.bonus ? `${p.bonus} bonus` : null, sortOrder: i,
    }));
  },
  orders: async () => (await call<{ orders: Order[] }>('/v1/payments/orders')).orders.map(toOrder),
  order: async (orderId: string) => toOrder(await call<Order>(`/v1/payments/orders/${encodeURIComponent(orderId)}`)),
  /** Creates the order and has the desktop app open Stripe's checkout page in the system browser. */
  checkout: (packId: string) => call<{ orderId: string; opened: boolean }>('/v1/payments/checkout', 'POST', { productId: PRODUCT, packId }),
};

export const formatMoney = (minor: number, currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
};
