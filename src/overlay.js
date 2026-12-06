// The now-playing overlay: a small see-through widget that stays on top of everything (games in
// windowed fullscreen too), for keeping an eye on the music or showing it on a stream.
//
// Unlocked, you drag it anywhere. Locked, clicks go through it to whatever is underneath, except
// on its buttons (the page tells us when the mouse is over one). Ctrl+Shift+M shows and hides it
// from anywhere. Its look and position are kept in settings.json under "overlay".
const { BrowserWindow, globalShortcut, screen, ipcMain } = require('electron');
const path = require('path');
const store = require('./store');

const SHORTCUT = 'CommandOrControl+Shift+M';
const STYLES = ['pill', 'card', 'art'];
const PARTS = ['cover', 'title', 'progress', 'controls', 'lyric'];
const DEFAULTS = {
  enabled: false,
  style: 'card',
  scale: 1, // 0.7 – 1.6
  opacity: 0.9, // of the background, 0.2 – 1
  radius: 16, // px, 0 – 32
  show: { cover: true, title: true, progress: true, controls: true, lyric: false },
  locked: false,
  shortcut: true,
  x: null,
  y: null,
};

let win = null;
let onLyricsWanted = () => {};
let onChanged = () => {};

function settings() {
  const s = store.get('overlay') || {};
  return { ...DEFAULTS, ...s, show: { ...DEFAULTS.show, ...(s.show || {}) } };
}

// Only known keys, in range. Anything else in `patch` is ignored.
function clean(patch, cur) {
  const out = { ...cur, show: { ...cur.show } };
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : undefined);
  if (typeof patch.enabled === 'boolean') out.enabled = patch.enabled;
  if (STYLES.includes(patch.style)) out.style = patch.style;
  if (num(patch.scale, 0.7, 1.6) !== undefined) out.scale = Math.round(num(patch.scale, 0.7, 1.6) * 100) / 100;
  if (num(patch.opacity, 0.2, 1) !== undefined) out.opacity = Math.round(num(patch.opacity, 0.2, 1) * 100) / 100;
  if (num(patch.radius, 0, 32) !== undefined) out.radius = Math.round(num(patch.radius, 0, 32));
  if (typeof patch.locked === 'boolean') out.locked = patch.locked;
  if (typeof patch.shortcut === 'boolean') out.shortcut = patch.shortcut;
  if (patch.show && typeof patch.show === 'object') for (const k of PARTS) if (typeof patch.show[k] === 'boolean') out.show[k] = patch.show[k];
  if (patch.resetPosition === true) out.x = out.y = null;
  return out;
}

// Somewhere on a screen that exists: the saved spot, or the top-right of the main screen.
function place(s, w, h) {
  const area = (s.x != null ? screen.getDisplayNearestPoint({ x: s.x, y: s.y }) : screen.getPrimaryDisplay()).workArea;
  const x = s.x != null ? s.x : area.x + area.width - w - 24;
  const y = s.y != null ? s.y : area.y + 24;
  return {
    x: Math.round(Math.min(Math.max(x, area.x), area.x + area.width - Math.min(w, area.width))),
    y: Math.round(Math.min(Math.max(y, area.y), area.y + area.height - Math.min(h, area.height))),
  };
}

function open() {
  if (win && !win.isDestroyed()) return;
  const s = settings();
  win = new BrowserWindow({
    width: 380,
    height: 120,
    ...place(s, 380, 120),
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false, // never takes the keyboard from a game
    alwaysOnTop: true,
    show: false,
    title: 'nymori overlay',
    webPreferences: { preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: true, sandbox: true },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(s.locked, { forward: true });
  win.on('moved', () => {
    if (!win || win.isDestroyed()) return;
    const [x, y] = win.getPosition();
    store.set('overlay', { ...settings(), x, y });
  });
  win.on('closed', () => (win = null));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'overlay.html'));
  win.once('ready-to-show', () => win?.showInactive());
}

function close() {
  if (win && !win.isDestroyed()) win.close();
  win = null;
}

function apply() {
  const s = settings();
  if (s.enabled) open();
  else close();
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(s.locked, { forward: true });
    if (s.x == null) {
      const [w, h] = win.getSize();
      win.setPosition(...Object.values(place(s, w, h)));
    }
  }
  onChanged(s); // the overlay page and Settings redraw
  onLyricsWanted(s.enabled && s.show.lyric);
  registerShortcut(s);
}

let registered = false;
function registerShortcut(s) {
  // Settings > Shortcuts can turn every shortcut off, this one included.
  const want = s.shortcut && store.get('shortcutsEnabled') !== false;
  if (want && !registered) registered = globalShortcut.register(SHORTCUT, toggle);
  else if (!want && registered) {
    globalShortcut.unregister(SHORTCUT);
    registered = false;
  }
}

function set(patch) {
  store.set('overlay', clean(patch && typeof patch === 'object' ? patch : {}, settings()));
  apply();
  return settings();
}

const toggle = () => set({ enabled: !settings().enabled });

ipcMain.handle('overlay:get', () => settings());
ipcMain.handle('overlay:set', (_e, patch) => set(patch));
// The overlay page: its size after drawing, and whether the mouse is over one of its buttons.
ipcMain.on('overlay:size', (e, w, h) => {
  if (!win || e.sender !== win.webContents) return;
  w = Math.round(Math.min(1200, Math.max(40, Number(w) || 0)));
  h = Math.round(Math.min(800, Math.max(40, Number(h) || 0)));
  const [cw, ch] = win.getContentSize();
  if (cw === w && ch === h) return;
  const [x, y] = win.getPosition();
  win.setContentSize(w, h);
  // Never moved: stay in the top-right corner as it changes size. Otherwise keep it on screen.
  const p = settings().x == null ? place(settings(), w, h) : place({ x, y }, w, h);
  if (p.x !== x || p.y !== y) win.setPosition(p.x, p.y);
});
ipcMain.on('overlay:hover', (e, onButton) => {
  if (!win || e.sender !== win.webContents || !settings().locked) return;
  win.setIgnoreMouseEvents(!onButton, { forward: true });
});

module.exports = {
  init({ lyricsWanted, changed }) {
    onLyricsWanted = lyricsWanted || onLyricsWanted;
    onChanged = changed || onChanged;
    apply();
  },
  // Its page gets "np" and theme changes with nymori's other pages (broadcastUi in main.js).
  get webContents() {
    return win && !win.isDestroyed() ? win.webContents : null;
  },
  lyric(text) {
    if (win && !win.isDestroyed()) win.webContents.send('overlay:lyric', String(text || '').slice(0, 300));
  },
  toggle,
  set,
  refreshShortcut: () => registerShortcut(settings()),
  settings,
  stop() {
    globalShortcut.unregisterAll();
    close();
  },
};
