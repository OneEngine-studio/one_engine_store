import React, { useEffect, useRef } from 'react';
import { StoreProvider, useStore } from './store/useStore';
import { WindowFrame } from './components/WindowFrame';
import { Sidebar } from './components/Sidebar';
import { AuthModal } from './components/AuthModal';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ToastContainer';
import { StoreScreen } from './screens/StoreScreen';
import { GameDetailScreen } from './screens/GameDetailScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { DownloadsScreen } from './screens/DownloadsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ActivityScreen } from './screens/ActivityScreen';
import { CommunityScreen } from './screens/CommunityScreen';
import { BottomDock } from './components/BottomDock';
import { WalletScreen } from './screens/WalletScreen';
import { PublishScreen } from './screens/PublishScreen';
import { WishlistScreen } from './screens/WishlistScreen';
import { CartScreen } from './screens/CartScreen';
import { GAME_AMBIENT_COLORS, DEFAULT_AMBIENT } from './lib/ambientColor';

const MainViewport: React.FC = () => {
  const {
    activeTab,
    selectedGameId,
    setCommandPaletteOpen,
    goBack,
    goForward,
    canGoBack,
    canGoForward,
    isAuthModalOpen,
    closeAuthModal,
    isCommandPaletteOpen,
    isWindowMaximized,
  } = useStore();

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // Only the first screen of the session gets the staggered entrance; once the player navigates, screens just fade.
  const screenKey = activeTab + (activeTab === 'game-detail' ? `-${selectedGameId}` : '');
  const firstScreenKeyRef = useRef(screenKey);
  const navigatedRef = useRef(false);
  if (screenKey !== firstScreenKeyRef.current) navigatedRef.current = true;
  const firstScreen = !navigatedRef.current;
  const scrollMapRef = useRef<Record<string, number>>({});

  // Dynamic ambient tint extraction based on active screen & selected game art
  const ambient =
    activeTab === 'game-detail' && selectedGameId && GAME_AMBIENT_COLORS[selectedGameId]
      ? GAME_AMBIENT_COLORS[selectedGameId]
      : DEFAULT_AMBIENT[activeTab as keyof typeof DEFAULT_AMBIENT] || DEFAULT_AMBIENT.store;

  // Restore & save scroll per route
  const handleScroll = () => {
    if (scrollContainerRef.current) {
      scrollMapRef.current[activeTab] = scrollContainerRef.current.scrollTop;
    }
  };

  useEffect(() => {
    if (scrollContainerRef.current) {
      const saved = scrollMapRef.current[activeTab] || 0;
      scrollContainerRef.current.scrollTop = saved;
    }
  }, [activeTab, selectedGameId]);

  // Global keyboard shortcuts (Ctrl+K, /, Alt+Left/Right, Esc)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!isCommandPaletteOpen);
      } else if (e.key === '/' && !typing && !isAuthModalOpen && !isCommandPaletteOpen) {
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if (e.altKey && e.key === 'ArrowLeft' && !typing && !isAuthModalOpen && !isCommandPaletteOpen) {
        if (canGoBack) {
          e.preventDefault();
          goBack();
        }
      } else if (e.altKey && e.key === 'ArrowRight' && !typing && !isAuthModalOpen && !isCommandPaletteOpen) {
        if (canGoForward) {
          e.preventDefault();
          goForward();
        }
      } else if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (isCommandPaletteOpen) {
          e.preventDefault();
          setCommandPaletteOpen(false);
        } else if (isAuthModalOpen) {
          e.preventDefault();
          closeAuthModal();
        } else if (canGoBack) {
          e.preventDefault();
          goBack();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    setCommandPaletteOpen,
    isAuthModalOpen,
    isCommandPaletteOpen,
    closeAuthModal,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
  ]);

  const renderActiveScreen = () => {
    switch (activeTab) {
      case 'store':
        return <StoreScreen />;
      case 'game-detail':
        return <GameDetailScreen />;
      case 'library':
        return <LibraryScreen />;
      case 'wishlist':
        return <WishlistScreen />;
      case 'cart':
        return <CartScreen />;
      case 'downloads':
        return <DownloadsScreen />;
      case 'publish':
        return <PublishScreen />;
      case 'wallet':
        return <WalletScreen />;
      case 'community':
        return <CommunityScreen />;
      case 'activity':
        return <ActivityScreen />;
      case 'settings':
        return <SettingsScreen />;
      default:
        return <StoreScreen />;
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-bg-app text-slate-100 overflow-hidden font-sans select-none relative">
      {/* Title bar */}
      <WindowFrame />

      {/* Main shell: slim rail on left, floating rounded panel on right */}
      <div className={`flex-1 flex overflow-hidden pl-1 gap-2 min-h-0 relative z-10 ${isWindowMaximized ? 'pr-2 pb-2' : 'pr-3 pb-3'}`}>
        {/* Navigation rail */}
        <Sidebar />

        {/* Floating single content panel */}
        <main
          className={`app-panel-in flex-1 flex flex-col overflow-hidden relative bg-bg-panel border border-white/[0.06] shadow-panel transition-[colors,border-radius] duration-300 ${
            isWindowMaximized ? 'rounded-[22px]' : 'rounded-panel'
          }`}
          style={
            {
              '--ambient-spot': ambient.spot,
              '--ambient-tint': ambient.tint,
            } as React.CSSProperties
          }
        >
          {/* Functional ambient tint derived from current artwork */}
          <div className="absolute inset-0 blueprint-grid z-0" />
          <div className="absolute inset-x-0 top-0 h-96 panel-ambient-glow transition-opacity duration-700 pointer-events-none z-0" />

          {/* Scrollable content container inside the panel */}
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden relative z-10 custom-scroll min-h-0"
          >
            <div key={screenKey} className={`flex-1 flex flex-col min-h-full animate-screen-in${firstScreen ? ' stagger-blocks' : ''}`}>
              {renderActiveScreen()}
            </div>
          </div>
        </main>
      </div>

      {/* Persistent floating bottom dock (active when game runs or download exists) */}
      <BottomDock />

      {/* Modals & overlays */}
      <AuthModal />
      <CommandPalette />
      <ToastContainer />
    </div>
  );
};

export function App() {
  return (
    <StoreProvider>
      <MainViewport />
    </StoreProvider>
  );
}

export default App;
