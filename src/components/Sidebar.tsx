import React, { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import {
  ShoppingBag,
  Gamepad2,
  Heart,
  ShoppingCart,
  Download,
  BarChart3,
  Settings,
  Coins,
  UploadCloud,
  Play,
  Square,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { NavigationTab, Game } from '../types/store';
import { publisherApi } from '../lib/publisherApi';

const MB = 1024 * 1024;

export const Sidebar: React.FC = () => {
  const {
    activeTab,
    navigate,
    downloads,
    runningGameId,
    games,
    cartIds,
    currentUser,
    openAuthModal,
    launchGame,
    stopGame,
    gamesEnabled,
    paymentsEnabled,
  } = useStore();

  const [collapsed, setCollapsed] = useState(false);
  const [canPublish, setCanPublish] = useState(false);

  useEffect(() => {
    let live = true;
    if (!currentUser.id) {
      setCanPublish(false);
      return;
    }
    void publisherApi.products().then((items) => live && setCanPublish(items.length > 0));
    return () => {
      live = false;
    };
  }, [currentUser.id]);

  const activeDownload = downloads.find(
    (d) => d.status === 'DOWNLOADING' || d.status === 'VERIFYING' || d.status === 'EXTRACTING'
  );
  const activeDownloadCount = downloads.filter(
    (d) => d.status === 'DOWNLOADING' || d.status === 'VERIFYING' || d.status === 'EXTRACTING'
  ).length;
  const ownedGames = games.filter((g) => currentUser.ownedGameIds.includes(g.id));
  const quickLaunchGames = ownedGames.filter((g) => g.installed).slice(0, 4);
  const wishlistCount = games.filter((g) => g.isFavorite).length;
  const cartCount = cartIds.filter((id) => !currentUser.ownedGameIds.includes(id)).length;

  const navItems: Array<{
    id: NavigationTab;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    badge?: number;
    highlightBadge?: boolean;
  }> = [
    { id: 'store', label: 'Store', icon: ShoppingBag },
    { id: 'library', label: 'Library', icon: Gamepad2, badge: ownedGames.length || undefined },
    { id: 'wishlist', label: 'Wishlist', icon: Heart, badge: wishlistCount || undefined },
    { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: cartCount || undefined, highlightBadge: cartCount > 0 },
    { id: 'activity', label: 'Activity', icon: BarChart3 },
    ...(paymentsEnabled ? [{ id: 'wallet' as NavigationTab, label: 'Coins', icon: Coins }] : []),
    ...(canPublish ? [{ id: 'publish' as NavigationTab, label: 'Publish', icon: UploadCloud }] : []),
  ];

  const current = activeTab === 'game-detail' ? 'store' : activeTab;

  return (
    <aside
      className={`rail-in shrink-0 z-30 h-full pl-1.5 pr-0.5 select-none transition-[width] duration-200 ease-out ${
        collapsed ? 'w-[76px]' : 'w-[228px]'
      }`}
    >
      <div className="h-full rounded-[22px] bg-bg-sidebar border border-white/[0.06] flex flex-col justify-between py-3.5 px-2.5 overflow-hidden">
        {/* Top section: brand + primary nav + quick launch */}
        <div className="flex flex-col gap-3 min-h-0 flex-1">
          {/* Brand row */}
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1.5'}`}>
            <button
              type="button"
              onClick={() => navigate('store')}
              aria-label="OneEngine Store home"
              className="flex items-center gap-2.5 rounded-xl py-1 px-1 hover:bg-white/[0.05] transition-surface cursor-pointer min-w-0"
            >
              <span className="flex items-center justify-center w-8 h-8 rounded-[10px] shrink-0 bg-gradient-to-br from-[#232A34] to-[#0D1015] ring-1 ring-white/15 shadow-sm">
                <svg viewBox="0 0 36 36" className="w-5 h-5" aria-hidden="true">
                  <path d="M8 9h6v18H8V14.5L5 16v-4.2L8 9z" fill="#F5F2EC" />
                  <path d="M17 9h13v4.5h-8v3.2h7v4.3h-7v1.5h8V27H17V9z" fill="#FF6A13" />
                </svg>
              </span>
              {!collapsed && (
                <span className="font-display text-lg tracking-[0.06em] text-cream truncate">
                  ONEENGINE
                </span>
              )}
            </button>
            {!collapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] transition-surface cursor-pointer shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="mx-auto w-9 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] transition-surface cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}

          {/* Primary Navigation */}
          <nav aria-label="Main" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === current;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  title={collapsed ? item.label : undefined}
                  className={`relative group flex items-center rounded-xl transition-surface cursor-pointer ${
                    collapsed ? 'justify-center h-10 w-10 mx-auto' : 'justify-between px-3 h-10 w-full'
                  } ${
                    isActive
                      ? 'bg-white/[0.10] text-white font-semibold'
                      : 'text-slate-400 hover:text-cream hover:bg-white/[0.05]'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent shadow-glow"
                    />
                  )}
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-accent' : 'text-slate-400 group-hover:text-cream'}`}
                      strokeWidth={isActive ? 2.1 : 1.75}
                    />
                    {!collapsed && <span className="text-[13px] truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge !== undefined && (
                    <span
                      className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums flex items-center justify-center ${
                        item.highlightBadge
                          ? 'bg-accent text-on-accent'
                          : 'bg-white/[0.08] text-slate-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {collapsed && item.badge !== undefined && item.highlightBadge && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-accent" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Launch installed games */}
          {!collapsed && quickLaunchGames.length > 0 && (
            <div className="pt-2 border-t border-white/[0.06] flex flex-col gap-1.5 min-h-0 overflow-y-auto no-scrollbar">
              <span className="px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                Quick Launch
              </span>
              {quickLaunchGames.map((game: Game) => {
                const isRunning = runningGameId === game.id;
                return (
                  <div
                    key={game.id}
                    className="group flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.05] transition-surface"
                  >
                    <button
                      type="button"
                      onClick={() => navigate('game-detail', game.id)}
                      className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <span className="relative w-7 h-7 rounded-lg overflow-hidden bg-bg-card border border-white/10 shrink-0 flex items-center justify-center">
                        {game.coverImage ? (
                          <img src={game.coverImage} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <Gamepad2 className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        {isRunning && (
                          <span className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-success led-pulse" />
                        )}
                      </span>
                      <span className="text-xs text-slate-300 group-hover:text-white truncate">{game.title}</span>
                    </button>
                    {gamesEnabled && (
                      <button
                        type="button"
                        onClick={() => (isRunning ? stopGame(game.id) : launchGame(game.id))}
                        aria-label={isRunning ? `Stop ${game.title}` : `Play ${game.title}`}
                        title={isRunning ? 'Stop' : 'Play'}
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-surface cursor-pointer ${
                          isRunning
                            ? 'bg-danger/20 text-danger hover:bg-danger/30'
                            : 'opacity-0 group-hover:opacity-100 bg-accent text-on-accent hover:bg-accent-hover'
                        }`}
                      >
                        {isRunning ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-3 h-3 fill-current ml-0.5" />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom section: Epic-style Pinned Downloads + Settings + Account */}
        <div className="pt-3 border-t border-white/[0.06] flex flex-col gap-1.5">
          {/* Pinned Downloads Widget */}
          <button
            type="button"
            onClick={() => navigate('downloads')}
            aria-label="Downloads"
            title={collapsed ? 'Downloads' : undefined}
            className={`relative rounded-xl transition-surface cursor-pointer ${
              collapsed ? 'h-10 w-10 mx-auto flex items-center justify-center' : 'w-full px-3 py-2.5 text-left'
            } ${
              activeTab === 'downloads'
                ? 'bg-white/[0.10] text-white'
                : activeDownload
                  ? 'bg-accent/10 border border-accent/30 hover:bg-accent/15 text-cream'
                  : 'text-slate-400 hover:text-cream hover:bg-white/[0.05]'
            }`}
          >
            {collapsed ? (
              <>
                <Download className={`w-[18px] h-[18px] ${activeDownload ? 'text-accent' : ''}`} strokeWidth={1.75} />
                {activeDownloadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[14px] h-3.5 px-1 rounded-full bg-accent text-on-accent text-[9px] font-bold flex items-center justify-center">
                    {activeDownloadCount}
                  </span>
                )}
              </>
            ) : activeDownload ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-cream truncate max-w-[115px]">{activeDownload.title}</span>
                  <span className="text-[11px] text-accent font-semibold tabular-nums">
                    {Math.round(activeDownload.progress)}%
                  </span>
                </div>
                <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${activeDownload.progress}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>
                    {activeDownload.status === 'VERIFYING'
                      ? 'Verifying…'
                      : activeDownload.status === 'EXTRACTING'
                        ? 'Installing…'
                        : `${(activeDownload.speedBps / MB).toFixed(1)} MB/s`}
                  </span>
                  <span>Downloads</span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-3">
                  <Download className="w-[18px] h-[18px]" strokeWidth={1.75} />
                  <span className="text-[13px] font-medium">Downloads</span>
                </span>
                <span className="text-[11px] text-slate-500">Idle</span>
              </div>
            )}
          </button>

          {/* Settings */}
          <button
            type="button"
            onClick={() => navigate('settings')}
            aria-label="Settings"
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            title={collapsed ? 'Settings' : undefined}
            className={`relative flex items-center rounded-xl transition-surface cursor-pointer ${
              collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-3 px-3 h-9 w-full'
            } ${
              activeTab === 'settings'
                ? 'bg-white/[0.10] text-white font-semibold'
                : 'text-slate-400 hover:text-cream hover:bg-white/[0.05]'
            }`}
          >
            <Settings className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'settings' ? 'text-accent' : ''}`} strokeWidth={1.75} />
            {!collapsed && <span className="text-[13px]">Settings</span>}
          </button>

          {/* Account row */}
          <button
            type="button"
            onClick={openAuthModal}
            aria-label={currentUser.id ? `Account: ${currentUser.callsign}` : 'Sign in to OneEngine Store'}
            title={collapsed ? (currentUser.id ? currentUser.callsign : 'Sign in') : undefined}
            className={`flex items-center rounded-xl transition-surface cursor-pointer ${
              collapsed
                ? 'justify-center h-10 w-10 mx-auto'
                : 'gap-2.5 px-2.5 py-2 w-full bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06]'
            }`}
          >
            <span className="relative w-7 h-7 rounded-full overflow-hidden shrink-0 border border-white/15 bg-bg-card">
              <img src={currentUser.avatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              <span
                className={`absolute bottom-0 right-0 w-2 h-2 rounded-full ring-2 ring-bg-sidebar ${
                  currentUser.id ? 'bg-success' : 'bg-slate-500'
                }`}
              />
            </span>
            {!collapsed && (
              <span className="min-w-0 text-left">
                <span className="block text-xs font-semibold text-cream truncate">
                  {currentUser.id ? currentUser.callsign : 'Sign in'}
                </span>
                <span className="block text-[11px] text-slate-400 truncate">
                  {currentUser.id ? (runningGameId ? 'In-game' : 'Online') : 'Google or Email'}
                </span>
              </span>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
};
