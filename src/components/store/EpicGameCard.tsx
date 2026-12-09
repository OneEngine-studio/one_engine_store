import React from 'react';
import { Heart, Check, ShoppingCart } from 'lucide-react';
import type { Game } from '../../types/store';
import { Icon3D } from '../ui/Icon3D';

interface EpicGameCardProps {
  game: Game;
  isOwned: boolean;
  inCart: boolean;
  onOpen: () => void;
  onToggleWishlist: () => void;
  onAddToCart?: () => void;
}

/** Epic Games Store-style 3:4 portrait game card with quick wishlist hover button and crisp price row. */
export const EpicGameCard: React.FC<EpicGameCardProps> = ({
  game,
  isOwned,
  inCart,
  onOpen,
  onToggleWishlist,
  onAddToCart,
}) => {
  const effectivePrice =
    typeof game.price === 'number'
      ? game.discountPercent
        ? +(game.price * (1 - game.discountPercent / 100)).toFixed(2)
        : game.price
      : 'FREE';

  return (
    <div className="group flex flex-col min-w-0">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-bg-card border border-white/[0.06] transition-[transform,border-color,box-shadow] duration-200 group-hover:border-white/20 group-hover:shadow-card">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${game.title}`}
          className="absolute inset-0 z-10 cursor-pointer"
        />

        {game.coverImage ? (
          <img
            src={game.coverImage}
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(90%_80%_at_75%_10%,rgba(255,106,19,0.28),#22242C_58%,#141418)] flex items-center justify-center">
            <Icon3D kind="controller" className="w-16 h-auto opacity-80" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent pointer-events-none" />

        {/* Quick Wishlist button (Epic "+" / Heart hover affordance) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist();
          }}
          aria-pressed={game.isFavorite}
          aria-label={game.isFavorite ? `Remove ${game.title} from wishlist` : `Add ${game.title} to wishlist`}
          title={game.isFavorite ? 'In Wishlist' : 'Add to Wishlist'}
          className={`absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur border transition-all cursor-pointer ${
            game.isFavorite
              ? 'bg-accent border-accent text-on-accent opacity-100 shadow-glow'
              : 'bg-black/60 border-white/15 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/80'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${game.isFavorite ? 'fill-current' : ''}`} strokeWidth={2} />
        </button>

        {/* Quick Cart button on hover when not owned */}
        {!isOwned && !game.comingSoon && onAddToCart && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddToCart();
            }}
            aria-label={inCart ? `${game.title} is in cart` : `Add ${game.title} to cart`}
            title={inCart ? 'In Cart' : 'Add to Cart'}
            className={`absolute bottom-2.5 right-2.5 z-20 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur border transition-all cursor-pointer ${
              inCart
                ? 'bg-success/20 border-success/50 text-success opacity-100'
                : 'bg-black/65 border-white/15 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-accent hover:text-on-accent hover:border-accent'
            }`}
          >
            {inCart ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : <ShoppingCart className="w-3.5 h-3.5" strokeWidth={2} />}
          </button>
        )}

        {game.installed && (
          <span className="absolute bottom-2.5 left-2.5 z-10 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur text-[11px] font-medium text-success border border-success/30 pointer-events-none">
            Installed
          </span>
        )}
      </div>

      {/* Metadata under portrait cover */}
      <div className="mt-2.5 space-y-1 min-w-0">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          {game.comingSoon ? 'Coming Soon' : 'Base Game'}
        </span>
        <button
          type="button"
          onClick={onOpen}
          className="block text-left text-sm font-semibold text-cream hover:text-white truncate w-full cursor-pointer"
        >
          {game.title}
        </button>
        <div className="flex items-center gap-2 pt-0.5 text-xs tabular-nums">
          {isOwned ? (
            <span className="inline-flex items-center gap-1 text-success font-medium">
              <Check className="w-3.5 h-3.5" /> In Library
            </span>
          ) : effectivePrice === 'FREE' ? (
            <span className="text-slate-200 font-semibold">Free</span>
          ) : (
            <>
              {game.discountPercent ? (
                <span className="px-1.5 py-0.5 rounded bg-accent text-on-accent text-[11px] font-bold">
                  -{game.discountPercent}%
                </span>
              ) : null}
              {game.discountPercent && typeof game.price === 'number' ? (
                <span className="text-slate-500 line-through">${game.price.toFixed(2)}</span>
              ) : null}
              <span className="text-cream font-semibold">${effectivePrice.toFixed(2)}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
