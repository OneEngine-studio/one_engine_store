const { app, BrowserWindow, ipcMain, shell, session, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const appConfig = require('./config.cjs');
const { isAppUrl, isTrustedSender, DEV_ORIGIN } = require('./security.cjs');
const { registerPlatformIpc } = require('./platform.cjs');
const { registerPaymentsIpc } = require('./payments.cjs');
const { registerPublisherIpc } = require('./publisher.cjs');
const { registerUpdateIpc } = require('./updates.cjs');
const { registerInstallerIpc, stopEverything } = require('./installer.cjs');
const { registerNotifyIpc } = require('./notify.cjs');

let mainWindow = null;
let tray = null;
let minimizeToTray = false;
let isQuitting = false;

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function setupTray() {
  if (tray) return;
  try {
    const iconPath = path.join(__dirname, app.isPackaged ? '../dist/images/app-icon.png' : '../public/images/app-icon.png');
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setToolTip('OneEngine Store');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open OneEngine Store', click: focusMainWindow },
        { type: 'separator' },
        {
          label: 'Quit OneEngine Store',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ])
    );
    tray.on('click', focusMainWindow);
    tray.on('double-click', focusMainWindow);
  } catch (err) {
    console.warn('[OneEngine] Tray setup skipped:', err.message);
  }
}

// A problem in this process is written to launcher.log in the app's data folder instead of ending the app
// (or showing Electron's raw error dialog), so a failed step can be looked at afterwards.
function logProblem(kind, detail) {
  try {
    const file = path.join(app.getPath('userData'), 'launcher.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.rmSync(file, { force: true });
    fs.appendFileSync(file, `${new Date().toISOString()} ${kind} ${detail}\n`);
  } catch {
    /* logging must never be the thing that fails */
  }
  console.error('[OneEngine]', kind, detail);
}
process.on('uncaughtException', (err) => logProblem('uncaughtException', (err && err.stack) || String(err)));
process.on('unhandledRejection', (reason) => logProblem('unhandledRejection', (reason && reason.stack) || String(reason)));

// The Windows installer and the taskbar group the app under this id.
app.setAppUserModelId('dev.oneengine.store');

// Only one launcher at a time: a second start brings the first window forward.
if (!app.requestSingleInstanceLock()) {
  app.quit();
}
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

/** Opens a link in the person's own browser. Only https links are ever handed to the system. */
function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      shell.openExternal(parsed.href);
      return true;
    }
  } catch {
    // not a URL
  }
  return false;
}

function lockDownSession() {
  // The launcher needs no camera, microphone, location, notifications or device access.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

const windowStateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState() {
  const defaults = { width: 1280, height: 800, maximized: false };
  try {
    const raw = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
    if (!raw || typeof raw !== 'object') return defaults;
    const width = Math.max(1000, Math.min(3840, Number(raw.width) || defaults.width));
    const height = Math.max(640, Math.min(2160, Number(raw.height) || defaults.height));
    const state = { width, height, maximized: raw.maximized === true };
    if (Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      const display = screen.getDisplayMatching({ x: raw.x, y: raw.y, width, height });
      const area = display.workArea;
      const visible =
        raw.x + width > area.x + 80 &&
        raw.x < area.x + area.width - 80 &&
        raw.y + height > area.y + 80 &&
        raw.y < area.y + area.height - 80;
      if (visible) {
        state.x = raw.x;
        state.y = raw.y;
      }
    }
    return state;
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      windowStateFile(),
      JSON.stringify({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, maximized }, null, 2)
    );
  } catch {
    // window state persistence is best-effort
  }
}

function createWindow() {
  const winState = loadWindowState();
  mainWindow = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    ...(winState.x !== undefined && winState.y !== undefined ? { x: winState.x, y: winState.y } : {}),
    minWidth: 1000,
    minHeight: 640,
    show: false,
    frame: false,
    // vite copies public/ into dist/, which is what ships in the installer
    icon: path.join(__dirname, app.isPackaged ? '../dist/images/app-icon.png' : '../public/images/app-icon.png'),
    backgroundColor: '#0A0C10',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });

  const emitMaxState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-maximized-changed', mainWindow.isMaximized());
    }
  };
  mainWindow.on('maximize', emitMaxState);
  mainWindow.on('unmaximize', emitMaxState);
  mainWindow.on('close', (event) => {
    saveWindowState(mainWindow);
    if (minimizeToTray && !isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  let shown = false;
  const reveal = () => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    if (winState.maximized) mainWindow.maximize();
    mainWindow.show();
    emitMaxState();
  };
  mainWindow.once('ready-to-show', reveal);
  setTimeout(reveal, 2500).unref();

  const contents = mainWindow.webContents;
  // Links that want a new window go to the system browser; the app window itself never navigates away.
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('render-process-gone', (_event, details) => {
    logProblem('render-process-gone', JSON.stringify(details));
    if (details.reason !== 'clean-exit' && !contents.isDestroyed()) contents.reload();
  });
  contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) logProblem('did-fail-load', `${code} ${description} ${url}`);
  });

  if (app.isPackaged || process.env.NODE_ENV === 'production') {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  } else {
    mainWindow.loadURL(DEV_ORIGIN);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Window controls and the few facts the page may ask for.
function registerAppIpc() {
  const fromApp = (fn) => (event, ...args) => (isTrustedSender(event) ? fn(...args) : undefined);

  ipcMain.on('window-minimize', fromApp(() => mainWindow && mainWindow.minimize()));
  ipcMain.on('window-maximize', fromApp(() => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  }));
  ipcMain.on('window-close', fromApp(() => mainWindow && mainWindow.close()));

  ipcMain.handle('window-is-maximized', fromApp(() => (mainWindow ? mainWindow.isMaximized() : false)));
  ipcMain.handle('open-logs-folder', fromApp(async () => {
    const err = await shell.openPath(app.getPath('userData'));
    return !err;
  }));
  ipcMain.handle('set-minimize-to-tray', fromApp((enabled) => {
    minimizeToTray = enabled === true;
    return { ok: true, minimizeToTray };
  }));

  ipcMain.handle('app-info', fromApp(() => {
    const cfg = appConfig.get();
    return { version: cfg.version, serviceConfigured: !!cfg.platformApiUrl, serviceUrl: cfg.platformApiUrl, paymentsEnabled: !!cfg.platformApiUrl, gamesEnabled: cfg.gamesEnabled };
  }));
  ipcMain.handle('open-external', fromApp((url) => openExternal(url)));
}

app.whenReady().then(() => {
  lockDownSession();
  registerAppIpc();
  registerPlatformIpc({ onFocusWindow: focusMainWindow });
  registerPaymentsIpc();
  registerPublisherIpc();
  registerUpdateIpc();
  const cfg = appConfig.get();
  if (cfg.gamesEnabled) {
    registerInstallerIpc(() => mainWindow, { isTrustedSender, downloadOrigin: cfg.platformApiUrl, gameArgs: cfg.devGameArgs });
    registerNotifyIpc(() => mainWindow, { isTrustedSender });
  }
  setupTray();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else focusMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopEverything();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
