import React, { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { EpicGameCard } from './EpicGameCard';

type PriceFilter = 'all' | 'free' | 'discounted' | 'paid';
type SortBy = 'featured' | 'alpha' | 'price-asc' | 'price-desc' | 'playtime';

export const BrowseView: React.FC = () => {
  const {
    games,
    currentUser,
    cartIds,
    searchQuery,
    setSearchQuery,
    navigate,
    toggleFavorite,
    addToCart,
  } = useStore();

  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [onlyInstalled, setOnlyInstalled] = useState(false);
  const [sortBy, setSortBy] = useState<SortBy>('featured');

  const allTags = useMemo(() => {
    const set = new Set<string>();
    games.forEach((g) => g.tags.forEach((t) => set.add(t)));
    return [...set].sort();
  }, [games]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const resetAll = () => {
    setSearchQuery('');
    setPriceFilter('all');
    setSelectedTags([]);
    setOnlyOwned(false);
    setOnlyInstalled(false);
    setSortBy('featured');
  };

  const hasFilters = !!searchQuery || priceFilter !== 'all' || selectedTags.length > 0 || onlyOwned || onlyInstalled;

  const numericPrice = (p: number | 'FREE', discount?: number) => {
    if (p === 'FREE') return 0;
    return discount ? p * (1 - discount / 100) : p;
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = games.filter((g) => {
      if (q && !g.title.toLowerCase().includes(q) && !g.developer.toLowerCase().includes(q) && !g.tags.some((t) => t.toLowerCase().includes(q))) {
        return false;
      }
      if (priceFilter === 'free' && g.price !== 'FREE') return false;
      if (priceFilter === 'discounted' && !g.discountPercent) return false;
      if (priceFilter === 'paid' && g.price === 'FREE') return false;
      if (onlyOwned && !currentUser.ownedGameIds.includes(g.id)) return false;
      if (onlyInstalled && !g.installed) return false;
      if (selectedTags.length > 0 && !selectedTags.every((t) => g.tags.includes(t))) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'alpha') return a.title.localeCompare(b.title);
      if (sortBy === 'price-asc') return numericPrice(a.price, a.discountPercent) - numericPrice(b.price, b.discountPercent);
      if (sortBy === 'price-desc') return numericPrice(b.price, b.discountPercent) - numericPrice(a.price, a.discountPercent);
      if (sortBy === 'playtime') return (b.playHours || 0) - (a.playHours || 0);
      return 0;
    });
  }, [games, searchQuery, priceFilter, selectedTags, onlyOwned, onlyInstalled, sortBy, currentUser.ownedGameIds]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_250px] gap-8 items-start">
      {/* Main catalog grid */}
      <div className="space-y-5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">Show:</span>
            <select
              aria-label="Sort games"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="bg-bg-card border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-cream focus:border-accent focus:outline-none cursor-pointer"
            >
              <option value="featured" className="bg-bg-panel">Featured</option>
              <option value="alpha" className="bg-bg-panel">Alphabetical</option>
              <option value="price-asc" className="bg-bg-panel">Price: Low to High</option>
              <option value="price-desc" className="bg-bg-panel">Price: High to Low</option>
              <option value="playtime" className="bg-bg-panel">Most Played</option>
            </select>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-bg-card border border-white/[0.06] p-12 text-center space-y-3">
            <p className="font-display text-2xl text-cream">No games match these filters</p>
            <p className="text-xs text-slate-400">Try clearing a tag or price filter to see everything in the store.</p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold cursor-pointer transition-surface"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-5">
            {filtered.map((game) => (
              <EpicGameCard
                key={game.id}
                game={game}
                isOwned={currentUser.ownedGameIds.includes(game.id)}
                inCart={cartIds.includes(game.id)}
                onOpen={() => navigate('game-detail', game.id)}
                onToggleWishlist={() => toggleFavorite(game.id)}
                onAddToCart={() => addToCart(game.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Epic-style Right Filters Sidebar */}
      <aside className="rounded-2xl bg-bg-card border border-white/[0.06] p-5 space-y-5 lg:sticky lg:top-20">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
          <span className="text-xs font-semibold text-cream flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-accent" /> Filters
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={resetAll}
              className="text-[11px] text-accent hover:underline cursor-pointer font-medium"
            >
              Reset
            </button>
          )}
        </div>

        {/* Keyword search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Filter by keyword"
            placeholder="Keywords…"
            className="w-full bg-bg-app border border-white/[0.08] focus:border-accent rounded-lg pl-8 pr-3 py-2 text-xs text-cream placeholder-slate-500 outline-none select-text"
          />
        </div>

        {/* Price */}
        <div className="space-y-2 pt-1 border-t border-white/[0.06]">
          <span className="label-caps text-slate-400 block">Price</span>
          <div className="flex flex-col gap-1">
            {(
              [
                ['all', 'Any price'],
                ['free', 'Free'],
                ['discounted', 'Discounted'],
                ['paid', 'Paid'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPriceFilter(id)}
                className={`text-left px-2.5 py-1.5 rounded-lg text-xs transition-surface cursor-pointer ${
                  priceFilter === id
                    ? 'bg-accent/15 text-accent font-semibold'
                    : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Genres / Tags */}
        {allTags.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-white/[0.06]">
            <span className="label-caps text-slate-400 block">Genre & Tags</span>
            <div className="flex flex-wrap gap-1.5">
              {allTags.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    aria-pressed={active}
                    className={`px-2.5 py-1 rounded-full text-xs transition-surface cursor-pointer ${
                      active
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Ownership */}
        <div className="space-y-2 pt-3 border-t border-white/[0.06]">
          <span className="label-caps text-slate-400 block">Library</span>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOwned}
              onChange={(e) => setOnlyOwned(e.target.checked)}
              className="accent-accent rounded cursor-pointer"
            />
            Owned only
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyInstalled}
              onChange={(e) => setOnlyInstalled(e.target.checked)}
              className="accent-accent rounded cursor-pointer"
            />
            Installed on this PC
          </label>
        </div>
      </aside>
    </div>
  );
};
