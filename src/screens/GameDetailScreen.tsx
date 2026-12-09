import React, { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import {
  Play,
  Download,
  Square,
  Heart,
  Share2,
  HardDrive,
  ShoppingCart,
  Check,
  ArrowLeft,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Cpu,
  Monitor,
  Wrench,
  FolderOpen,
  ExternalLink,
  Newspaper,
} from 'lucide-react';
import { NumberTicker } from '../components/ui/NumberTicker';
import { ComingSoon } from '../components/ui/ComingSoon';
import { Icon3D, type Icon3DKind } from '../components/ui/Icon3D';
import { GameAchievements } from '../components/GameAchievements';
import { platformApi } from '../lib/platformApi';
import { STORE_NEWS } from '../lib/storeShowcase';

/** "42 min" under an hour, "3.5 h" after. */
const formatPlayTime = (seconds: number): string =>
  seconds < 3600 ? `${Math.max(1, Math.round(seconds / 60))} min` : `${+(seconds / 3600).toFixed(1)} h`;

/** Which 3D icon stands in for a game that has no artwork yet. */
const artFor = (words: string[]): Icon3DKind => {
  const t = words.join(' ').toLowerCase();
  if (/strategy|tactic|management/.test(t)) return 'target';
  if (/puzzle|cozy|casual/.test(t)) return 'puzzle';
  if (/simulation|builder|sandbox/.test(t)) return 'gear';
  if (/co-op|multiplayer|online/.test(t)) return 'user';
  if (/action|shooter|fps|survival/.test(t)) return 'rocket';
  return 'controller';
};

export const GameDetailScreen: React.FC = () => {
  const {
    selectedGameId,
    games,
    goBack,
    launchGame,
    stopGame,
    runningGameId,
    launchingGameId,
    startDownload,
    toggleFavorite,
    uninstallGame,
    verifyGameFiles,
    openGameFolder,
    createGameShortcut,
    purchaseGame,
    cartIds,
    addToCart,
    gamesEnabled,
    currentUser,
    downloads,
    addToast,
    navigate,
  } = useStore();

  const game = games.find((g) => g.id === selectedGameId) || games[0];
  const [bannerFailed, setBannerFailed] = useState(false);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [detailTab, setDetailTab] = useState<'overview' | 'requirements' | 'patch-notes' | 'security'>('overview');
  // play time the game's own server counted (all PCs); the launcher's own count only covers this PC
  const [serverSeconds, setServerSeconds] = useState(0);
  const gameId = game?.id ?? '';
  const signedInOwner = gamesEnabled && !!currentUser.id && currentUser.ownedGameIds.includes(gameId);

  useEffect(() => {
    setServerSeconds(0);
    if (!signedInOwner) return;
    let live = true;
    platformApi
      .playtime()
      .then((items) => live && setServerSeconds(items.find((p) => p.productId === gameId)?.totalSeconds ?? 0))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [gameId, signedInOwner, runningGameId]);

  if (!game) {
    return (
      <div className="p-8 max-w-7xl mx-auto w-full">
        <button
          onClick={goBack}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-xs text-slate-300 hover:text-white transition-surface cursor-default"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="mt-8">
          <ComingSoon title="This game isn't available" icon="controller" badge={null}>
            It may have been removed from the store, or the service could not be reached. Go back and try again in a moment.
          </ComingSoon>
        </div>
      </div>
    );
  }

  const isOwned = currentUser.ownedGameIds.includes(game.id);
  const isInstalled = game.installed;
  const isRunning = runningGameId === game.id;
  const isLaunching = launchingGameId === game.id;

  const currentDownload = downloads.find((d) => d.gameId === game.id);
  const isDownloading =
    currentDownload &&
    (currentDownload.status === 'DOWNLOADING' || currentDownload.status === 'VERIFYING' || currentDownload.status === 'EXTRACTING');

  const effectivePrice =
    typeof game.price === 'number'
      ? game.discountPercent
        ? +(game.price * (1 - game.discountPercent / 100)).toFixed(2)
        : game.price
      : game.price;

  // Single primary CTA driven by state
  const renderPrimaryAction = () => {
    if (!gamesEnabled) {
      return (
        <div className="space-y-2">
          <button
            disabled
            className="w-full h-12 flex items-center justify-center gap-2 bg-white/[0.06] border border-white/[0.09] text-slate-300 font-semibold text-sm rounded-xl cursor-default"
          >
            <span>Coming soon</span>
          </button>
          <p className="text-xs text-slate-400 text-center leading-snug">
            Downloads and play arrive in a later update.
          </p>
        </div>
      );
    }
    if (isRunning) {
      return (
        <div className="flex items-center gap-2 w-full">
          <div className="flex-1 flex items-center justify-center gap-2 h-12 bg-success/15 border border-success/35 text-success font-semibold text-sm rounded-full">
            <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
            <span>Playing</span>
          </div>
          <button
            type="button"
            onClick={() => stopGame(game.id)}
            aria-label="Stop running game"
            className="w-12 h-12 flex items-center justify-center bg-danger/20 hover:bg-danger/30 border border-danger/40 text-danger rounded-full transition-surface cursor-pointer"
            title="Stop process"
          >
            <Square className="w-4 h-4 fill-current" />
          </button>
        </div>
      );
    }

    if (isLaunching) {
      return (
        <button
          disabled
          className="w-full h-12 flex items-center justify-center gap-2 bg-warning/20 border border-warning/35 text-warning font-semibold text-sm rounded-full animate-pulse cursor-default"
        >
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>Starting…</span>
        </button>
      );
    }

    if (isDownloading) {
      return (
        <button
          type="button"
          onClick={() => navigate('downloads')}
          className="w-full h-12 flex items-center justify-center gap-2 bg-accent/20 hover:bg-accent/30 border border-accent/40 text-accent font-semibold text-sm rounded-full transition-surface cursor-pointer"
        >
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>
            {currentDownload.status === 'VERIFYING'
              ? 'Verifying…'
              : currentDownload.status === 'EXTRACTING'
                ? 'Unpacking…'
                : `Installing ${Math.round(currentDownload.progress)}%`}
          </span>
        </button>
      );
    }

    if (isOwned) {
      if (isInstalled && !game.updateAvailable) {
        return (
          <button
            type="button"
            onClick={() => launchGame(game.id)}
            className="btn-caps w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#FF8A3D] to-accent hover:from-[#FF9A55] hover:to-[#F2600E] text-on-accent shadow-glow transition-[filter,transform] active:scale-[0.98] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Play</span>
          </button>
        );
      }
      return (
        <button
          type="button"
          onClick={() => startDownload(game.id)}
          className="btn-caps w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#FF8A3D] to-accent hover:from-[#FF9A55] hover:to-[#F2600E] text-on-accent shadow-glow transition-[filter,transform] active:scale-[0.98] cursor-pointer"
        >
          <Download className="w-4 h-4" strokeWidth={2} />
          <span>{isInstalled ? 'Update' : currentDownload?.status === 'PAUSED' ? 'Resume install' : 'Install'}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => purchaseGame(game.id)}
        className="btn-caps w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#FF8A3D] to-accent hover:from-[#FF9A55] hover:to-[#F2600E] text-on-accent shadow-glow transition-[filter,transform] active:scale-[0.98] cursor-pointer"
      >
        <ShoppingCart className="w-4 h-4" strokeWidth={2} />
        <span>{typeof effectivePrice === 'number' ? `Buy for $${effectivePrice.toFixed(2)}` : 'Add to library'}</span>
      </button>
    );
  };

  const art = artFor(game.tags.concat(game.genre ?? ''));
  const hasBanner = !!(game.heroBanner || game.coverImage) && !bannerFailed;
  const bannerSrc = game.heroBanner || game.coverImage;
  const playSeconds = Math.max(serverSeconds, Math.round(game.playHours * 3600));
  const facts: Array<[string, React.ReactNode]> = [
    ...(game.developer ? [['Developer', game.developer] as [string, React.ReactNode]] : []),
    ...(game.installed ? [['Installed version', game.installedVersion || '—'] as [string, React.ReactNode]] : []),
    ...(game.installed
      ? [['Size on disk', <NumberTicker key="size" value={game.installSizeGb} decimalPlaces={1} suffix=" GB" />] as [string, React.ReactNode]]
      : []),
    ...(playSeconds > 0 ? [['Time played', formatPlayTime(playSeconds)] as [string, React.ReactNode]] : []),
  ];

  return (
    <div className="w-full pb-10">
      {/* Hero: the game's art across the full width, title and tags over it */}
      <section className="relative h-[380px] overflow-hidden">
        {hasBanner ? (
          <img src={bannerSrc} alt="" onError={() => setBannerFailed(true)} className="absolute inset-0 w-full h-full object-cover object-[70%_center]" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(70%_90%_at_75%_30%,rgba(255,138,61,0.35),#232A33_55%,#13171D)]">
            <Icon3D kind={art} className="absolute right-[36%] top-[42%] -translate-y-1/2 w-48 h-auto opacity-95" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#13171D] via-[#13171D]/55 to-transparent" />
        {/* Key art often carries its own logo or text on the left; keep that side dark so the title reads cleanly. */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#13171D] via-[#13171D]/75 to-transparent" />
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/45 to-transparent" />

        <div className="relative max-w-7xl mx-auto h-full px-8 pt-6 flex flex-col">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={goBack}
              className="flex items-center gap-2 h-9 px-3.5 rounded-full bg-black/45 backdrop-blur hover:bg-black/65 border border-white/10 text-xs text-white transition-surface cursor-pointer"
              title="Back (Esc)"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFavorite(game.id)}
                aria-pressed={!!game.isFavorite}
                aria-label={game.isFavorite ? 'Remove from wishlist' : 'Add to wishlist'}
                className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur border transition-surface cursor-pointer ${
                  game.isFavorite
                    ? 'bg-accent border-accent text-on-accent shadow-glow'
                    : 'bg-black/45 border-white/10 text-white hover:bg-black/65'
                }`}
                title={game.isFavorite ? 'Remove from wishlist' : 'Add to wishlist'}
              >
                <Heart className={`w-4 h-4 ${game.isFavorite ? 'fill-current' : ''}`} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => {
                  // The launcher registers no oneengine:// link handler yet, so share plain text that works anywhere.
                  navigator.clipboard.writeText(`${game.title} on OneEngine Store`).catch(() => {});
                  addToast(`Copied "${game.title} on OneEngine Store".`, 'success');
                }}
                className="w-10 h-10 rounded-full flex items-center justify-center bg-black/45 border border-white/10 backdrop-blur text-white hover:bg-black/65 transition-surface cursor-pointer"
                title="Copy game name to share"
                aria-label="Copy game name to share"
              >
                <Share2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          <div className="mt-auto pb-10 max-w-2xl">
            {game.discountPercent ? (
              <span className="inline-flex h-7 px-3 items-center rounded-full bg-accent text-on-accent text-xs font-bold shadow-glow">
                -{game.discountPercent}% this week
              </span>
            ) : null}
            <h1 className="mt-3 font-display text-[64px] leading-[0.92] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.45)] line-clamp-2">{game.title}</h1>
            {/* the subtitle is skipped when it would only repeat the About text */}
            {game.tagline && game.tagline.trim() !== (game.description || '').trim() && (
              <p className="mt-2 text-sm text-slate-200 leading-relaxed line-clamp-2">{game.tagline}</p>
            )}
            {game.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {game.tags.slice(0, 5).map((tag) => (
                  <span key={tag} className="h-8 px-3 inline-flex items-center rounded-full bg-black/35 backdrop-blur border border-white/10 text-xs text-slate-100 capitalize">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-8 -mt-6 relative flex flex-col lg:flex-row gap-8 items-start">
        {/* About, requirements, and achievements */}
        <div className="flex-1 min-w-0 w-full space-y-8 pt-6">
          {/* Segmented content tabs */}
          <div role="tablist" aria-label="Game details" className="inline-flex flex-wrap gap-1.5 p-1 rounded-full bg-bg-card border border-white/[0.06]">
            {(
              [
                ['overview', 'Overview'],
                ['requirements', 'System requirements'],
                ['patch-notes', 'Patch notes'],
                ['security', 'Security & integrity'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={detailTab === id}
                onClick={() => setDetailTab(id)}
                className={`h-9 px-4 rounded-full text-xs font-semibold transition-surface cursor-pointer ${
                  detailTab === id
                    ? 'bg-accent text-on-accent shadow-glow'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {detailTab === 'overview' && (
            <>
              <section className="space-y-3">
                <h2 className="font-display text-3xl text-cream">About this game</h2>
                <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                  {game.description || 'No description has been published for this game yet.'}
                </p>
              </section>

              {facts.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-display text-3xl text-cream">Details</h2>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {facts.map(([label, value]) => (
                      <div key={label} className="rounded-[18px] bg-bg-card border border-white/[0.06] p-4">
                        <dt className="label-caps text-slate-400">{label}</dt>
                        <dd className="mt-1 text-sm font-semibold text-cream tabular-nums flex items-center gap-1.5">
                          {label === 'Size on disk' && <HardDrive className="w-3.5 h-3.5 text-slate-400" />}
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {signedInOwner && <GameAchievements productId={game.id} userId={currentUser.id} />}
            </>
          )}

          {detailTab === 'requirements' && (
            <section className="space-y-4">
              <h2 className="font-display text-3xl text-cream">System requirements</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-[20px] bg-bg-card border border-white/[0.06] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cream">
                    <Monitor className="w-4 h-4 text-accent" /> Minimum (Windows 64-bit)
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">OS</dt>
                      <dd className="text-slate-200 text-right">Windows 10 64-bit</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">Processor</dt>
                      <dd className="text-slate-200 text-right">Quad-core x64 CPU</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">Memory</dt>
                      <dd className="text-slate-200 text-right">8 GB RAM</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">Graphics</dt>
                      <dd className="text-slate-200 text-right">DirectX 11 compatible GPU</dd>
                    </div>
                  </dl>
                </div>
                <div className="rounded-[20px] bg-bg-card border border-white/[0.06] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cream">
                    <Cpu className="w-4 h-4 text-accent" /> Recommended (Windows 64-bit)
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">OS</dt>
                      <dd className="text-slate-200 text-right">Windows 11 64-bit</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">Processor</dt>
                      <dd className="text-slate-200 text-right">6-core modern x64 CPU</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">Memory</dt>
                      <dd className="text-slate-200 text-right">16 GB RAM</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-white/[0.05] pt-2">
                      <dt className="text-slate-400">Storage</dt>
                      <dd className="text-slate-200 text-right">SSD recommended</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </section>
          )}

          {detailTab === 'patch-notes' && (
            <section className="space-y-4">
              <h2 className="font-display text-3xl text-cream">Patch notes & updates</h2>
              <div className="space-y-3">
                {STORE_NEWS.filter((n) => !n.relatedGameId || n.relatedGameId === game.id).map((note) => (
                  <div key={note.id} className="rounded-[20px] bg-bg-card border border-white/[0.06] p-5 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <Newspaper className="w-3.5 h-3.5 text-accent" />
                      <span className="font-semibold text-accent">{note.category}</span>
                      <span>·</span>
                      <span>{note.date}</span>
                    </div>
                    <h3 className="text-sm font-bold text-cream">{note.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{note.body[0]}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {detailTab === 'security' && (
            <section className="space-y-4">
              <h2 className="font-display text-3xl text-cream">Security & integrity</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-[20px] bg-bg-card border border-white/[0.06] p-5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cream">
                    <ShieldCheck className="w-4 h-4 text-success" /> SHA-256 verified installs
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Every build archive is verified against the publisher checksum before unpacking into a staging directory.
                    Corrupted or tampered archives are automatically discarded.
                  </p>
                </div>
                <div className="rounded-[20px] bg-bg-card border border-white/[0.06] p-5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cream">
                    <ShieldCheck className="w-4 h-4 text-accent" /> Single-use launch tickets
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    OneEngine issues a 60-second single-use launch pass each time you play. Your account password and refresh
                    token never leave the launcher process.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Purchase card: floats up over the hero */}
        <aside className="w-full lg:w-[360px] shrink-0 lg:-mt-24 lg:sticky lg:top-4 rounded-[26px] bg-[#0F1216] border border-white/[0.08] shadow-modal p-6 space-y-5">
          <div className="flex items-baseline justify-between">
            <span className="label-caps text-slate-400">{isOwned ? 'In your account' : 'Price'}</span>
            {isOwned ? (
              <span className="text-sm font-semibold text-success flex items-center gap-1.5">
                <Check className="w-4 h-4" /> In library
              </span>
            ) : typeof effectivePrice === 'number' ? (
              <span className="flex items-baseline gap-2">
                {game.discountPercent && typeof game.price === 'number' ? (
                  <span className="text-sm text-slate-500 line-through tabular-nums">${game.price.toFixed(2)}</span>
                ) : null}
                <span className="font-display text-3xl text-white tabular-nums">
                  <NumberTicker value={effectivePrice} decimalPlaces={2} prefix="$" />
                </span>
              </span>
            ) : (
              <span className="font-display text-2xl text-white">{effectivePrice}</span>
            )}
          </div>

          {renderPrimaryAction()}

          {/* Epic-style secondary stacked Cart + Wishlist actions */}
          {!isOwned && (
            <div className="space-y-2">
              {cartIds.includes(game.id) ? (
                <button
                  type="button"
                  onClick={() => navigate('cart')}
                  className="w-full h-11 rounded-xl bg-success/15 hover:bg-success/20 border border-success/40 text-success text-xs font-bold flex items-center justify-center gap-2 transition-surface cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>View in Cart</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => addToCart(game.id)}
                  className="w-full h-11 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 text-cream text-xs font-semibold flex items-center justify-center gap-2 transition-surface cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>Add to Cart</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleFavorite(game.id)}
                className={`w-full h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-surface cursor-pointer ${
                  game.isFavorite
                    ? 'bg-accent/15 border-accent/40 text-accent'
                    : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.09] text-slate-200'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${game.isFavorite ? 'fill-current' : ''}`} />
                <span>{game.isFavorite ? 'In Wishlist' : 'Add to Wishlist'}</span>
              </button>
            </div>
          )}

          {isInstalled && !isRunning && !isDownloading && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void verifyGameFiles(game.id)}
                  className="h-9 flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white text-xs font-medium transition-surface cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Verify</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openGameFolder(game.id)}
                  className="h-9 flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white text-xs font-medium transition-surface cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Files</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => void createGameShortcut(game.id)}
                className="w-full h-9 flex items-center justify-center gap-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white text-xs font-medium transition-surface cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Create desktop shortcut</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!confirmUninstall) {
                    setConfirmUninstall(true);
                    return;
                  }
                  setConfirmUninstall(false);
                  void uninstallGame(game.id);
                }}
                onBlur={() => setConfirmUninstall(false)}
                className={`w-full h-9 flex items-center justify-center gap-2 rounded-xl text-xs font-medium transition-surface cursor-pointer ${
                  confirmUninstall
                    ? 'bg-danger/20 border border-danger/40 text-danger'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmUninstall ? 'Click again to delete files' : 'Uninstall'}</span>
              </button>
            </div>
          )}

          <ul className="pt-4 border-t border-white/[0.06] space-y-2.5 text-xs text-slate-300">
            <li className="flex items-center gap-2.5"><Check className="w-3.5 h-3.5 text-accent" /> Checked against the publisher's checksum</li>
            <li className="flex items-center gap-2.5"><Check className="w-3.5 h-3.5 text-accent" /> Signs in with your OneEngine account</li>
            <li className="flex items-center gap-2.5"><Check className="w-3.5 h-3.5 text-accent" /> Your password never reaches the game</li>
          </ul>
        </aside>
      </div>
    </div>
  );
};
