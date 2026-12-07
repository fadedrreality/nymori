const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const NAME = 'oauth_token';
const URL = 'https://soundcloud.com';
const isScDomain = (d) => /(^|\.)soundcloud\.com$/.test(String(d || '').replace(/^\./, ''));

let ses = null;
let current = null;
let attrs = { secure: true, sameSite: 'no_restriction', httpOnly: false };
let busy = false;

const vaultFile = () => path.join(app.getPath('userData'), 'session.bin');

function save(token) {
  current = token;
  if (!safeStorage.isEncryptionAvailable()) return;
  fs.writeFileSync(vaultFile(), safeStorage.encryptString(JSON.stringify({ token })));
}

function load() {
  try {
    const { token } = JSON.parse(safeStorage.decryptString(fs.readFileSync(vaultFile())));
    return typeof token === 'string' && token ? token : null;
  } catch {
    return null;
  }
}

function forget() {
  current = null;
  try {
    fs.rmSync(vaultFile(), { force: true });
  } catch {}
}

async function installSessionCookie(token) {
  busy = true;
  try {
    await ses.cookies.remove(URL, NAME);
    await ses.cookies.set({
      url: URL,
      domain: '.soundcloud.com',
      path: '/',
      name: NAME,
      value: token,
      secure: attrs.secure !== false,
      httpOnly: !!attrs.httpOnly,
      sameSite: attrs.sameSite || 'no_restriction',
    });
    await ses.cookies.flushStore();
  } finally {
    busy = false;
  }
}

async function init(session) {
  ses = session;
  const onDisk = (await ses.cookies.get({ url: URL, name: NAME })).find((c) => isScDomain(c.domain));
  if (onDisk) {
    attrs = { secure: onDisk.secure, sameSite: onDisk.sameSite, httpOnly: onDisk.httpOnly };
    save(onDisk.value);
  } else {
    current = load();
  }
  if (current) await installSessionCookie(current);

  ses.cookies.on('changed', (_e, cookie, cause, removed) => {
    if (busy || cookie.name !== NAME || !isScDomain(cookie.domain)) return;
    if (removed) {
      if (cause !== 'overwrite' && cause !== 'expired') forget();
      return;
    }
    if (cookie.session && cookie.value === current) return;
    attrs = { secure: cookie.secure, sameSite: cookie.sameSite, httpOnly: cookie.httpOnly };
    save(cookie.value);
    if (!cookie.session) installSessionCookie(cookie.value).catch(() => {});
  });
}

async function setToken(token) {
  save(token);
  await installSessionCookie(token);
}

async function clear() {
  forget();
  busy = true;
  try {
    await ses.cookies.remove(URL, NAME);
    await ses.cookies.flushStore();
  } finally {
    busy = false;
  }
}

module.exports = { init, setToken, clear, protected: () => safeStorage.isEncryptionAvailable() };
