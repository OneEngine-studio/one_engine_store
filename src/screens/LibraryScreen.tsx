import React, { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import { Game } from '../types/store';
import {
  Search,
  Heart,
  LayoutGrid,
  Grid3X3,
  Columns,
  ArrowUpDown,
  List,
  FolderPlus,
  MoreHorizontal,
  FolderOpen,
  Wrench,
  ExternalLink,
  Terminal,
  Trash2,
  X,
  Check,
} from 'lucide-react';
import { Cartridge } from '../components/ui/Cartridge';
import { ComingSoon } from '../components/ui/ComingSoon';
import { Pill } from '../components/ui/Pill';
import { Shelf } from '../components/ui/Shelf';
import { GameTable } from '../components/ui/GameTable';
import { FocusCarousel } from '../components/ui/FocusCarousel';

type CardSize = 'compact' | 'standard' | 'hero';
const cartWidth: Record<CardSize, number> = { compact: 140, standard: 188, hero: 248 };
type SortOption = 'recent' | 'title' | 'hours' | 'size';

export const LibraryScreen: React.FC = () => {
  const {
    games,
    currentUser,
    libraryFilter,
    setLibraryFilter,
    launchGame,
    stopGame,
    runningGameId,
    launchingGameId,
    startDownload,
    gamesEnabled,
    toggleFavorite,
    navigate,
    downloads,
    collections,
    createCollection,
    deleteCollection,
    toggleGameInCollection,
    verifyGameFiles,
    openGameFolder,
    createGameShortcut,
    uninstallGame,
    setGameLaunchArgs,
  } = useStore();

  const filter = libraryFilter;
  const setFilter = setLibraryFilter;
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [menuGameId, setMenuGameId] = useState<string | null>(null);
  const [launchModalGame, setLaunchModalGame] = useState<Game | null>(null);
  const [launchArgsDraft, setLaunchArgsDraft] = useState('');
  const [cardSize, setCardSize] = useState<CardSize>('standard');
  const [sortOption, setSortOption] = useState<SortOption>('recent');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'shelf' | 'table'>('shelf');

  useEffect(() => {
    if (!menuGameId && !launchModalGame) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuGameId(null);
        setLaunchModalGame(null);
      }
    };
    const onClick = () => setMenuGameId(null);
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('click', onClick);
    };
  }, [menuGameId, launchModalGame]);

  const ownedGames = games.filter((g) => currentUser.ownedGameIds.includes(g.id));
  const activeCollection = collections.find((c) => c.id === selectedCollectionId) ?? null;

  // Filter
  const filteredGames = ownedGames.filter((g) => {
    if (activeCollection && !activeCollection.gameIds.includes(g.id)) return false;
    if (filter === 'INSTALLED' && !g.installed) return false;
    if (filter === 'FAVORITES' && !g.isFavorite) return false;
    if (search && !g.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  // Sort
  const sortedGames = [...filteredGames].sort((a, b) => {
    if (sortOption === 'title') return a.title.localeCompare(b.title);
    if (sortOption === 'hours') return (b.playHours || 0) - (a.playHours || 0);
    if (sortOption === 'size') return (b.installSizeGb || 0) - (a.installSizeGb || 0);
    // Recently played: newest lastPlayed timestamp first, then installed, then play time
    const ta = a.lastPlayed ? Date.parse(a.lastPlayed) || 0 : 0;
    const tb = b.lastPlayed ? Date.parse(b.lastPlayed) || 0 : 0;
    if (tb !== ta) return tb - ta;
    if (a.installed !== b.installed) return a.installed ? -1 : 1;
    return (b.playHours || 0) - (a.playHours || 0);
  });

  if (!gamesEnabled) {
    return (
      <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
        <div>
          <h1 className="font-display text-5xl text-cream">Library</h1>
          <p className="text-xs text-slate-400 mt-1">Your games, installs and favourites</p>
        </div>
        <ComingSoon title="Game library arrives in a later update" icon="controller">
          Your account is ready. Adding games to your library, installing and playing them are not part of this version yet.
        </ComingSoon>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl text-cream">
            Library
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {ownedGames.length} {ownedGames.length === 1 ? 'game' : 'games'} in your account · {ownedGames.filter((g) => g.installed).length} installed
          </p>
        </div>

        {/* Filter Pills */}
        <div role="tablist" aria-label="Filter library" className="flex flex-wrap gap-2 self-start sm:self-auto">
          {[
            { id: 'ALL', label: `All (${ownedGames.length})` },
            { id: 'INSTALLED', label: `Installed (${ownedGames.filter((g) => g.installed).length})` },
            { id: 'FAVORITES', label: `Favorites (${ownedGames.filter((g) => g.isFavorite).length})` },
          ].map((pill) => (
            <Pill key={pill.id} role="tab" active={filter === pill.id} onClick={() => setFilter(pill.id as typeof filter)}>
              {pill.label}
            </Pill>
          ))}
        </div>
      </div>

      {/* Epic-style Custom Collections bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCollectionId(null)}
          className={`h-8 px-3.5 rounded-full text-xs font-medium transition-surface cursor-pointer ${
            selectedCollectionId === null
              ? 'bg-white/[0.12] text-white'
              : 'bg-white/[0.04] text-slate-400 hover:text-cream hover:bg-white/[0.08]'
          }`}
        >
          All Collections
        </button>
        {collections.map((col) => (
          <div
            key={col.id}
            className={`inline-flex items-center rounded-full border transition-surface ${
              selectedCollectionId === col.id
                ? 'bg-accent/15 border-accent/50 text-accent'
                : 'bg-white/[0.04] border-white/[0.06] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            <button
              type="button"
              onClick={() => setSelectedCollectionId(col.id)}
              className="h-8 pl-3.5 pr-2 text-xs font-medium cursor-pointer"
            >
              {col.name} ({col.gameIds.filter((id) => ownedGames.some((g) => g.id === id)).length})
            </button>
            <button
              type="button"
              onClick={() => {
                if (selectedCollectionId === col.id) setSelectedCollectionId(null);
                deleteCollection(col.id);
              }}
              aria-label={`Delete collection ${col.name}`}
              className="pr-2.5 pl-0.5 text-slate-500 hover:text-danger cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
        {showNewCollection ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newCollectionName.trim()) {
                createCollection(newCollectionName);
                setNewCollectionName('');
                setShowNewCollection(false);
              }
            }}
            className="inline-flex items-center gap-1.5"
          >
            <input
              type="text"
              autoFocus
              maxLength={32}
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="Collection name…"
              className="h-8 w-40 rounded-full bg-bg-app border border-accent px-3 text-xs text-cream outline-none select-text"
            />
            <button
              type="submit"
              className="h-8 px-3 rounded-full bg-accent text-on-accent text-xs font-bold cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setShowNewCollection(false)}
              className="h-8 w-8 rounded-full bg-white/[0.06] text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowNewCollection(true)}
            className="h-8 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-dashed border-white/15 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-surface cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-accent" />
            New Collection
          </button>
        )}
      </div>

      {/* Launch Options Modal */}
      {launchModalGame && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLaunchModalGame(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="win11-acrylic rounded-3xl p-6 w-full max-w-md shadow-modal space-y-4 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-accent" /> Launch options — {launchModalGame.title}
              </h3>
              <button
                type="button"
                onClick={() => setLaunchModalGame(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Optional command-line arguments passed to the game executable on launch (for example <code className="text-slate-200">-windowed -fps</code>).
            </p>
            <input
              type="text"
              autoFocus
              value={launchArgsDraft}
              onChange={(e) => setLaunchArgsDraft(e.target.value)}
              placeholder="-windowed"
              className="w-full rounded-xl bg-bg-app border border-white/[0.1] focus:border-accent px-3.5 py-2.5 text-xs font-mono text-cream outline-none select-text"
            />
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setGameLaunchArgs(launchModalGame.id, launchArgsDraft);
                  setLaunchModalGame(null);
                }}
                className="flex-1 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-on-accent font-bold text-xs cursor-pointer"
              >
                Save options
              </button>
              <button
                type="button"
                onClick={() => setLaunchModalGame(null)}
                className="flex-1 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 font-medium text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Control Toolbar: search, sort, and size toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 pb-1 border-b border-white/[0.06]">
        {/* Search input */}
        <div className="relative flex-1 max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Search your library"
            placeholder="Search your library…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white/[0.04] border border-white/[0.08] focus:border-accent rounded-full pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-surface select-text"
          />
        </div>

        <div className="flex items-center gap-3">
          {/* Sort dropdown */}
          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.08] rounded-full px-3 py-1 text-xs text-slate-300">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              aria-label="Sort library"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
              className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="recent" className="bg-bg-panel text-slate-200">Recently played</option>
              <option value="title" className="bg-bg-panel text-slate-200">Alphabetical</option>
              <option value="hours" className="bg-bg-panel text-slate-200">Play time</option>
              <option value="size" className="bg-bg-panel text-slate-200">Storage size</option>
            </select>
          </div>

          {/* Shelf or table */}
          <div role="group" aria-label="Library view" className="flex items-center p-0.5 bg-white/[0.04] border border-white/[0.08] rounded-full">
            <button
              type="button"
              onClick={() => setView('shelf')}
              aria-pressed={view === 'shelf'}
              aria-label="Shelf view"
              className={`p-1.5 rounded-full transition-surface cursor-pointer ${
                view === 'shelf' ? 'bg-accent text-on-accent' : 'text-slate-400 hover:text-white'
              }`}
              title="Shelf view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              aria-pressed={view === 'table'}
              aria-label="Table view"
              className={`p-1.5 rounded-full transition-surface cursor-pointer ${
                view === 'table' ? 'bg-accent text-on-accent' : 'text-slate-400 hover:text-white'
              }`}
              title="Table view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Size toggle */}
          <div className={`items-center p-0.5 bg-white/[0.04] border border-white/[0.08] rounded-full ${view === 'shelf' ? 'flex' : 'hidden'}`}>
            <button
              type="button"
              onClick={() => setCardSize('compact')}
              aria-label="Compact cards"
              className={`p-1.5 rounded-full transition-surface cursor-pointer ${
                cardSize === 'compact' ? 'bg-white/[0.14] text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Compact cards"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCardSize('standard')}
              aria-label="Standard cards"
              className={`p-1.5 rounded-full transition-surface cursor-pointer ${
                cardSize === 'standard' ? 'bg-white/[0.14] text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Standard cards"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCardSize('hero')}
              aria-label="Hero cards"
              className={`p-1.5 rounded-full transition-surface cursor-pointer ${
                cardSize === 'hero' ? 'bg-white/[0.14] text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Hero cards"
            >
              <Columns className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Pick up where you left off */}
      {sortedGames.length > 1 && (
        <section className="space-y-4">
          <h2 className="font-display text-3xl text-cream">Pick up where you left off</h2>
          <FocusCarousel
            games={sortedGames.slice(0, 8)}
            running={runningGameId}
            actionsDisabled={!gamesEnabled}
            captionFor={(g) => (g.playHours ? `${g.playHours}h played` : g.installed ? 'Never played' : 'Not installed')}
            actionLabel={(g) => (runningGameId === g.id ? 'Stop' : g.installed && !g.updateAvailable ? 'Play' : g.installed ? 'Update' : 'Install')}
            onOpen={(g) => navigate('game-detail', g.id)}
            onAction={(g) => {
              if (runningGameId === g.id) stopGame(g.id);
              else if (g.installed && !g.updateAvailable) launchGame(g.id);
              else startDownload(g.id);
            }}
          />
        </section>
      )}

      {/* Shelf of cartridges */}
      {sortedGames.length === 0 ? (
        <div className="p-12 text-center rounded-card bg-white/[0.02] border border-dashed border-white/[0.12] space-y-3">
          <p className="font-display text-lg text-cream">Nothing here yet</p>
          <p className="text-xs text-slate-500">Adjust your filters, or browse the store to find your next game.</p>
          <button
            type="button"
            onClick={() => navigate('store')}
            className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs transition-surface cursor-pointer"
          >
            Explore store
          </button>
        </div>
      ) : view === 'table' ? (
        <GameTable games={sortedGames} onOpen={(g) => navigate('game-detail', g.id)} />
      ) : (
        <Shelf
          items={sortedGames}
          itemWidth={cartWidth[cardSize]}
          keyOf={(g) => g.id}
          render={(game: Game) => {
            const activeDownload = downloads.find(
              (d) => d.gameId === game.id && d.status === 'DOWNLOADING'
            );
            return (
              <div className="relative">
                <Cartridge
                  game={game}
                  actionsDisabled={!gamesEnabled}
                  size={cardSize}
                  running={runningGameId === game.id}
                  progress={activeDownload?.progress}
                  caption={
                    launchingGameId === game.id
                      ? 'Starting…'
                      : game.playHours
                      ? `${game.playHours}h played`
                      : game.installed
                      ? 'Never played'
                      : 'Not installed'
                  }
                  onOpen={() => navigate('game-detail', game.id)}
                  onPlay={() => launchGame(game.id)}
                  onStop={() => stopGame(game.id)}
                  onInstall={() => startDownload(game.id)}
                />
                <button
                  type="button"
                  onClick={() => toggleFavorite(game.id)}
                  aria-pressed={game.isFavorite}
                  aria-label={game.isFavorite ? `Remove ${game.title} from favorites` : `Add ${game.title} to favorites`}
                  className={`absolute -top-2 -right-2 z-20 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shadow-md transition-surface ${
                    game.isFavorite ? 'bg-accent text-on-accent' : 'bg-bg-card text-slate-300 hover:text-white border border-white/15'
                  }`}
                  title={game.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                >
                  <Heart className={`w-3.5 h-3.5 ${game.isFavorite ? 'fill-current' : ''}`} />
                </button>

                {/* Epic "..." Manage Menu */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuGameId((prev) => (prev === game.id ? null : game.id));
                  }}
                  aria-label={`Manage ${game.title}`}
                  title="Manage game"
                  className="absolute -top-2 left-2 z-20 w-7 h-7 rounded-full bg-bg-card/95 border border-white/15 text-slate-300 hover:text-white hover:border-white/30 flex items-center justify-center shadow-md cursor-pointer transition-surface"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>

                {menuGameId === game.id && (
                  <div
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-6 left-0 z-40 w-52 win11-popover p-1.5 space-y-0.5 text-xs animate-modal-in"
                  >
                    {game.installed && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGameId(null);
                            void verifyGameFiles(game.id);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Wrench className="w-3.5 h-3.5 text-slate-400" /> Verify files
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGameId(null);
                            void openGameFolder(game.id);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-slate-400" /> Open install folder
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGameId(null);
                            void createGameShortcut(game.id);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400" /> Create desktop shortcut
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGameId(null);
                            setLaunchArgsDraft(game.launchArgs ?? '');
                            setLaunchModalGame(game);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Terminal className="w-3.5 h-3.5 text-slate-400" /> Launch options
                        </button>
                      </>
                    )}
                    {collections.length > 0 && (
                      <div className="pt-1 mt-1 border-t border-white/[0.07]">
                        <span className="px-2.5 py-1 block text-[10px] uppercase tracking-wider text-slate-500">
                          Collections
                        </span>
                        {collections.map((col) => {
                          const inCol = col.gameIds.includes(game.id);
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => toggleGameInCollection(col.id, game.id)}
                              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                            >
                              <span className="truncate">{col.name}</span>
                              {inCol && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {game.installed && (
                      <div className="pt-1 mt-1 border-t border-white/[0.07]">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGameId(null);
                            void uninstallGame(game.id);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-danger hover:bg-danger/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Uninstall
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}
    </div>
  );
};
