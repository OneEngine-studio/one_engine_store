import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  Game,
  DownloadItem,
  UserProfile,
  NavigationTab,
  AppSettings,
  Article,
  ClientNotification,
  ToastNotification
} from '../types/store';
import { INITIAL_GAMES, PRESET_USERS, INITIAL_ARTICLES, INITIAL_NOTIFICATIONS } from './data';
import { playSynthesizerSound } from './audio';
import { StoreContextType } from './types';
import { clampSpeed, computeDiscountedPrice, computeEtaSeconds, tickDownloadItem } from './downloadMath';
import { loadPersistedState, savePersistedState } from './persistence';
import * as windowControls from './windowControls';

const StoreContext = createContext<StoreContextType | null>(null);

const DEFAULT_SETTINGS: AppSettings = {
  launchOnStartup: true,
  downloadDirectory: 'C:\\OneEngine\\GameLibrary',
  primaryAccent: '#FF7A00',
  enableTactileAudio: true,
  hardwareAcceleration: true,
  devTelemetryMode: false,
  bandwidthThrottleMbps: 0,
};

const INITIAL_DOWNLOADS: DownloadItem[] = [
  {
    gameId: 'rust-protocol',
    title: 'RUST PROTOCOL: MECH DIVISION',
    coverImage: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?q=80&w=400&auto=format&fit=crop',
    progress: 68.4,
    downloadedGb: 32.8,
    totalGb: 48.0,
    speedMbps: 64.8,
    diskSpeedMbps: 112.4,
    status: 'DOWNLOADING',
    etaSeconds: 210,
  }
];

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const persisted = useRef(loadPersistedState()).current;

  const [activeTab, setActiveTab] = useState<NavigationTab>('store');
  const [selectedGameId, setSelectedGameId] = useState<string>('railbound');
  const [games, setGames] = useState<Game[]>(persisted.games ?? INITIAL_GAMES);
  const [downloads, setDownloads] = useState<DownloadItem[]>(persisted.downloads ?? INITIAL_DOWNLOADS);
  const [currentUser, setCurrentUser] = useState<UserProfile>(persisted.currentUser ?? PRESET_USERS.DEVELOPER);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [runningGameId, setRunningGameId] = useState<string | null>(null);
  const [launchingGameId, setLaunchingGameId] = useState<string | null>(null);
  const [sessionElapsedSeconds, setSessionElapsedSeconds] = useState<number>(0);
  const [isPausedAll, setIsPausedAll] = useState(false);

  const [speedTelemetryHistory, setSpeedTelemetryHistory] = useState<number[]>([
    42, 48, 55, 59, 64, 68, 62, 65, 71, 64, 66, 68, 65, 72, 65
  ]);

  const [articles, setArticles] = useState<Article[]>(INITIAL_ARTICLES);
  const [notifications, setNotifications] = useState<ClientNotification[]>(persisted.notifications ?? INITIAL_NOTIFICATIONS);
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  // Navigation History Stack
  const [history, setHistory] = useState<Array<{ tab: NavigationTab; gameId?: string }>>([
    { tab: 'store', gameId: 'railbound' }
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [settings, setSettings] = useState<AppSettings>(persisted.settings ?? DEFAULT_SETTINGS);

  // Persist user-owned state across restarts (best-effort)
  useEffect(() => {
    savePersistedState({ games, downloads, currentUser, settings, notifications });
  }, [games, downloads, currentUser, settings, notifications]);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Sound wrapper
  const triggerSound = (type: 'click' | 'launch' | 'hover' | 'alert' | 'purchase') => {
    playSynthesizerSound(type, settingsRef.current.enableTactileAudio);
  };

  const addToast = (message: string, type: 'info' | 'success' | 'warning' = 'info') => {
    const id = 'toast_' + crypto.randomUUID();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Keyboard shortcut listener for Command Palette (Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        // Close topmost overlay only (priority: CommandPalette > Article > AuthModal)
        setIsCommandPaletteOpen((prev) => {
          if (prev) return false; // close palette, stop propagation via early return
          // Not open — try closing article next
          setSelectedArticle((prevA) => {
            if (prevA) return null;
            // Not open — close auth modal
            setIsAuthModalOpen((prevM) => {
              if (prevM) return false;
              return prevM;
            });
            return prevA;
          });
          return prev;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Running game session timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (runningGameId) {
      timer = setInterval(() => {
        setSessionElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      setSessionElapsedSeconds(0);
    }
    return () => clearInterval(timer);
  }, [runningGameId]);

  // Live simulation tick for active downloads & speed telemetry
  useEffect(() => {
    const interval = setInterval(() => {
      setDownloads((prevDownloads) => {
        const activeDownload = prevDownloads.find((d) => d.status === 'DOWNLOADING');
        if (!activeDownload || isPausedAll) return prevDownloads;

        // Realistic bandwidth jitter around 64.8 MB/s
        const jitter = (Math.random() - 0.48) * 6;
        const currentSpeed = clampSpeed(64.8 + jitter);

        // Update telemetry graph
        setSpeedTelemetryHistory((prev) => [...prev.slice(1), currentSpeed]);

        let completedGameId: string | null = null;
        const next = prevDownloads.map((item) => {
          const ticked = tickDownloadItem(item, currentSpeed, isPausedAll);
          if (ticked.status === 'COMPLETED' && item.status !== 'COMPLETED') {
            completedGameId = item.gameId;
          }
          return ticked;
        });

        if (completedGameId) {
          const completedTitle = prevDownloads.find((d) => d.gameId === completedGameId)?.title ?? 'Game';
          setGames((gList) =>
            gList.map((g) =>
              g.id === completedGameId
                ? { ...g, installed: true, status: 'INSTALLED', downloadProgress: 100 }
                : g
            )
          );
          addToast(`Installation of ${completedTitle} complete and verified.`, 'success');
        }

        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isPausedAll]);

  const navigate = (tab: NavigationTab, gameId?: string) => {
    triggerSound('click');
    const targetGameId = gameId || selectedGameId;
    if (gameId) {
      setSelectedGameId(gameId);
    }
    setActiveTab(tab);

    // Push to history stack (truncate forward history if branched)
    setHistory((prev) => {
      const newHistory = prev.slice(0, historyIndex + 1);
      return [...newHistory, { tab, gameId: targetGameId }];
    });
    setHistoryIndex((prev) => prev + 1);
  };

  const goBack = () => {
    if (historyIndex > 0) {
      triggerSound('click');
      const prevEntry = history[historyIndex - 1];
      setHistoryIndex((prev) => prev - 1);
      setActiveTab(prevEntry.tab);
      // Always restore gameId for game-detail; fallback to first game if missing
      if (prevEntry.tab === 'game-detail') {
        setSelectedGameId(prevEntry.gameId ?? games[0]?.id ?? 'railbound');
      } else if (prevEntry.gameId) {
        setSelectedGameId(prevEntry.gameId);
      }
    }
  };

  const goForward = () => {
    if (historyIndex < history.length - 1) {
      triggerSound('click');
      const nextEntry = history[historyIndex + 1];
      setHistoryIndex((prev) => prev + 1);
      setActiveTab(nextEntry.tab);
      if (nextEntry.tab === 'game-detail') {
        setSelectedGameId(nextEntry.gameId ?? games[0]?.id ?? 'railbound');
      } else if (nextEntry.gameId) {
        setSelectedGameId(nextEntry.gameId);
      }
    }
  };

  const startDownload = (gameId: string) => {
    triggerSound('click');
    const target = games.find((g) => g.id === gameId);
    if (!target) return;

    setGames((prev) =>
      prev.map((g) => (g.id === gameId ? { ...g, status: 'DOWNLOADING', downloadProgress: 0 } : g))
    );

    setDownloads((prev) => {
      const existing = prev.find((d) => d.gameId === gameId);
      if (existing) {
        return prev.map((d) => (d.gameId === gameId ? { ...d, status: 'DOWNLOADING' } : d));
      }
      return [
        {
          gameId: target.id,
          title: target.title,
          coverImage: target.coverImage,
          progress: 0,
          downloadedGb: 0,
          totalGb: target.installSizeGb,
          speedMbps: 64.8,
          diskSpeedMbps: 112.4,
          status: 'DOWNLOADING',
          etaSeconds: computeEtaSeconds(target.installSizeGb, 64.8),
        },
        ...prev,
      ];
    });

    addToast(`Queued ${target.title} for download [${target.installSizeGb} GB].`, 'info');
  };

  const pauseDownload = (gameId: string) => {
    triggerSound('click');
    setDownloads((prev) =>
      prev.map((d) => (d.gameId === gameId ? { ...d, status: 'PAUSED', speedMbps: 0, diskSpeedMbps: 0 } : d))
    );
  };

  const resumeDownload = (gameId: string) => {
    triggerSound('click');
    setDownloads((prev) =>
      prev.map((d) => (d.gameId === gameId ? { ...d, status: 'DOWNLOADING', speedMbps: 64.8, diskSpeedMbps: 112.4 } : d))
    );
  };

  const cancelDownload = (gameId: string) => {
    triggerSound('click');
    setDownloads((prev) => prev.filter((d) => d.gameId !== gameId));
    setGames((prev) =>
      prev.map((g) => (g.id === gameId ? { ...g, status: 'UNINSTALLED', downloadProgress: 0 } : g))
    );
    addToast('Download cancelled.', 'warning');
  };

  const togglePauseAllDownloads = () => {
    triggerSound('click');
    setIsPausedAll((prev) => !prev);
    setDownloads((prev) =>
      prev.map((d) =>
        d.status === 'COMPLETED'
          ? d
          : { ...d, status: isPausedAll ? 'DOWNLOADING' : 'PAUSED' }
      )
    );
    addToast(isPausedAll ? 'Resumed all downloads' : 'Paused all downloads', 'info');
  };

  const launchGame = (gameId: string) => {
    triggerSound('click');
    setLaunchingGameId(gameId);

    // Lifecycle: INITIALIZING (1.5s) -> RUNNING
    setTimeout(() => {
      triggerSound('launch');
      setLaunchingGameId(null);
      setRunningGameId(gameId);
      setSessionElapsedSeconds(0);

      const target = games.find((g) => g.id === gameId);
      setGames((prev) =>
        prev.map((g) => (g.id === gameId ? { ...g, status: 'RUNNING' } : g))
      );
      setCurrentUser((prev) => ({
        ...prev,
        status: 'IN_GAME',
        currentGame: target?.title || 'Tactical Title',
      }));

      addToast(`Direct headless bypass active: ${target?.title} is running.`, 'success');
    }, 1500);
  };

  const stopGame = (gameId: string) => {
    triggerSound('click');
    setRunningGameId(null);
    setLaunchingGameId(null);
    setGames((prev) =>
      prev.map((g) => (g.id === gameId ? { ...g, status: 'INSTALLED' } : g))
    );
    setCurrentUser((prev) => ({
      ...prev,
      status: 'ONLINE',
      currentGame: undefined,
    }));
    addToast('Game process terminated.', 'info');
  };

  const toggleFavorite = (gameId: string) => {
    triggerSound('click');
    setGames((prev) =>
      prev.map((g) => (g.id === gameId ? { ...g, isFavorite: !g.isFavorite } : g))
    );
  };

  const purchaseGame = (gameId: string): boolean => {
    const target = games.find((g) => g.id === gameId);
    if (!target) return false;

    const price = computeDiscountedPrice(target);

    if (currentUser.walletBalance < price) {
      triggerSound('alert');
      addToast(`Insufficient wallet funds ($${currentUser.walletBalance.toFixed(2)}) for $${price.toFixed(2)} purchase.`, 'warning');
      return false;
    }

    triggerSound('purchase');
    const newBalance = +(currentUser.walletBalance - price).toFixed(2);

    // Deduct wallet and add to user's owned games
    setCurrentUser((prev) => ({
      ...prev,
      walletBalance: newBalance,
      ownedGameIds: [...new Set([...prev.ownedGameIds, gameId])]
    }));

    addToast(`Purchase successful! Added ${target.title} to Tactical Library.`, 'success');
    return true;
  };

  const switchUserPreset = (preset: 'DEVELOPER' | 'COMPETITIVE' | 'GUEST') => {
    triggerSound('click');
    const selected = PRESET_USERS[preset];
    setCurrentUser(selected);
    setIsAuthModalOpen(false);

    // If currently running game, stop it
    if (runningGameId) {
      stopGame(runningGameId);
    }

    addToast(`Active Operative switched to ${selected.callsign} (${selected.role})`, 'info');
  };

  const openArticle = (article: Article) => {
    triggerSound('click');
    setSelectedArticle(article);
  };

  const closeArticle = () => {
    setSelectedArticle(null);
  };

  const toggleArticleLike = (articleId: string) => {
    triggerSound('click');
    setArticles((prev) =>
      prev.map((art) => {
        if (art.id !== articleId) return art;
        const nextHasLiked = !art.hasLiked;
        return {
          ...art,
          hasLiked: nextHasLiked,
          likes: nextHasLiked ? art.likes + 1 : art.likes - 1,
        };
      })
    );
    if (selectedArticle && selectedArticle.id === articleId) {
      setSelectedArticle((prev) =>
        prev
          ? {
              ...prev,
              hasLiked: !prev.hasLiked,
              likes: !prev.hasLiked ? prev.likes + 1 : prev.likes - 1,
            }
          : null
      );
    }
  };

  const markAllNotificationsRead = () => {
    triggerSound('click');
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    addToast('All notifications marked as read', 'info');
  };

  const clearShaderCache = () => {
    triggerSound('click');
    addToast('Cleared 4.2 GB DX12 & Vulkan shader pipeline caches.', 'success');
  };

  const verifyGameFiles = (gameId?: string) => {
    triggerSound('click');
    const title = gameId ? games.find((g) => g.id === gameId)?.title : 'Railbound';
    addToast(`Integrity check: All local blocks for ${title} verified (100% valid).`, 'success');
  };

  const updateSettings = (partial: Partial<AppSettings>) => {
    triggerSound('click');
    setSettings((prev) => ({ ...prev, ...partial }));
    addToast('Preferences updated', 'info');
  };

  // Window controls
  const minimizeWindow = async () => {
    triggerSound('click');
    await windowControls.minimizeWindow();
  };

  const toggleMaximizeWindow = async () => {
    triggerSound('click');
    await windowControls.toggleMaximizeWindow();
  };

  const closeWindow = async () => {
    triggerSound('click');
    await windowControls.closeWindow();
  };

  return (
    <StoreContext.Provider
      value={{
        activeTab,
        selectedGameId,
        games,
        downloads,
        currentUser,
        searchQuery,
        isAuthModalOpen,
        isCommandPaletteOpen,
        selectedArticle,
        settings,
        runningGameId,
        launchingGameId,
        sessionElapsedSeconds,
        speedTelemetryHistory,
        articles,
        notifications,
        toasts,
        canGoBack: historyIndex > 0,
        canGoForward: historyIndex < history.length - 1,
        isPausedAll,
        navigate,
        goBack,
        goForward,
        openAuthModal: () => {
          triggerSound('click');
          setIsAuthModalOpen(true);
        },
        closeAuthModal: () => setIsAuthModalOpen(false),
        setCommandPaletteOpen: setIsCommandPaletteOpen,
        openArticle,
        closeArticle,
        toggleArticleLike,
        setSearchQuery,
        switchUserPreset,
        startDownload,
        pauseDownload,
        resumeDownload,
        cancelDownload,
        togglePauseAllDownloads,
        launchGame,
        stopGame,
        toggleFavorite,
        purchaseGame,
        updateSettings,
        playTactileSound: triggerSound,
        addToast,
        removeToast,
        markAllNotificationsRead,
        clearShaderCache,
        verifyGameFiles,
        minimizeWindow,
        toggleMaximizeWindow,
        closeWindow,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
