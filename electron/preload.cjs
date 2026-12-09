const { contextBridge, ipcRenderer } = require('electron');

const subscribe = (channel, callback) => {
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

// Everything the page can do is listed here. Requests to the service go through a fixed set of routes in
// the main process; the page never receives a token and cannot pick the address.
contextBridge.exposeInMainWorld('electronAPI', {
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  isWindowMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onWindowMaximizedChange: (callback) => subscribe('window-maximized-changed', callback),
  app: {
    info: () => ipcRenderer.invoke('app-info'),
    openExternal: (url) => ipcRenderer.invoke('open-external', url),
    openLogsFolder: () => ipcRenderer.invoke('open-logs-folder'),
    setMinimizeToTray: (enabled) => ipcRenderer.invoke('set-minimize-to-tray', enabled),
  },
  updates: {
    check: (payload) => ipcRenderer.invoke('update-check', payload),
    open: () => ipcRenderer.invoke('update-open'),
  },
  publisher: {
    products: () => ipcRenderer.invoke('publisher-products'),
    pickZip: () => ipcRenderer.invoke('publisher-pick-zip'),
    upload: (payload) => ipcRenderer.invoke('publisher-upload', payload),
    cancel: () => ipcRenderer.invoke('publisher-cancel'),
    onProgress: (callback) => subscribe('publisher-progress', callback),
  },
  payments: {
    request: (payload) => ipcRenderer.invoke('payments-request', payload),
  },
  platform: {
    request: (payload) => ipcRenderer.invoke('platform-request', payload),
    restore: () => ipcRenderer.invoke('platform-restore'),
    signOut: () => ipcRenderer.invoke('platform-sign-out'),
    googleSignIn: () => ipcRenderer.invoke('platform-google-sign-in'),
    googleCancel: () => ipcRenderer.invoke('platform-google-cancel'),
  },
  library: {
    defaultDir: () => ipcRenderer.invoke('library-default-dir'),
    pickDir: () => ipcRenderer.invoke('library-pick-dir'),
    diskInfo: (payload) => ipcRenderer.invoke('library-disk-info', payload),
    scan: (payload) => ipcRenderer.invoke('library-scan', payload),
    install: (payload) => ipcRenderer.invoke('install-game', payload),
    pause: (payload) => ipcRenderer.invoke('install-pause', payload),
    cancel: (payload) => ipcRenderer.invoke('install-cancel', payload),
    uninstall: (payload) => ipcRenderer.invoke('library-uninstall', payload),
    verify: (payload) => ipcRenderer.invoke('library-verify', payload),
    openFolder: (payload) => ipcRenderer.invoke('library-open-folder', payload),
    createShortcut: (payload) => ipcRenderer.invoke('library-create-shortcut', payload),
    onProgress: (callback) => subscribe('install-progress', callback),
  },
  launchGame: (payload) => ipcRenderer.invoke('launch-game', payload),
  killGame: (payload) => ipcRenderer.invoke('kill-game', payload),
  onGameExited: (callback) => subscribe('game-exited', callback),
  notifyAchievement: (payload) => ipcRenderer.invoke('notify-achievement', payload),
});
