import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../store/useStore';
import {
  Search,
  X,
  ShoppingBag,
  Gamepad2,
  Download,
  BarChart3,
  Settings,
  User,
  Coins,
  Heart,
  ShoppingCart,
  CornerDownLeft,
} from 'lucide-react';
import { Icon3D } from './ui/Icon3D';
import { Kbd } from './ui/Kbd';
import type { NavigationTab } from '../types/store';

interface QuickCommand {
  id: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const {
    isCommandPaletteOpen,
    setCommandPaletteOpen,
    games,
    navigate,
    openAuthModal,
    paymentsEnabled,
    currentUser,
  } = useStore();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (isCommandPaletteOpen) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [isCommandPaletteOpen]);

  const q = query.trim().toLowerCase();

  const filteredGames = useMemo(
    () =>
      q
        ? games.filter(
            (g) =>
              g.title.toLowerCase().includes(q) ||
              g.developer.toLowerCase().includes(q) ||
              g.tags.some((t) => t.toLowerCase().includes(q))
          )
        : games.slice(0, 4),
    [games, q]
  );

  const quickCommands = useMemo<QuickCommand[]>(() => {
    const goTab = (tab: NavigationTab) => () => {
      setCommandPaletteOpen(false);
      navigate(tab);
    };
    const all: QuickCommand[] = [
      { id: 'cmd-store', label: 'Store', subtitle: 'Discover, Browse & News', icon: ShoppingBag, run: goTab('store') },
      { id: 'cmd-library', label: 'Library', subtitle: 'Owned games, Collections & Installs', icon: Gamepad2, run: goTab('library') },
      { id: 'cmd-wishlist', label: 'Wishlist', subtitle: 'Saved games & sale alerts', icon: Heart, run: goTab('wishlist') },
      { id: 'cmd-cart', label: 'Cart', subtitle: 'Review items & checkout', icon: ShoppingCart, run: goTab('cart') },
      { id: 'cmd-downloads', label: 'Downloads', subtitle: 'Active transfers & storage', icon: Download, run: goTab('downloads') },
      { id: 'cmd-activity', label: 'Activity', subtitle: 'Play time & calendar', icon: BarChart3, run: goTab('activity') },
      ...(paymentsEnabled
        ? [{ id: 'cmd-wallet', label: 'Coins', subtitle: 'Railbound coin packs', icon: Coins, run: goTab('wallet') }]
        : []),
      { id: 'cmd-settings', label: 'Settings', subtitle: 'Sound, install folder & account', icon: Settings, run: goTab('settings') },
      {
        id: 'cmd-account',
        label: currentUser.id ? `Account (${currentUser.callsign})` : 'Sign in to OneEngine',
        subtitle: currentUser.id ? 'View profile or sign out' : 'Sync library & launch games',
        icon: User,
        run: () => {
          setCommandPaletteOpen(false);
          openAuthModal();
        },
      },
    ];
    if (!q) return all.slice(0, 5);
    return all.filter((c) => c.label.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q));
  }, [q, paymentsEnabled, currentUser.id, currentUser.callsign, navigate, openAuthModal, setCommandPaletteOpen]);

  const totalItems = filteredGames.length + quickCommands.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [q]);

  if (!isCommandPaletteOpen) return null;

  const safeIndex = totalItems > 0 ? Math.min(activeIndex, totalItems - 1) : 0;

  const activate = (idx: number) => {
    if (idx < filteredGames.length) {
      const game = filteredGames[idx];
      setCommandPaletteOpen(false);
      navigate('game-detail', game.id);
      return;
    }
    const cmd = quickCommands[idx - filteredGames.length];
    if (cmd) cmd.run();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-20 bg-black/75 backdrop-blur-[2px] p-4 select-none"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick search"
        className="w-full max-w-2xl win11-acrylic rounded-3xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center gap-3 bg-white/[0.03]">
          <Search className="w-5 h-5 text-accent shrink-0" strokeWidth={2} />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && totalItems > 0) {
                e.preventDefault();
                setActiveIndex((i) => (i + 1) % totalItems);
              } else if (e.key === 'ArrowUp' && totalItems > 0) {
                e.preventDefault();
                setActiveIndex((i) => (i - 1 + totalItems) % totalItems);
              } else if (e.key === 'Enter' && totalItems > 0) {
                e.preventDefault();
                activate(safeIndex);
              }
            }}
            aria-label="Search games and screens"
            placeholder="Search games, tags, or jump to a screen…"
            className="no-focus-ring w-full bg-transparent text-sm text-slate-100 placeholder-slate-400 focus:outline-none select-text"
          />
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(false)}
            aria-label="Close search"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-96 overflow-y-auto p-3 space-y-4 custom-scroll">
          {filteredGames.length > 0 && (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-slate-400 block px-3 pb-1">
                Games
              </span>
              {filteredGames.map((game, idx) => {
                const isOwned = currentUser.ownedGameIds.includes(game.id);
                const selected = safeIndex === idx;
                return (
                  <button
                    type="button"
                    key={game.id}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activate(idx)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-2xl flex items-center justify-between cursor-pointer border transition-surface duration-150 group ${
                      selected
                        ? 'bg-white/[0.09] border-accent/40'
                        : 'border-transparent hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-12 h-8 rounded-xl overflow-hidden bg-[#232A33] border border-white/10 shrink-0 flex items-center justify-center">
                        {game.coverImage ? (
                          <img src={game.coverImage} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <Icon3D kind="controller" className="w-6 h-auto" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {game.title}
                          </span>
                          {isOwned && (
                            <span className="text-xs text-success border border-success/30 bg-success/15 px-2 py-0.5 rounded-full leading-none font-medium shrink-0">
                              In library
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-400 mt-0.5 block truncate">
                          {game.developer || game.tags.slice(0, 3).join(', ')}
                        </span>
                      </div>
                    </div>

                    <span className="text-xs font-semibold text-slate-300 tabular-nums shrink-0 ml-3">
                      {isOwned
                        ? game.installed
                          ? 'Installed'
                          : 'Owned'
                        : typeof game.price === 'number'
                          ? `$${(game.discountPercent ? game.price * (1 - game.discountPercent / 100) : game.price).toFixed(2)}`
                          : game.price}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {quickCommands.length > 0 && (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-slate-400 block px-3 pb-1">
                Quick navigation
              </span>
              {quickCommands.map((cmd, i) => {
                const idx = filteredGames.length + i;
                const selected = safeIndex === idx;
                const Icon = cmd.icon;
                return (
                  <button
                    type="button"
                    key={cmd.id}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activate(idx)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-2xl flex items-center justify-between cursor-pointer border transition-surface duration-150 ${
                      selected
                        ? 'bg-white/[0.09] border-accent/40'
                        : 'border-transparent hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        selected ? 'bg-accent text-on-accent' : 'bg-white/[0.05] text-slate-300'
                      }`}>
                        <Icon className="w-4 h-4" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-100 block truncate">{cmd.label}</span>
                        <span className="text-xs text-slate-400 block truncate">{cmd.subtitle}</span>
                      </div>
                    </div>
                    {selected && <CornerDownLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {totalItems === 0 && (
            <p className="px-3 py-6 text-center text-sm text-slate-400">
              No games or screens match "{query}".
            </p>
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="px-5 py-2.5 border-t border-white/[0.06] bg-black/20 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              <span>Navigate</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd>
              <span>Open</span>
            </span>
          </div>
          <span className="flex items-center gap-1.5">
            <Kbd>Esc</Kbd>
            <span>Close</span>
          </span>
        </div>
      </div>
    </div>
  );
};
