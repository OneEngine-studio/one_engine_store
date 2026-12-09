import React from 'react';
import { Heart, ShoppingCart, Trash2, Check, ArrowRight } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Icon3D } from '../components/ui/Icon3D';

export const WishlistScreen: React.FC = () => {
  const {
    games,
    currentUser,
    cartIds,
    navigate,
    toggleFavorite,
    addToCart,
    purchaseGame,
    gamesEnabled,
  } = useStore();

  const wishlisted = games.filter((g) => g.isFavorite);

  return (
    <div className="p-8 space-y-8 max-w-6xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl text-cream">My Wishlist</h1>
          <p className="text-xs text-slate-400 mt-1">
            {wishlisted.length === 0
              ? 'Save games here to track updates, launches, and discounts.'
              : `${wishlisted.length} ${wishlisted.length === 1 ? 'game' : 'games'} saved`}
          </p>
        </div>
        {wishlisted.length > 0 && (
          <button
            type="button"
            onClick={() => navigate('store')}
            className="text-xs text-accent hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            Discover more games <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {wishlisted.length === 0 ? (
        <div className="rounded-[24px] bg-bg-card border border-white/[0.06] p-12 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-accent">
            <Heart className="w-7 h-7" strokeWidth={1.75} />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="font-display text-3xl text-cream">Your wishlist is empty</h2>
            <p className="text-sm text-slate-400">
              Click the heart icon on any game in the Store to save it here for quick access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('store')}
            className="btn-caps h-11 px-7 rounded-full bg-accent hover:bg-accent-hover text-on-accent shadow-glow cursor-pointer transition-surface"
          >
            Browse Store
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {wishlisted.map((game) => {
            const isOwned = currentUser.ownedGameIds.includes(game.id);
            const inCart = cartIds.includes(game.id);
            const effectivePrice =
              typeof game.price === 'number'
                ? game.discountPercent
                  ? +(game.price * (1 - game.discountPercent / 100)).toFixed(2)
                  : game.price
                : 'FREE';

            return (
              <div
                key={game.id}
                className="rounded-2xl bg-bg-card border border-white/[0.06] hover:border-white/15 p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-5 transition-surface"
              >
                <button
                  type="button"
                  onClick={() => navigate('game-detail', game.id)}
                  className="flex items-center gap-4 text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="w-28 h-16 sm:w-36 sm:h-20 rounded-xl overflow-hidden bg-[#141418] border border-white/10 shrink-0 flex items-center justify-center">
                    {game.coverImage ? (
                      <img src={game.coverImage} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Icon3D kind="controller" className="w-10 h-auto" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Base Game</span>
                    <h3 className="text-base font-bold text-cream truncate">{game.title}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {game.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="px-2 py-0.5 rounded-full bg-white/[0.05] text-[11px] text-slate-300">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </button>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                    {isOwned ? (
                      <span className="text-success inline-flex items-center gap-1">
                        <Check className="w-4 h-4" /> In Library
                      </span>
                    ) : effectivePrice === 'FREE' ? (
                      <span className="text-cream">Free</span>
                    ) : (
                      <>
                        {game.discountPercent ? (
                          <span className="px-2 py-0.5 rounded bg-accent text-on-accent text-xs font-bold">
                            -{game.discountPercent}%
                          </span>
                        ) : null}
                        <span className="text-cream">${effectivePrice.toFixed(2)}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleFavorite(game.id)}
                      className="h-9 px-3 rounded-lg bg-white/[0.04] hover:bg-danger/15 text-slate-400 hover:text-danger text-xs font-medium inline-flex items-center gap-1.5 transition-surface cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>

                    {isOwned ? (
                      <button
                        type="button"
                        onClick={() => navigate('game-detail', game.id)}
                        className="h-9 px-4 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-cream text-xs font-semibold transition-surface cursor-pointer"
                      >
                        View in Library
                      </button>
                    ) : inCart ? (
                      <button
                        type="button"
                        onClick={() => navigate('cart')}
                        className="h-9 px-4 rounded-lg bg-success/15 border border-success/40 text-success text-xs font-semibold transition-surface cursor-pointer"
                      >
                        View in Cart
                      </button>
                    ) : effectivePrice === 'FREE' && gamesEnabled ? (
                      <button
                        type="button"
                        onClick={() => void purchaseGame(game.id)}
                        className="h-9 px-4 rounded-lg bg-accent hover:bg-accent-hover text-on-accent text-xs font-bold shadow-glow transition-surface cursor-pointer"
                      >
                        Get Free
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(game.id)}
                        className="h-9 px-4 rounded-lg bg-accent hover:bg-accent-hover text-on-accent text-xs font-bold inline-flex items-center gap-1.5 shadow-glow transition-surface cursor-pointer"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" /> Add to Cart
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
