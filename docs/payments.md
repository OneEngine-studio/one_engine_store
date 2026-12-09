# Coin purchases (Stripe)

Players buy Railbound coin packs through Stripe. Both the launcher's **Coins** screen and the in-game store
(**CURRENCY** tab) sell them. The Platform API (`services/platform-api/src/payments.ts`) runs the purchase. Neither
the launcher nor the game ever sees a card number or a Stripe key: each one opens Stripe's own checkout page in the
system browser. Coins are added only after Stripe's signed webhook confirms the payment.

## How a purchase flows

1. The player picks a pack, either in the launcher (`POST /v1/payments/checkout` with the OneEngine sign-in) or in
   the game (the Nakama RPC `railbound_coin_checkout`, which calls `POST /internal/payments/checkout` with the
   service key).
2. The Platform API creates an order (`ord_…`) and a Stripe Checkout Session. The order's amount is the price of the
   pack on the server, never one the client sent. The launcher and the game open the page only if its address is
   `https://checkout.stripe.com/...`.
3. The player pays on Stripe's page. Stripe calls `POST /v1/payments/webhooks/stripe`.
   - The API checks the `Stripe-Signature` header (HMAC, 5-minute tolerance).
   - The session, amount and currency must match the order.
   - Only then is the order marked `paid`. A repeated webhook changes nothing.
4. The game backend collects paid orders (`GET /internal/payments/pending`). It adds each order's coins to the
   player's profile once (the order id is recorded) and confirms it with `POST /internal/payments/delivered`. The
   game claims at sign-in and every few seconds while a checkout is open. The launcher's Coins screen shows each
   order's status (`GET /v1/payments/orders`).

The packs (`COIN_PACKS` in `payments.ts`):

| Pack | Coins | Price |
| --- | --- | --- |
| `coins_1000` | 1,000 | 4.99 USD |
| `coins_2200` | 2,200 | 9.99 USD |
| `coins_4800` | 4,800 | 19.99 USD |
| `coins_12500` | 12,500 | 49.99 USD |

## Platform API settings

Set these on the server that runs the Platform API. Never commit real values. Payments stay switched off until
all three are set.

| Variable | Meaning |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key. Use `sk_test_...` until everything is tested, then `sk_live_...`. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint (`whsec_...`). |
| `PUBLIC_BASE_URL` | Public https address of the Platform API. Stripe sends the player's browser back to `/payments/return` here. |

In the Stripe dashboard (Developers → Webhooks), add an endpoint at `https://<PUBLIC_BASE_URL>/v1/payments/webhooks/stripe`
with these events:
- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.expired`

The game backend (Nakama) reaches the internal routes with `PLATFORM_SERVICE_KEY`. That value must match the one in
the Nakama Secret.

## Launcher build

No extra setting: the launcher sells coins whenever it has a Platform API address (`PLATFORM_API_URL`).

## Testing before going live

1. Run the Platform API with Stripe test keys, and forward webhooks with the Stripe CLI:
   `stripe listen --forward-to localhost:8080/v1/payments/webhooks/stripe`.
2. Buy a pack in the launcher, and in the game, with Stripe's test card `4242 4242 4242 4242`.
3. Check these:
   - The coins arrive in the game.
   - A second delivery of the same webhook adds nothing.
   - A cancelled checkout adds nothing.
   - The order shows as completed in the launcher.

The unit tests (`services/platform-api/test/payments.test.ts`) cover signatures, amounts and replays. The Railbound
gitops repo has an end-to-end test against local Nakama: `charts/nakama/test/payments-test.js`.
