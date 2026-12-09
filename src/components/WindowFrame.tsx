import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../store/useStore';
import {
  Minus,
  Square,
  Copy,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Bell,
  Heart,
  ShoppingCart,
  User,
  Settings,
  LogOut,
  BarChart3,
  ChevronDown,
} from 'lucide-react';
import { NotificationPopover } from './NotificationPopover';
import { UpdateButton } from './UpdateButton';
import { Kbd } from './ui/Kbd';

export const WindowFrame: React.FC = () => {
  const {
    currentUser,
    openAuthModal,
    logout,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    navigate,
    cartIds,
    isWindowMaximized,
    setCommandPaletteOpen,
    notifications,
    runningGameId,
    games,
    sessionElapsedSeconds,
    minimizeWindow,
    toggleMaximizeWindow,
    closeWindow,
  } = useStore();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isProfileOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [isProfileOpen]);

  const unreadNotifsCount = notifications.filter((n) => !n.read).length;
  const runningGame = games.find((g) => g.id === runningGameId);
  const wishlistCount = games.filter((g) => g.isFavorite).length;
  const cartCount = cartIds.filter((id) => !currentUser.ownedGameIds.includes(id)).length;

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <header
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      className="h-12 bg-bg-app flex items-center justify-between pl-3 pr-1.5 select-none z-40 shrink-0"
    >
      {/* Left: history nav */}
      <div
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        className="flex items-center gap-1.5 pl-1"
      >
        <button
          type="button"
          onClick={goBack}
          disabled={!canGoBack}
          aria-label="Go back"
          className={`w-7 h-7 flex items-center justify-center rounded-full transition-surface ${
            canGoBack
              ? 'text-slate-300 hover:text-white hover:bg-white/[0.08] active:bg-white/[0.12] cursor-pointer'
              : 'text-slate-600 cursor-not-allowed opacity-35'
          }`}
          title="Back (Alt+Left or Esc)"
        >
          <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={goForward}
          disabled={!canGoForward}
          aria-label="Go forward"
          className={`w-7 h-7 flex items-center justify-center rounded-full transition-surface ${
            canGoForward
              ? 'text-slate-300 hover:text-white hover:bg-white/[0.08] active:bg-white/[0.12] cursor-pointer'
              : 'text-slate-600 cursor-not-allowed opacity-35'
          }`}
          title="Forward (Alt+Right)"
        >
          <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Center: Epic-style global search trigger */}
      <div
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        className="flex-1 max-w-md mx-4 pointer-events-auto"
      >
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="Search store, library, and commands (Ctrl+K or /)"
          title="Search store (Ctrl+K or /)"
          className="w-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] hover:border-white/[0.18] rounded-full px-4 py-1.5 flex items-center justify-between text-xs text-slate-300 hover:text-white transition-surface cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
            <span className="truncate text-slate-400">Search store, games, or screens…</span>
          </div>
          <Kbd className="bg-white/[0.06] border-white/10 text-slate-300 rounded-full px-2 py-0.5 text-xs shrink-0">
            Ctrl K
          </Kbd>
        </button>
      </div>

      {/* Right: running pill + wishlist + cart + updates + notifications + profile dropdown + window controls */}
      <div
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        className="flex items-center gap-1.5 pointer-events-auto relative h-full"
      >
        {runningGame && (
          <button
            type="button"
            onClick={() => navigate('game-detail', runningGame.id)}
            className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-full bg-success/10 hover:bg-success/15 border border-success/25 text-success text-xs tabular-nums transition-surface cursor-pointer"
            title={`Playing ${runningGame.title}`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
            <span className="truncate max-w-[120px] font-medium">{runningGame.title}</span>
            <span className="text-slate-400 text-xs">({formatTimer(sessionElapsedSeconds)})</span>
          </button>
        )}

        <UpdateButton />

        {/* Wishlist quick button */}
        <button
          type="button"
          onClick={() => navigate('wishlist')}
          aria-label={`Wishlist (${wishlistCount})`}
          title="Wishlist"
          className="relative w-8 h-8 flex items-center justify-center text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] rounded-full transition-surface cursor-pointer"
        >
          <Heart className="w-3.5 h-3.5" strokeWidth={1.75} />
          {wishlistCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-white/20 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {wishlistCount}
            </span>
          )}
        </button>

        {/* Cart quick button */}
        <button
          type="button"
          onClick={() => navigate('cart')}
          aria-label={`Cart (${cartCount})`}
          title="Cart"
          className="relative w-8 h-8 flex items-center justify-center text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] rounded-full transition-surface cursor-pointer"
        >
          <ShoppingCart className="w-3.5 h-3.5" strokeWidth={1.75} />
          {cartCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-accent text-on-accent text-[10px] font-bold flex items-center justify-center tabular-nums">
              {cartCount}
            </span>
          )}
        </button>

        {/* Notification bell */}
        <div className="relative">
          <button
            ref={bellRef}
            type="button"
            onClick={() => {
              setIsProfileOpen(false);
              setIsNotifOpen((prev) => !prev);
            }}
            aria-label={unreadNotifsCount > 0 ? `Notifications (${unreadNotifsCount} unread)` : 'Notifications'}
            aria-expanded={isNotifOpen}
            className="w-8 h-8 flex items-center justify-center text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] rounded-full transition-surface cursor-pointer relative"
            title="Notifications"
          >
            <Bell className="w-3.5 h-3.5" strokeWidth={1.75} />
            {unreadNotifsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-accent ring-2 ring-bg-app" />
            )}
          </button>

          <NotificationPopover
            isOpen={isNotifOpen}
            onClose={() => setIsNotifOpen(false)}
            triggerRef={bellRef}
          />
        </div>

        {/* Profile dropdown or Sign in button */}
        {currentUser.id ? (
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setIsNotifOpen(false);
                setIsProfileOpen((p) => !p);
              }}
              aria-expanded={isProfileOpen}
              aria-label={`Account menu for ${currentUser.callsign}`}
              className="flex items-center gap-2 pl-1 pr-2.5 py-1 bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.09] rounded-full text-xs transition-surface cursor-pointer"
            >
              <div className="relative">
                <img
                  src={currentUser.avatarUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full border border-white/20 object-cover"
                />
                <span className="absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full bg-success ring-1 ring-bg-app" />
              </div>
              <span className="text-slate-200 font-medium hidden sm:inline max-w-[105px] truncate">{currentUser.callsign}</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {isProfileOpen && (
              <div
                role="menu"
                className="absolute top-11 right-0 w-56 win11-popover z-50 p-1.5 animate-modal-in"
              >
                <div className="px-3 py-2.5 border-b border-white/[0.07] mb-1">
                  <p className="text-xs font-semibold text-cream truncate">{currentUser.callsign}</p>
                  <p className="text-[11px] text-slate-400 truncate">{currentUser.email}</p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileOpen(false);
                    openAuthModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-200 hover:bg-white/[0.07] hover:text-white cursor-pointer transition-surface"
                >
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  Account & Pass
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileOpen(false);
                    navigate('activity');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-200 hover:bg-white/[0.07] hover:text-white cursor-pointer transition-surface"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-slate-400" />
                  Playtime & Activity
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileOpen(false);
                    navigate('settings');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-200 hover:bg-white/[0.07] hover:text-white cursor-pointer transition-surface"
                >
                  <Settings className="w-3.5 h-3.5 text-slate-400" />
                  Settings
                </button>
                <div className="my-1 border-t border-white/[0.07]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-danger hover:bg-danger/10 cursor-pointer transition-surface"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={openAuthModal}
            className="px-4 py-1.5 bg-accent hover:bg-accent-hover text-on-accent rounded-full text-xs font-bold shadow-sm transition-surface cursor-pointer active:scale-[0.97]"
            title="Sign in with Google or Email"
          >
            Sign in
          </button>
        )}

        {/* Windows 11 window controls */}
        <div className="flex items-center pl-2 ml-1 border-l border-white/[0.08] gap-0.5">
          <button
            type="button"
            onClick={minimizeWindow}
            aria-label="Minimize window"
            className="w-9 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-surface cursor-pointer"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={toggleMaximizeWindow}
            aria-label={isWindowMaximized ? 'Restore window' : 'Maximize window'}
            className="w-9 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-surface cursor-pointer"
            title={isWindowMaximized ? 'Restore' : 'Maximize'}
          >
            {isWindowMaximized ? (
              <Copy className="w-3 h-3 -scale-x-100" strokeWidth={1.75} />
            ) : (
              <Square className="w-3 h-3" strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            onClick={closeWindow}
            aria-label="Close window"
            className="w-9 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-danger rounded-lg transition-surface cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </header>
  );
};
