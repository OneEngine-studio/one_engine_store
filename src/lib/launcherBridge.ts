import type { InstallBuild, InstallProgress, InstallRecord, InstallResult, LaunchGamePayload, LaunchResult } from '../types/launcher';

// Everything that touches the player's disk or starts a process lives in the Electron main process
// (electron/installer.cjs). Opened in a plain browser there is no disk access, so these calls report
// that plainly instead of pretending: the page itself is only used that way for UI development.

const api = () => (typeof window !== 'undefined' ? window.electronAPI : undefined);

const NEEDS_DESKTOP = 'Installing and playing games needs the OneEngine Store desktop app.';

// Game download, install and launch are a later release: the desktop app reports whether this build has them.
let enabled = false;

export const LauncherBridge = {
  setEnabled(value: boolean) {
    enabled = value;
  },

  /** True inside the desktop app when this build includes game installs. */
  isAvailable(): boolean {
    return enabled && !!api()?.library;
  },

  async defaultLibraryDir(): Promise<string> {
    return (await api()?.library.defaultDir()) ?? '';
  },

  async pickLibraryDir(): Promise<{ ok: boolean; dir?: string; message?: string }> {
    const fn = api()?.library.pickDir;
    if (!fn) return { ok: false, message: NEEDS_DESKTOP };
    return fn();
  },

  async diskInfo(libraryDir: string): Promise<{ freeBytes: number; totalBytes: number } | null> {
    const fn = api()?.library.diskInfo;
    if (!fn) return null;
    const res = await fn({ libraryDir });
    if (!res?.ok || !res.totalBytes) return null;
    return { freeBytes: res.freeBytes ?? 0, totalBytes: res.totalBytes ?? 0 };
  },

  async scan(libraryDir: string): Promise<InstallRecord[]> {
    const res = await api()?.library.scan({ libraryDir });
    return res?.ok ? (res.installs ?? []) : [];
  },

  async install(gameId: string, libraryDir: string, build: InstallBuild, throttleMBps: number): Promise<InstallResult> {
    const bridge = api();
    if (!bridge) return { ok: false, status: 'error', message: NEEDS_DESKTOP };
    return bridge.library.install({ gameId, libraryDir, build, throttleMBps });
  },

  async pauseInstall(gameId: string): Promise<boolean> {
    return (await api()?.library.pause({ gameId })) ?? false;
  },

  async cancelInstall(libraryDir: string, gameId: string): Promise<boolean> {
    return (await api()?.library.cancel({ libraryDir, gameId }))?.ok ?? false;
  },

  async uninstall(libraryDir: string, gameId: string): Promise<{ ok: boolean; message?: string }> {
    return (await api()?.library.uninstall({ libraryDir, gameId })) ?? { ok: false, message: NEEDS_DESKTOP };
  },

  async verify(libraryDir: string, gameId: string): Promise<{ ok: boolean; message?: string }> {
    return (await api()?.library.verify({ libraryDir, gameId })) ?? { ok: false, message: NEEDS_DESKTOP };
  },

  async openGameFolder(libraryDir: string, gameId: string): Promise<{ ok: boolean; message?: string }> {
    return (await api()?.library.openFolder?.({ libraryDir, gameId })) ?? { ok: false, message: NEEDS_DESKTOP };
  },

  async createDesktopShortcut(libraryDir: string, gameId: string, title: string): Promise<{ ok: boolean; path?: string; message?: string }> {
    return (await api()?.library.createShortcut?.({ libraryDir, gameId, title })) ?? { ok: false, message: NEEDS_DESKTOP };
  },

  async setMinimizeToTray(enabled: boolean): Promise<void> {
    await api()?.app.setMinimizeToTray?.(enabled);
  },

  onInstallProgress(callback: (progress: InstallProgress) => void): () => void {
    return api()?.library.onProgress(callback) ?? (() => {});
  },

  async launchGame(payload: LaunchGamePayload): Promise<LaunchResult> {
    const bridge = api();
    if (!bridge) return { success: false, message: NEEDS_DESKTOP };
    return bridge.launchGame(payload);
  },

  async killGame(gameId: string): Promise<boolean> {
    return (await api()?.killGame({ gameId })) ?? false;
  },

  onGameExited(callback: (status: { code: number; pid: number; gameId: string }) => void): () => void {
    return api()?.onGameExited(callback) ?? (() => {});
  },

  /** Desktop notification for an unlock (the desktop app decides whether to show it: not while it is in front). */
  async notifyAchievement(payload: { gameTitle: string; name: string; description: string }): Promise<boolean> {
    return (await api()?.notifyAchievement?.(payload))?.shown ?? false;
  },
};
