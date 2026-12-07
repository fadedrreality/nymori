const { app, safeStorage, shell } = require('electron');
const { EventEmitter } = require('events');
const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const API = String(process.env.NYMORI_API_URL || pkg.nymori?.apiUrl || '').replace(/\/+$/, '');
const UA = `nymori/${pkg.version} (desktop SoundCloud client)`;
const SIGNIN_TIMEOUT = 5 * 60 * 1000;

const events = new EventEmitter();
let token = null;
let user = null;
let pending = null;
let loopback = null;
let syncing = null;
let lastError = '';

let hooks = { collect: async () => ({}), apply: async () => {}, store: null };

const tokenFile = () => path.join(app.getPath('userData'), 'account.bin');

function state() {
  const cloud = hooks.store?.get('cloud') || {};
  return {
    configured: !!API,
    signedIn: !!token && !!user,
    user,
    pending,
    syncing,
    error: lastError,
    autoBackup: !!cloud.autoBackup,
    lastBackup: cloud.lastBackup || 0,
    protected: safeStorage.isEncryptionAvailable(),
  };
}
const changed = () => events.emit('state', state());

function saveToken() {
  if (!token || !safeStorage.isEncryptionAvailable()) return;
  fs.writeFileSync(tokenFile(), safeStorage.encryptString(JSON.stringify({ token, api: API })));
}

function loadToken() {
  try {
    const d = JSON.parse(safeStorage.decryptString(fs.readFileSync(tokenFile())));
    if (typeof d.token === 'string' && d.api === API) token = d.token;
  } catch {}
}

function dropToken() {
  token = null;
  user = null;
  try {
    fs.rmSync(tokenFile(), { force: true });
  } catch {}
}

async function api(method, route, data, { anonymous = false } = {}) {
  if (!API) throw new Error('nymori’s server isn’t set up in this build yet.');
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  if (token && !anonymous) headers.Authorization = `Bearer ${token}`;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(API + route, {
      method,
      headers,
      body: data !== undefined ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error('Can’t reach the nymori server. Check your connection.');
  }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !anonymous) {
    dropToken();
    changed();
  }
  if (!res.ok) {
    const e = new Error(out.error || `Server error (HTTP ${res.status})`);
    e.status = res.status;
    throw e;
  }
  return out;
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function closeLoopback() {
  if (!loopback) return;
  clearTimeout(loopback.timer);
  loopback.server.close();
  loopback = null;
}

const DONE_PAGE = (title, text) =>
  `<!doctype html><meta charset="utf-8"><title>nymori</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;` +
  `background:#0b0d14;color:#e7e9f2;font:16px/1.5 system-ui,sans-serif;text-align:center}p{color:#9aa0b4}</style>` +
  `<div><h2>${title}</h2><p>${text}</p></div>`;

async function signIn() {
  if (!API) throw new Error('nymori’s server isn’t set up in this build yet.');
  cancel();
  lastError = '';
  const nonce = crypto.randomBytes(32).toString('hex');
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.searchParams.get('state') !== nonce) {
      res.writeHead(404).end();
      return;
    }
    const code = u.searchParams.get('code') || '';
    closeLoopback();
    try {
      const r = await api('POST', '/auth/token', { code, verifier }, { anonymous: true });
      token = r.token;
      user = r.user;
      saveToken();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(DONE_PAGE('You’re signed in', 'You can close this tab and go back to nymori.'));
    } catch (e) {
      lastError = e.message;
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end(DONE_PAGE('Sign-in failed', 'Go back to nymori and try again.'));
    }
    pending = null;
    changed();
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  const url = `${API}/auth/start?${new URLSearchParams({ state: nonce, challenge, port: String(port) })}`;
  loopback = {
    server,
    timer: setTimeout(() => {
      closeLoopback();
      pending = null;
      lastError = 'Sign-in timed out. Try again.';
      changed();
    }, SIGNIN_TIMEOUT),
  };
  pending = { url };
  changed();
  shell.openExternal(url);
  return state();
}

function cancel() {
  closeLoopback();
  if (pending) {
    pending = null;
    changed();
  }
}

function reopenSignIn() {
  if (pending) shell.openExternal(pending.url);
}

async function signOut() {
  cancel();
  if (token) await api('POST', '/auth/logout').catch(() => {});
  dropToken();
  lastError = '';
  changed();
}

async function run(kind, fn) {
  if (!token) throw new Error('Sign in first.');
  if (syncing) throw new Error('A backup or restore is already running.');
  syncing = kind;
  lastError = '';
  changed();
  try {
    return await fn();
  } catch (e) {
    lastError = e.message;
    throw e;
  } finally {
    syncing = null;
    changed();
  }
}

const backup = () =>
  run('backup', async () => {
    const data = { app: 'nymori', version: 1, savedAt: new Date().toISOString(), ...(await hooks.collect()) };
    if (JSON.stringify(data).length > 500_000) throw new Error('Your themes are too big to back up (500 KB max).');
    await api('PUT', '/backup', data);
    hooks.store.set('cloud.lastBackup', Date.now());
  });

const restore = () =>
  run('restore', async () => {
    const { data } = await api('GET', '/backup');
    if (!data) throw new Error('No backup on this account yet. Back up from another computer first.');
    if (data.app !== 'nymori' && data.app !== 'cloudwave') throw new Error('That backup isn’t from nymori.');
    await hooks.apply(data);
  });

let autoTimer = null;
function noteChange() {
  if (!token || !hooks.store?.get('cloud.autoBackup')) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => backup().catch(() => {}), 15000);
}

function setAutoBackup(on) {
  hooks.store.set('cloud.autoBackup', !!on);
  changed();
  if (on) noteChange();
}

async function init(h) {
  hooks = { ...hooks, ...h };
  if (fs.existsSync(tokenFile())) {
    try {
      const d = JSON.parse(safeStorage.decryptString(fs.readFileSync(tokenFile())));
      if (!d.api) fs.rmSync(tokenFile(), { force: true });
    } catch {}
  }
  loadToken();
  if (!token) return changed();
  try {
    user = await api('GET', '/me');
  } catch {
  }
  changed();
}

let refreshing = null;
function refresh() {
  if (!token || refreshing) return;
  refreshing = api('GET', '/me')
    .then((u) => {
      user = u;
      changed();
    })
    .catch(() => {})
    .finally(() => (refreshing = null));
}

module.exports = {
  init,
  refresh,
  state,
  on: (ev, fn) => events.on(ev, fn),
  api,
  signIn,
  cancel,
  reopenSignIn,
  signOut,
  backup,
  restore,
  setAutoBackup,
  noteChange,
  get signedIn() {
    return !!token && !!user;
  },
  get user() {
    return user;
  },
};
