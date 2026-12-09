// Desktop notifications for achievements unlocked in a game, like Steam's: the page notices a new unlock while the game
// runs (it asks the service) and hands the text here. Shown by Windows only while the launcher is not the window in
// front (normally the game is); otherwise the page's own toast is enough. A click brings the launcher forward.
const { app, ipcMain, Notification } = require('electron');
const path = require('path');

const MAX = { game: 80, name: 80, description: 200 };

/** Plain one-line text of at most `max` characters, or '' when the value is not usable. */
function line(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

/** The notification for an unlock, or null when the page sent something unusable. */
function achievementNotice(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const name = line(p.name, MAX.name);
  if (!name) return null;
  const game = line(p.gameTitle, MAX.game);
  const description = line(p.description, MAX.description);
  return {
    title: 'Achievement unlocked',
    body: [name, description].filter(Boolean).join(' · ') + (game ? `\n${game}` : ''),
  };
}

function registerNotifyIpc(getWindow, { isTrustedSender = () => true } = {}) {
  ipcMain.handle('notify-achievement', (event, payload) => {
    if (!isTrustedSender(event)) return { shown: false };
    const notice = achievementNotice(payload);
    if (!notice || !Notification.isSupported()) return { shown: false };
    const win = getWindow();
    if (win && win.isFocused() && !win.isMinimized()) return { shown: false };

    const n = new Notification({
      title: notice.title,
      body: notice.body,
      silent: false,
      icon: path.join(__dirname, app.isPackaged ? '../dist/images/app-icon.png' : '../public/images/app-icon.png'),
    });
    n.on('click', () => {
      const w = getWindow();
      if (!w) return;
      if (w.isMinimized()) w.restore();
      w.show();
      w.focus();
    });
    n.show();
    return { shown: true };
  });
}

module.exports = { registerNotifyIpc, achievementNotice };
