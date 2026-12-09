import React, { useState } from 'react';
import { ShoppingCart, Trash2, Heart, ShieldCheck, Loader2 } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Icon3D } from '../components/ui/Icon3D';

export const CartScreen: React.FC = () => {
  const {
    games,
    cartIds,
    currentUser,
    removeFromCart,
    clearCart,
    checkoutCart,
    toggleFavorite,
    navigate,
  } = useStore();

  const [checkingOut, setCheckingOut] = useState(false);

  const items = cartIds
    .map((id) => games.find((g) => g.id === id))
    .filter((g): g is NonNullable<typeof g> => !!g && !currentUser.ownedGameIds.includes(g.id));

  const subtotal = items.reduce((sum, g) => sum + (typeof g.price === 'number' ? g.price : 0), 0);
  const discountTotal = items.reduce(
    (sum, g) => sum + (typeof g.price === 'number' && g.discountPercent ? g.price * (g.discountPercent / 100) : 0),
    0
  );
  const finalTotal = Math.max(0, subtotal - discountTotal);

  const handleCheckout = async () => {
    setCheckingOut(true);
    try {
      const ok = await checkoutCart();
      if (ok) navigate('library');
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="p-8 space-y-8 max-w-6xl mx-auto w-full">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl text-cream">My Cart</h1>
          <p className="text-xs text-slate-400 mt-1">
            {items.length === 0
              ? 'Review games before claiming or checking out.'
              : `${items.length} ${items.length === 1 ? 'item' : 'items'} ready for checkout`}
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs text-slate-400 hover:text-danger transition-colors cursor-pointer"
          >
            Clear cart
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-[24px] bg-bg-card border border-white/[0.06] p-12 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-accent">
            <ShoppingCart className="w-7 h-7" strokeWidth={1.75} />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="font-display text-3xl text-cream">Your cart is empty</h2>
            <p className="text-sm text-slate-400">
              Browse the OneEngine Store to add free or upcoming games to your cart.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('store')}
            className="btn-caps h-11 px-7 rounded-full bg-accent hover:bg-accent-hover text-on-accent shadow-glow cursor-pointer transition-surface"
          >
            Shop for Games
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
          {/* Items column */}
          <div className="space-y-3">
            {items.map((game) => {
              const effectivePrice =
                typeof game.price === 'number'
                  ? game.discountPercent
                    ? +(game.price * (1 - game.discountPercent / 100)).toFixed(2)
                    : game.price
                  : 'FREE';

              return (
                <div
                  key={game.id}
                  className="rounded-2xl bg-bg-card border border-white/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => navigate('game-detail', game.id)}
                    className="flex items-center gap-4 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="w-28 h-16 rounded-xl overflow-hidden bg-[#141418] border border-white/10 shrink-0 flex items-center justify-center">
                      {game.coverImage ? (
                        <img src={game.coverImage} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Icon3D kind="controller" className="w-9 h-auto" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Base Game</span>
                      <h3 className="text-sm font-bold text-cream truncate">{game.title}</h3>
                      <p className="text-xs text-slate-400 truncate">{game.developer}</p>
                    </div>
                  </button>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <span className="text-sm font-bold text-cream tabular-nums">
                      {effectivePrice === 'FREE' ? 'Free' : `$${effectivePrice.toFixed(2)}`}
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      {!game.isFavorite && (
                        <button
                          type="button"
                          onClick={() => {
                            toggleFavorite(game.id);
                            removeFromCart(game.id);
                          }}
                          className="text-slate-400 hover:text-cream inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Heart className="w-3.5 h-3.5" /> Move to wishlist
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeFromCart(game.id)}
                        className="text-slate-400 hover:text-danger inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky Epic Summary card */}
          <aside className="rounded-2xl bg-bg-card border border-white/[0.08] p-6 space-y-5 lg:sticky lg:top-6">
            <h2 className="font-display text-2xl text-cream">Games and Apps Summary</h2>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-300">
                <dt>Price</dt>
                <dd className="tabular-nums">${subtotal.toFixed(2)}</dd>
              </div>
              {discountTotal > 0 && (
                <div className="flex justify-between text-success">
                  <dt>Sale Discount</dt>
                  <dd className="tabular-nums">-${discountTotal.toFixed(2)}</dd>
                </div>
              )}
              <div className="flex justify-between text-slate-400">
                <dt>Taxes</dt>
                <dd>Calculated at checkout</dd>
              </div>
              <div className="pt-3 border-t border-white/[0.08] flex justify-between text-sm font-bold text-cream">
                <dt>Subtotal</dt>
                <dd className="tabular-nums">{finalTotal === 0 ? 'Free' : `$${finalTotal.toFixed(2)}`}</dd>
              </div>
            </dl>

            <button
              type="button"
              disabled={checkingOut}
              onClick={() => void handleCheckout()}
              className="btn-caps w-full h-12 rounded-xl bg-gradient-to-b from-[#FF8A3D] to-accent hover:from-[#FF9A55] hover:to-[#F2600E] text-on-accent shadow-glow flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] disabled:opacity-60 transition-[filter,transform]"
            >
              {checkingOut && <Loader2 className="w-4 h-4 animate-spin" />}
              {finalTotal === 0 ? 'Claim Free Order' : 'Check Out'}
            </button>

            <p className="text-[11px] text-slate-400 flex items-start gap-2 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-success shrink-0 mt-0.5" />
              Entitlements are granted directly on your OneEngine account and verified on launch.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
};
