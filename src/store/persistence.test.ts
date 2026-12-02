import { describe, it, expect } from 'vitest';
import { loadPersistedState, savePersistedState, STORAGE_KEY, KeyValueStorage } from './persistence';
import { INITIAL_GAMES, PRESET_USERS, INITIAL_NOTIFICATIONS } from './data';

const makeMemoryStorage = (): KeyValueStorage & { dump: () => Record<string, string> } => {
  const map: Record<string, string> = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = v;
    },
    dump: () => ({ ...map }),
  };
};

describe('persistence', () => {
  it('returns empty state when storage is empty', () => {
    expect(loadPersistedState(makeMemoryStorage())).toEqual({});
  });

  it('returns empty state for corrupt JSON', () => {
    const storage = makeMemoryStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    expect(loadPersistedState(storage)).toEqual({});
  });

  it('round-trips persisted state', () => {
    const storage = makeMemoryStorage();
    const state = {
      games: INITIAL_GAMES,
      downloads: [],
      currentUser: PRESET_USERS.GUEST,
      settings: {
        launchOnStartup: false,
        downloadDirectory: 'D:\\Games',
        primaryAccent: '#FF7A00',
        enableTactileAudio: false,
        hardwareAcceleration: true,
        devTelemetryMode: false,
        bandwidthThrottleMbps: 0,
      },
      notifications: INITIAL_NOTIFICATIONS,
    };
    savePersistedState(state, storage);
    const loaded = loadPersistedState(storage);
    expect(loaded.games).toHaveLength(INITIAL_GAMES.length);
    expect(loaded.currentUser?.callsign).toBe('Ghost_Operative');
    expect(loaded.settings?.downloadDirectory).toBe('D:\\Games');
    expect(loaded.notifications).toHaveLength(INITIAL_NOTIFICATIONS.length);
  });

  it('drops fields with invalid shapes', () => {
    const storage = makeMemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ games: 'nope', downloads: [], currentUser: 42 }));
    const loaded = loadPersistedState(storage);
    expect(loaded.games).toBeUndefined();
    expect(loaded.currentUser).toBeUndefined();
    expect(loaded.downloads).toEqual([]);
  });

  it('tolerates a null storage (SSR / private mode)', () => {
    expect(loadPersistedState(null)).toEqual({});
    expect(() => savePersistedState({} as never, null)).not.toThrow();
  });
});
