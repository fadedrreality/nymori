const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { EventEmitter } = require('events');

const events = new EventEmitter();
const CHECK_EVERY_MS = 30 * 60 * 1000;
const LAUNCH_CHECK_TIMEOUT_MS = 6000;

let autoUpdater = null;
let state = { status: 'idle', version: null, percent: 0, checked: 0 };
let auto = true;
let installWhenReady = false;

function setState(next) {
  state = { ...state, ...next };
  events.emit('state', state);
}

function load() {
  if (autoUpdater) return autoUpdater;
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = auto;
  autoUpdater.autoInstallOnAppQuit = auto;
  autoUpdater.logger = null;
  autoUpdater.on('checking-for-update', () => setState({ status: 'checking' }));
  autoUpdater.on('update-available', (info) =>
    setState({ status: autoUpdater.autoDownload ? 'downloading' : 'available', version: info.version, percent: 0, checked: Date.now() })
  );
  autoUpdater.on('update-not-available', () => setState({ status: 'idle', checked: Date.now() }));
  autoUpdater.on('download-progress', (p) => setState({ status: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-cancelled', () => setState({ status: 'available', manual: false }));
  autoUpdater.on('update-downloaded', (info) => {
    setState({ status: 'ready', version: info.version, percent: 100, manual: false });
    if (installWhenReady) autoUpdater.quitAndInstall(true, true);
  });
  autoUpdater.on('error', (e) => {
    console.warn('[update]', e?.message || e);
    installWhenReady = false;
    setState({ status: state.status === 'ready' ? 'ready' : state.version && !auto ? 'available' : 'idle', error: String(e?.message || e).slice(0, 200) });
  });
  return autoUpdater;
}

const enabled = () => app.isPackaged && process.platform === 'win32';

function createSplash() {
  const win = new BrowserWindow({
    width: 300,
    height: 340,
    frame: false,
    resizable: false,
    show: false,
    center: true,
    skipTaskbar: false,
    backgroundColor: '#0e0e12',
    title: 'nymori',
    icon: path.join(__dirname, '..', 'assets', 'icon-256.png'),
    webPreferences: { preload: path.join(__dirname, 'preload-splash.js'), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'ui', 'splash.html'));
  win.once('ready-to-show', () => win.show());
  return win;
}

function runLaunchCheck() {
  if (!enabled() || !auto) return Promise.resolve();
  const updater = load();
  const splash = createSplash();
  const send = (msg) => !splash.isDestroyed() && splash.webContents.send('splash', msg);

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      events.off('state', onState);
      clearTimeout(timer);
      send({ text: 'Starting…' });
      resolve(splash);
    };
    const onState = (s) => {
      if (s.status === 'checking') send({ text: 'Checking for updates…' });
      else if (s.status === 'downloading') {
        clearTimeout(timer);
        send({ text: `Downloading update ${s.version ? 'v' + s.version : ''}`, percent: s.percent });
      } else if (s.status === 'ready') {
        send({ text: 'Installing update…', percent: 100 });
        done = true;
        setTimeout(() => updater.quitAndInstall(true, true), 600);
      } else if (s.status === 'idle') finish();
    };
    events.on('state', onState);
    const timer = setTimeout(finish, LAUNCH_CHECK_TIMEOUT_MS);
    send({ text: 'Checking for updates…' });
    updater.checkForUpdates().catch(() => finish());
  });
}

function startBackgroundChecks() {
  if (!enabled()) return;
  const updater = load();
  setInterval(() => {
    if (state.status === 'idle') updater.checkForUpdates().catch(() => {});
  }, CHECK_EVERY_MS);
}

function install() {
  if (!enabled()) return;
  const updater = load();
  if (state.status === 'ready') return updater.quitAndInstall(true, true);
  if (state.status === 'available' || state.status === 'idle') {
    installWhenReady = true;
    setState({ status: 'downloading', percent: 0, error: null, manual: true });
    const go = state.version ? updater.downloadUpdate() : updater.checkForUpdates().then(() => updater.downloadUpdate());
    go.catch(() => {});
  }
}

function check() {
  if (!enabled() || state.status === 'downloading' || state.status === 'ready') return;
  setState({ error: null });
  load().checkForUpdates().catch(() => {});
}

function setAuto(on) {
  auto = !!on;
  if (autoUpdater) {
    autoUpdater.autoDownload = auto;
    autoUpdater.autoInstallOnAppQuit = auto;
  }
}

ipcMain.handle('update:state', () => state);
ipcMain.on('update:install', install);

module.exports = {
  runLaunchCheck,
  startBackgroundChecks,
  install,
  check,
  setAuto,
  enabled,
  on: (ev, fn) => events.on(ev, fn),
  state: () => state,
};
