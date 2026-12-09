import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Gift,
  Heart,
  ChevronLeft,
  ChevronRight,
  WifiOff,
  RefreshCw,
  Check,
  Play,
  Sparkles,
  Newspaper,
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { EpicGameCard } from '../components/store/EpicGameCard';
import { BrowseView } from '../components/store/BrowseView';
import { NewsView } from '../components/store/NewsView';
import { Skeleton } from '../components/ui/Skeleton';
import { Icon3D } from '../components/ui/Icon3D';
import { STORE_NEWS, UPCOMING_SHOWCASES, type UpcomingShowcase } from '../lib/storeShowcase';
import type { Game, StoreSubTab } from '../types/store';

type HeroEntry =
  | { kind: 'game'; game: Game }
  | { kind: 'upcoming'; item: UpcomingShowcase };

const HERO_INTERVAL_MS = 7000;

export const StoreScreen: React.FC = () => {
  const {
    games,
    storeSubTab,
    setStoreSubTab,
    navigate,
    searchQuery,
    setSearchQuery,
    currentUser,
    cartIds,
    catalogStatus,
    catalogError,
    refreshCatalog,
    launchGame,
    startDownload,
    purchaseGame,
    toggleFavorite,
    addToCart,
    gamesEnabled,
    runningGameId,
    addToast,
  } = useStore();

  const [heroIdx, setHeroIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [heroTick, setHeroTick] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  const heroEntries: HeroEntry[] = [
    ...games.slice(0, 3).map((game): HeroEntry => ({ kind: 'game', game })),
    ...UPCOMING_SHOWCASES.map((item): HeroEntry => ({ kind: 'upcoming', item })),
  ].slice(0, 5);

  const safeHeroIdx = heroEntries.length > 0 ? heroIdx % heroEntries.length : 0;
  const activeHero = heroEntries[safeHeroIdx];

  // Auto-advance Epic hero carousel (pauses on hover/focus or reduced motion)
  useEffect(() => {
    if (storeSubTab !== 'discover' || heroPaused || heroEntries.length <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      setHeroIdx((i) => (i + 1) % heroEntries.length);
      setHeroTick((t) => t + 1);
    }, HERO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [storeSubTab, heroPaused, heroEntries.length]);

  const scrollRow = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 520, behavior: 'smooth' });
  };

  const freeGames = games.filter((g) => g.price === 'FREE');
  const wishlistCount = games.filter((g) => g.isFavorite).length;
  const cartCount = cartIds.filter((id) => !currentUser.ownedGameIds.includes(id)).length;
  const topPlayed = [...games].sort((a, b) => (b.playHours || 0) - (a.playHours || 0)).slice(0, 4);

  const subTabs: Array<{ id: StoreSubTab; label: string }> = [
    { id: 'discover', label: 'Discover' },
    { id: 'browse', label: 'Browse' },
    { id: 'news', label: 'News' },
  ];

  return (
    <div className="w-full min-h-full">
      {/* Epic-style Sticky Store Sub-Header */}
      <div className="sticky top-0 z-20 bg-bg-panel/90 backdrop-blur-md border-b border-white/[0.06] px-8 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            {/* Inline store search */}
            <div className="relative w-52 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim() && storeSubTab !== 'browse') {
                    setStoreSubTab('browse');
                  }
                }}
                aria-label="Search store"
                placeholder="Search store"
                className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.1] border border-white/[0.06] focus:border-accent rounded-full pl-9 pr-3.5 py-1.5 text-xs text-cream placeholder-slate-400 outline-none transition-surface select-text"
              />
            </div>

            {/* Discover / Browse / News */}
            <nav aria-label="Store sections" className="flex items-center gap-1">
              {subTabs.map((t) => {
                const active = storeSubTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStoreSubTab(t.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-surface cursor-pointer ${
                      active ? 'text-white bg-white/[0.10]' : 'text-slate-400 hover:text-cream hover:bg-white/[0.04]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => navigate('wishlist')}
              className="text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Wishlist</span>
              {wishlistCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold tabular-nums">
                  {wishlistCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('cart')}
              className="text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Cart</span>
              {cartCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-accent text-on-accent text-[11px] font-bold tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="p-8 space-y-10 max-w-7xl mx-auto w-full">
        {catalogStatus === 'error' && (
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-bg-card border border-warning/30">
            <div className="flex items-center gap-3 text-xs text-slate-300">
              <WifiOff className="w-4 h-4 text-warning shrink-0" />
              <span>{catalogError || 'The game catalog could not be loaded.'}</span>
            </div>
            <button
              type="button"
              onClick={refreshCatalog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs text-accent font-semibold cursor-pointer transition-surface shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try again
            </button>
          </div>
        )}

        {storeSubTab === 'browse' && <BrowseView />}
        {storeSubTab === 'news' && <NewsView />}

        {storeSubTab === 'discover' && (
          <>
            {/* Loading skeleton */}
            {catalogStatus === 'loading' && games.length === 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_240px] gap-4">
                <Skeleton className="h-[420px] rounded-2xl" />
                <div className="space-y-2.5">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-[96px] rounded-xl" />
                  ))}
                </div>
              </div>
            ) : (
              /* Epic Signature 2-Column Hero Showcase */
              activeHero && (
                <section
                  aria-label="Featured spotlight"
                  onMouseEnter={() => setHeroPaused(true)}
                  onMouseLeave={() => setHeroPaused(false)}
                  onFocus={() => setHeroPaused(true)}
                  onBlur={() => setHeroPaused(false)}
                  className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_248px] gap-4 items-stretch"
                >
                  {/* Main Widescreen Hero Stage */}
                  <div className="relative min-h-[400px] lg:min-h-[440px] rounded-[20px] overflow-hidden bg-bg-card border border-white/[0.07] shadow-card flex flex-col justify-end">
                    {activeHero.kind === 'game' ? (
                      <>
                        {activeHero.game.heroBanner || activeHero.game.coverImage ? (
                          <img
                            key={activeHero.game.id}
                            src={activeHero.game.heroBanner || activeHero.game.coverImage}
                            alt=""
                            draggable={false}
                            className="absolute inset-0 w-full h-full object-cover object-center animate-soft-enter"
                          />
                        ) : (
                          <div className="absolute inset-0 bg-[radial-gradient(75%_90%_at_75%_25%,rgba(255,106,19,0.34),#22242C_60%,#141418)]">
                            <Icon3D kind="controller" className="absolute right-12 top-1/2 -translate-y-1/2 w-48 h-auto opacity-90" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E12] via-[#0E0E12]/55 to-transparent" />
                        <div className="absolute inset-0 bg-gradient-to-r from-[#0E0E12]/90 via-[#0E0E12]/45 to-transparent" />

                        <div className="relative p-8 max-w-xl space-y-4">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent text-on-accent text-[11px] font-bold uppercase tracking-[0.08em]">
                            <Sparkles className="w-3 h-3" />
                            {activeHero.game.price === 'FREE' ? 'Free Now' : 'Featured'}
                          </span>
                          <h1 className="font-display text-5xl sm:text-[56px] text-white leading-[0.98] drop-shadow">
                            {activeHero.game.title}
                          </h1>
                          <p className="text-sm text-slate-200 leading-relaxed line-clamp-2">
                            {activeHero.game.description || activeHero.game.tagline}
                          </p>

                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            {(() => {
                              const g = activeHero.game;
                              const owned = currentUser.ownedGameIds.includes(g.id);
                              const running = runningGameId === g.id;
                              if (owned && g.installed && gamesEnabled) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => launchGame(g.id)}
                                    disabled={running}
                                    className="btn-caps h-11 px-7 rounded-xl bg-accent hover:bg-accent-hover text-on-accent shadow-glow inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-surface"
                                  >
                                    <Play className="w-4 h-4 fill-current" /> {running ? 'Playing' : 'Play Now'}
                                  </button>
                                );
                              }
                              if (owned && gamesEnabled) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => startDownload(g.id)}
                                    className="btn-caps h-11 px-7 rounded-xl bg-accent hover:bg-accent-hover text-on-accent shadow-glow cursor-pointer active:scale-[0.98] transition-surface"
                                  >
                                    Install Now
                                  </button>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() => (g.price === 'FREE' && gamesEnabled ? void purchaseGame(g.id) : navigate('game-detail', g.id))}
                                  className="btn-caps h-11 px-7 rounded-xl bg-white hover:bg-slate-100 text-[#101014] shadow-md cursor-pointer active:scale-[0.98] transition-surface"
                                >
                                  {g.price === 'FREE' ? 'Get Free' : `Buy $${Number(g.price).toFixed(2)}`}
                                </button>
                              );
                            })()}

                            <button
                              type="button"
                              onClick={() => navigate('game-detail', activeHero.game.id)}
                              className="h-11 px-5 rounded-xl bg-white/[0.10] hover:bg-white/[0.16] backdrop-blur border border-white/15 text-xs font-semibold text-white cursor-pointer transition-surface"
                            >
                              Learn More
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleFavorite(activeHero.game.id)}
                              aria-pressed={activeHero.game.isFavorite}
                              className={`h-11 px-4 rounded-xl backdrop-blur border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-surface ${
                                activeHero.game.isFavorite
                                  ? 'bg-accent/20 border-accent text-accent'
                                  : 'bg-black/40 hover:bg-black/60 border-white/15 text-white'
                              }`}
                            >
                              <Heart className={`w-4 h-4 ${activeHero.game.isFavorite ? 'fill-current' : ''}`} />
                              {activeHero.game.isFavorite ? 'In Wishlist' : 'Add to Wishlist'}
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div
                          className="absolute inset-0"
                          style={{
                            background: `radial-gradient(85% 95% at 80% 20%, rgba(255, 106, 19, 0.28), ${activeHero.item.accentFrom} 55%, ${activeHero.item.accentTo})`,
                          }}
                        />
                        <Icon3D
                          kind={activeHero.item.id === 'iron-meridian' ? 'rocket' : activeHero.item.id === 'ashfall-convoy' ? 'target' : 'bolt'}
                          className="hidden sm:block absolute right-14 top-1/2 -translate-y-1/2 w-52 h-auto opacity-90 pointer-events-none"
                        />
                        <div className="relative p-8 max-w-xl space-y-4">
                          <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 backdrop-blur text-cream text-[11px] font-semibold uppercase tracking-[0.08em]">
                            {activeHero.item.badge} · {activeHero.item.windowLabel}
                          </span>
                          <h1 className="font-display text-5xl sm:text-[56px] text-white leading-[0.98]">
                            {activeHero.item.title}
                          </h1>
                          <p className="text-sm text-slate-200 leading-relaxed">{activeHero.item.tagline}</p>
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => addToast(`${activeHero.item.title} releases ${activeHero.item.windowLabel}. We'll notify you on launch.`, 'info')}
                              className="btn-caps h-11 px-6 rounded-xl bg-white hover:bg-slate-100 text-[#101014] cursor-pointer transition-surface"
                            >
                              Notify Me
                            </button>
                            {activeHero.item.tags.map((tag) => (
                              <span key={tag} className="px-3 py-1 rounded-full bg-black/35 border border-white/10 text-xs text-slate-200">
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Epic Right-Hand Vertical Hero Selector Rail */}
                  <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible no-scrollbar">
                    {heroEntries.map((entry, idx) => {
                      const active = idx === safeHeroIdx;
                      const key = entry.kind === 'game' ? entry.game.id : entry.item.id;
                      const title = entry.kind === 'game' ? entry.game.title : entry.item.title;
                      const cover = entry.kind === 'game' ? entry.game.coverImage : '';
                      const sub = entry.kind === 'game' ? (entry.game.price === 'FREE' ? 'Free Now' : `$${entry.game.price}`) : entry.item.badge;

                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setHeroIdx(idx);
                            setHeroTick((t) => t + 1);
                          }}
                          aria-pressed={active}
                          className={`relative overflow-hidden flex items-center gap-3 p-2.5 rounded-xl text-left transition-surface cursor-pointer min-w-[200px] lg:min-w-0 flex-1 border ${
                            active
                              ? 'bg-white/[0.10] border-white/20 text-white'
                              : 'bg-bg-card/60 border-transparent hover:bg-white/[0.06] text-slate-300'
                          }`}
                        >
                          {/* Animated progress sweep across the active Epic hero tile */}
                          {active && !heroPaused && (
                            <span
                              key={`${safeHeroIdx}-${heroTick}`}
                              aria-hidden="true"
                              className="absolute inset-y-0 left-0 bg-accent/15 pointer-events-none"
                              style={{
                                width: '100%',
                                transformOrigin: 'left',
                                animation: `epicHeroSweep ${HERO_INTERVAL_MS}ms linear forwards`,
                              }}
                            />
                          )}
                          <span className="relative z-10 w-11 h-14 rounded-lg overflow-hidden bg-[#18181E] border border-white/10 shrink-0 flex items-center justify-center">
                            {cover ? (
                              <img src={cover} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <Icon3D
                                kind={entry.kind === 'upcoming' && entry.item.id === 'iron-meridian' ? 'rocket' : 'controller'}
                                className="w-7 h-auto"
                              />
                            )}
                          </span>
                          <span className="relative z-10 min-w-0">
                            <span className="block text-xs font-semibold truncate">{title}</span>
                            <span className="block text-[11px] text-slate-400 truncate mt-0.5">{sub}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )
            )}

            {/* Discover Something New — Epic Portrait Carousel */}
            {games.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setStoreSubTab('browse')}
                    className="group inline-flex items-center gap-1.5 text-left cursor-pointer"
                  >
                    <h2 className="font-display text-3xl text-cream group-hover:text-white">Discover Something New</h2>
                    <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-accent transition-transform group-hover:translate-x-0.5" />
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollRow(-1)}
                      aria-label="Scroll games left"
                      className="w-8 h-8 rounded-full bg-bg-card border border-white/[0.08] hover:bg-white/[0.1] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-surface"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollRow(1)}
                      aria-label="Scroll games right"
                      className="w-8 h-8 rounded-full bg-bg-card border border-white/[0.08] hover:bg-white/[0.1] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-surface"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div ref={carouselRef} className="flex gap-5 overflow-x-auto pb-2 no-scrollbar">
                  {games.map((game) => (
                    <div key={game.id} className="w-[196px] shrink-0">
                      <EpicGameCard
                        game={game}
                        isOwned={currentUser.ownedGameIds.includes(game.id)}
                        inCart={cartIds.includes(game.id)}
                        onOpen={() => navigate('game-detail', game.id)}
                        onToggleWishlist={() => toggleFavorite(game.id)}
                        onAddToCart={() => addToCart(game.id)}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Epic Signature "Free Games" Spotlight Strip */}
            <section className="rounded-[22px] bg-bg-card border border-white/[0.07] p-6 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
                    <Gift className="w-5 h-5" strokeWidth={1.75} />
                  </span>
                  <div>
                    <h2 className="font-display text-2xl text-cream leading-none">Free Games</h2>
                    <p className="text-xs text-slate-400 mt-1">Claim directly to your OneEngine account and keep forever.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStoreSubTab('browse')}
                  className="h-9 px-4 rounded-lg border border-white/15 hover:bg-white/[0.07] text-xs font-semibold text-cream cursor-pointer transition-surface"
                >
                  View More
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {freeGames.slice(0, 2).map((g) => {
                  const owned = currentUser.ownedGameIds.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => navigate('game-detail', g.id)}
                      className="group text-left rounded-2xl overflow-hidden bg-[#141418] border border-white/[0.06] hover:border-accent/50 transition-surface cursor-pointer flex flex-col"
                    >
                      <div className="relative h-44 w-full overflow-hidden">
                        {g.coverImage ? (
                          <img src={g.coverImage} alt="" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
                        ) : (
                          <div className="w-full h-full bg-bg-panel flex items-center justify-center">
                            <Icon3D kind="controller" className="w-16 h-auto" />
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 py-1.5 bg-accent text-on-accent text-center text-[11px] font-extrabold uppercase tracking-[0.12em]">
                          {owned ? 'In Your Library' : 'Free Now'}
                        </div>
                      </div>
                      <div className="p-4 space-y-1">
                        <h3 className="text-sm font-bold text-cream truncate">{g.title}</h3>
                        <p className="text-xs text-slate-400">Free to claim · Verified Windows build</p>
                      </div>
                    </button>
                  );
                })}

                {UPCOMING_SHOWCASES.slice(0, Math.max(1, 3 - freeGames.slice(0, 2).length)).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => addToast(`${u.title} is ${u.windowLabel}.`, 'info')}
                    className="group text-left rounded-2xl overflow-hidden bg-[#141418] border border-white/[0.06] hover:border-white/20 transition-surface cursor-pointer flex flex-col"
                  >
                    <div
                      className="relative h-44 w-full overflow-hidden flex items-center justify-center"
                      style={{ background: `linear-gradient(145deg, ${u.accentFrom}, ${u.accentTo})` }}
                    >
                      <Icon3D kind={u.id === 'iron-meridian' ? 'rocket' : 'target'} className="w-20 h-auto opacity-85" />
                      <div className="absolute inset-x-0 bottom-0 py-1.5 bg-black/80 text-slate-200 text-center text-[11px] font-bold uppercase tracking-[0.12em]">
                        Coming Soon
                      </div>
                    </div>
                    <div className="p-4 space-y-1">
                      <h3 className="text-sm font-bold text-cream truncate">{u.title}</h3>
                      <p className="text-xs text-slate-400">{u.windowLabel} · {u.developer}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Epic 3-Column Lists (Top Played | Free & Featured | Coming Soon) */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Column 1: Top Played */}
              <div className="space-y-3 border-r-0 md:border-r md:border-white/[0.06] md:pr-5">
                <h3 className="font-display text-xl text-cream">Top Played</h3>
                <div className="space-y-2">
                  {topPlayed.map((g) => {
                    const owned = currentUser.ownedGameIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => navigate('game-detail', g.id)}
                        className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.05] text-left transition-surface cursor-pointer"
                      >
                        <span className="w-12 h-16 rounded-lg overflow-hidden bg-bg-card border border-white/10 shrink-0 flex items-center justify-center">
                          {g.coverImage ? <img src={g.coverImage} alt="" className="w-full h-full object-cover" /> : <Icon3D kind="controller" className="w-7 h-auto" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold text-cream truncate">{g.title}</span>
                          <span className="block text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {g.playHours > 0 ? `${g.playHours}h played` : owned ? 'In Library' : g.price === 'FREE' ? 'Free' : `$${g.price}`}
                          </span>
                        </span>
                        {owned && <Check className="w-3.5 h-3.5 text-success shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Column 2: Latest News */}
              <div className="space-y-3 border-r-0 md:border-r md:border-white/[0.06] md:pr-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl text-cream">Latest News</h3>
                  <button
                    type="button"
                    onClick={() => setStoreSubTab('news')}
                    className="text-[11px] text-accent hover:underline cursor-pointer"
                  >
                    All news
                  </button>
                </div>
                <div className="space-y-2">
                  {STORE_NEWS.slice(0, 3).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setStoreSubTab('news')}
                      className="w-full flex items-start gap-3 p-2.5 rounded-xl hover:bg-white/[0.05] text-left transition-surface cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-lg bg-accent/15 text-accent flex items-center justify-center shrink-0 mt-0.5">
                        <Newspaper className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-cream line-clamp-2 leading-snug">{n.title}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">{n.category} · {n.date}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Column 3: Upcoming Studio Releases */}
              <div className="space-y-3">
                <h3 className="font-display text-xl text-cream">Upcoming Releases</h3>
                <div className="space-y-2">
                  {UPCOMING_SHOWCASES.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => addToast(`${u.title} — ${u.windowLabel}`, 'info')}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.05] text-left transition-surface cursor-pointer"
                    >
                      <span
                        className="w-12 h-16 rounded-lg border border-white/10 shrink-0 flex items-center justify-center"
                        style={{ background: `linear-gradient(145deg, ${u.accentFrom}, ${u.accentTo})` }}
                      >
                        <Icon3D kind={u.id === 'iron-meridian' ? 'rocket' : u.id === 'ashfall-convoy' ? 'target' : 'bolt'} className="w-7 h-auto" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-cream truncate">{u.title}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">{u.windowLabel}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
