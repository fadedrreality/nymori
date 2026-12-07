const cloud = require('./cloud');

const HEARTBEAT = 3 * 60 * 1000;
const PLAYING_BEAT = 60 * 1000;
const HOST_BEAT = 20 * 1000;
const PAUSED_FOR_GONE = 10 * 60 * 1000;
const MIN_LISTEN = 30 * 1000;

let share = true;
let settingsFor = '';

const id = (v) => {
  const s = String(v ?? '');
  if (!/^\d{5,25}$/.test(s)) throw new Error('Invalid user id');
  return s;
};
const track = (t) =>
  t && typeof t === 'object'
    ? {
        url: String(t.url || '').slice(0, 300),
        title: String(t.title || '').slice(0, 200),
        artist: String(t.artist || '').slice(0, 120),
        artwork: String(t.artwork || '').slice(0, 300),
        duration: Number(t.duration) || 0,
      }
    : null;

function account() {
  const s = cloud.state();
  return { configured: s.configured, signedIn: s.signedIn, user: s.user, pending: !!s.pending, error: s.error };
}

function remember(profile) {
  if (profile?.settings) {
    share = profile.settings.shareActivity !== false;
    settingsFor = profile.id;
    if (!share) lastSent = '';
  }
  return profile;
}

const LOOKUP_TTL = 10 * 60 * 1000;
const lookups = new Map();
const forgetLookups = (r) => (lookups.clear(), r);

const OPS = {
  account: () => account(),
  signIn: () => cloud.signIn().then(account),
  cancelSignIn: () => (cloud.cancel(), account()),
  me: () => cloud.api('GET', '/me/profile').then(remember),
  profile: (uid) => cloud.api('GET', `/profiles/${id(uid)}`),
  saveProfile: (p) => {
    const o = p && typeof p === 'object' ? p : {};
    return cloud
      .api('PUT', '/me/profile', {
        bio: String(o.bio ?? '').slice(0, 400),
        banner: String(o.banner || ''),
        bannerArt: String(o.bannerArt || '').slice(0, 300),
        accent: String(o.accent || ''),
        private: !!o.private,
        shareActivity: o.shareActivity !== false,
        showStats: o.showStats !== false,
      })
      .then((r) => {
        remember(r);
        if (share) sendPresence(true);
        return r;
      });
  },
  uploadBanner: (image) => cloud.api('PUT', '/me/banner', { image: String(image || '').slice(0, 900000) }).then(remember),
  removeBanner: () => cloud.api('DELETE', '/me/banner').then(remember),
  saveFavorites: (items) =>
    cloud.api('PUT', '/me/favorites', { items: (Array.isArray(items) ? items : []).slice(0, 12).map(track).filter(Boolean) }),
  friends: () => cloud.api('GET', '/me/friends'),
  adminStats: () => cloud.api('GET', '/admin/stats'),
  adminUsers: (q, filter) =>
    cloud.api('GET', `/admin/users?${new URLSearchParams({ q: String(q || '').slice(0, 40), filter: ['recent', 'active', 'reported', 'banned', 'verified'].includes(filter) ? filter : 'recent' })}`),
  adminUser: (uid) => cloud.api('GET', `/admin/users/${id(uid)}`),
  adminBan: (uid, ban) => cloud.api('POST', `/admin/users/${id(uid)}/${ban ? 'ban' : 'unban'}`, {}),
  adminVerify: (uid, on) => cloud.api('POST', `/admin/users/${id(uid)}/${on ? 'verify' : 'unverify'}`, {}),
  adminClear: (uid, what) => cloud.api('POST', `/admin/users/${id(uid)}/clear`, { bio: !!what?.bio, banner: !!what?.banner }),
  adminSignOut: (uid) => cloud.api('POST', `/admin/users/${id(uid)}/signout`, {}),
  adminProfileReports: () => cloud.api('GET', '/admin/profile-reports'),
  adminDismiss: (uid) => cloud.api('DELETE', `/admin/profile-reports/${id(uid)}`),
  adminLyrics: () => cloud.api('GET', '/admin/lyrics-reports'),
  adminDismissLyrics: (url) => cloud.api('DELETE', `/admin/lyrics-reports?${new URLSearchParams({ url: String(url || '').slice(0, 300) })}`),
  adminQueue: () => cloud.api('GET', '/admin/queue'),
  adminDecide: (extId, approve, note) =>
    /^[a-z0-9-]{2,40}$/.test(String(extId))
      ? cloud.api('POST', `/admin/extensions/${extId}/${approve ? 'approve' : 'reject'}`, { note: String(note || '').slice(0, 300) })
      : Promise.reject(new Error('Invalid extension')),
  search: (q) => cloud.api('GET', `/users/search?q=${encodeURIComponent(String(q || '').slice(0, 40))}`),
  addFriend: (uid) => cloud.api('POST', `/friends/${id(uid)}`),
  removeFriend: (uid) => cloud.api('DELETE', `/friends/${id(uid)}`),
  scLink: () => cloud.api('GET', '/me/soundcloud'),
  scStart: (permalink) => cloud.api('POST', '/me/soundcloud/start', { permalink: String(permalink || '').slice(0, 200) }).then(forgetLookups),
  scCheck: () => cloud.api('POST', '/me/soundcloud/check').then(forgetLookups),
  scShow: (shown) => cloud.api('PUT', '/me/soundcloud', { shown: shown !== false }).then(forgetLookups),
  scUnlink: () => cloud.api('DELETE', '/me/soundcloud').then(forgetLookups),
  scLookup: (scId) => {
    const key = String(scId ?? '');
    if (!/^\d{1,20}$/.test(key)) return Promise.resolve(null);
    const hit = lookups.get(key);
    if (hit && Date.now() - hit.at < LOOKUP_TTL) return hit.p;
    const p = cloud.api('GET', `/soundcloud/users/${key}`).catch(() => null);
    lookups.set(key, { at: Date.now(), p });
    if (lookups.size > 500) lookups.delete(lookups.keys().next().value);
    return p;
  },
  listenAlong: (uid) => cloud.api('GET', `/friends/${id(uid)}/listen`),
  stopListening: (uid) => cloud.api('DELETE', `/friends/${id(uid)}/listen`),
  report: (uid, reason) => cloud.api('POST', `/profiles/${id(uid)}/report`, { reason: String(reason || '').slice(0, 500) }),
};

async function call(op, args) {
  const fn = Object.hasOwn(OPS, op) ? OPS[op] : null;
  if (!fn) throw new Error('Unknown request');
  if (op === 'scLookup' && !cloud.signedIn) return null;
  if (op !== 'account' && op !== 'signIn' && op !== 'cancelSignIn' && !cloud.signedIn) throw new Error('Sign in to your nymori account first.');
  return fn(...(Array.isArray(args) ? args.slice(0, 3) : []));
}

let np = null;
let lastSent = '';
let presenceTimer = null;
let heartbeatAt = 0;
let pausedSince = 0;
let npAt = 0;
let listeners = 0;
let onListeners = () => {};
function setListeners(n) {
  n = Math.max(0, Number(n) || 0);
  if (n !== listeners) {
    listeners = n;
    onListeners(n);
  }
}
const listen = { key: '', ms: 0, at: 0, pos: 0, counted: false };

const valid = (s) => !!(s && /^https:\/\/soundcloud\.com\//.test(s.url || '') && s.title);

async function ensureSettings() {
  const u = cloud.user;
  if (!u || settingsFor === u.id) return;
  settingsFor = u.id;
  try {
    await OPS.me();
  } catch {
    settingsFor = '';
  }
}

async function sendPresence(force) {
  if (!cloud.signedIn) return;
  await ensureSettings();
  if (!share) return;
  const gone = !valid(np) || (!np.playing && pausedSince && Date.now() - pausedSince > PAUSED_FOR_GONE);
  const key = gone ? '' : `${np.url}|${np.playing}`;
  const beat = listeners ? HOST_BEAT : np?.playing ? PLAYING_BEAT : HEARTBEAT;
  if (!force && key === lastSent && Date.now() - heartbeatAt < beat) return;
  if (!force && !key && !lastSent) return;
  lastSent = key;
  heartbeatAt = Date.now();
  const position = (np?.position || 0) + (np?.playing ? (Date.now() - npAt) / 1000 : 0);
  cloud
    .api('POST', '/me/presence', gone ? { track: null } : { track: track(np), playing: !!np.playing, position })
    .then((r) => setListeners(r?.listeners))
    .catch(() => {});
}

function schedulePresence(force = false) {
  clearTimeout(presenceTimer);
  presenceTimer = setTimeout(() => sendPresence(force), listeners ? 300 : 2500);
}

function countListening(s) {
  const now = Date.now();
  const key = valid(s) ? s.url : '';
  if (key !== listen.key) Object.assign(listen, { key, ms: 0, at: now, pos: s?.position || 0, counted: false });
  else if (s.playing && listen.at) listen.ms += Math.min(now - listen.at, 3000);
  if (key && listen.counted && s.position < 5 && listen.pos > 15) Object.assign(listen, { ms: 0, counted: false });
  listen.at = s?.playing ? now : 0;
  listen.pos = s?.position || 0;
  const need = s?.duration > 0 ? Math.min(MIN_LISTEN, (s.duration * 1000) / 2) : MIN_LISTEN;
  if (key && !listen.counted && listen.ms >= need) {
    listen.counted = true;
    if (cloud.signedIn) cloud.api('POST', '/me/plays', { track: track(s) }).catch(() => {});
  }
}

function onPlayer(s) {
  const before = np;
  const beforeAt = npAt;
  np = s;
  npAt = Date.now();
  countListening(s);
  if (s?.playing) pausedSince = 0;
  else if (!pausedSince) pausedSince = Date.now();
  if (!before || !s || before.url !== s.url || before.playing !== s.playing) schedulePresence();
  else {
    const expected = (before.position || 0) + (before.playing ? (npAt - beforeAt) / 1000 : 0);
    if (Math.abs((s.position || 0) - expected) > 3) schedulePresence(true);
  }
}

setInterval(() => sendPresence(false), 10 * 1000);
cloud.on('state', (s) => {
  if (!s.signedIn) {
    settingsFor = '';
    lastSent = '';
    share = true;
    setListeners(0);
  } else schedulePresence();
});

function stop() {
  if (cloud.signedIn && share && lastSent) cloud.api('POST', '/me/presence', { track: null }).catch(() => {});
}

module.exports = { call, onPlayer, account, stop, onListeners: (fn) => (onListeners = fn) };
