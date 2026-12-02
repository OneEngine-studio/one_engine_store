import { AppSettings, ClientNotification, DownloadItem, Game, UserProfile } from '../types/store';

export const STORAGE_KEY = 'oneengine-store-v1';

export interface PersistedState {
  games: Game[];
  downloads: DownloadItem[];
  currentUser: UserProfile;
  settings: AppSettings;
  notifications: ClientNotification[];
}

/** Minimal storage interface so this module is testable outside the browser. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const defaultStorage = (): KeyValueStorage | null => {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
};

export const loadPersistedState = (storage: KeyValueStorage | null = defaultStorage()): Partial<PersistedState> => {
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    // Basic shape validation so a corrupt payload can never crash the app
    const valid: Partial<PersistedState> = {};
    if (Array.isArray(parsed.games)) valid.games = parsed.games;
    if (Array.isArray(parsed.downloads)) valid.downloads = parsed.downloads;
    if (parsed.currentUser && typeof parsed.currentUser === 'object') valid.currentUser = parsed.currentUser;
    if (parsed.settings && typeof parsed.settings === 'object') valid.settings = parsed.settings;
    if (Array.isArray(parsed.notifications)) valid.notifications = parsed.notifications;
    return valid;
  } catch {
    return {};
  }
};

export const savePersistedState = (state: PersistedState, storage: KeyValueStorage | null = defaultStorage()): void => {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded or storage unavailable — persistence is best-effort
  }
};
