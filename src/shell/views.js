(() => {

const view = el('div', 'view');
view.setAttribute('part', 'view');
view.hidden = true;
app.prepend(view);
const barCover = el('div', 'bar-cover');
barCover.hidden = true;
app.prepend(barCover);

const txt = (n) => (n?.textContent || '').replace(/\s+/g, ' ').trim();
const artOf = (n) => {
  const span = n?.querySelector('span[style*="background-image"]') || n?.querySelector('span.sc-artwork, .sc-artwork span');
  const m = /url\(["']?(.*?)["']?\)/.exec(span?.style.backgroundImage || '');
  return m ? m[1].replace(/-t\d+x\d+\./, '-t300x300.') : '';
};
const hrefOf = (a) => a?.getAttribute('href') || '';
const isPlaying = (n) => !!n?.querySelector('.sc-button-play.sc-button-pause, .sc-button-pause');

function readTile(t) {
  const link = t.querySelector('.playableTile__mainHeading, .playableTile__artworkLink');
  const userLink = t.querySelector('.playableTile__usernameHeading');
  const href = hrefOf(link);
  return {
    href,
    title: txt(t.querySelector('.playableTile__mainHeading')),
    sub: txt(userLink),
    subHref: hrefOf(userLink),
    art: artOf(t),
    round: /^\/[^/?#]+\/?$/.test(href),
    playable: !!t.querySelector('.sc-button-play'),
  };
}

function readShelves(sel, titleSel) {
  return [...document.querySelectorAll(sel)]
    .map((m) => ({
      title: txt(m.querySelector(titleSel)),
      href: hrefOf(m.querySelector('a.sc-link-light[href*="/"], .collectionSection__link, .mixedSelectionModule__link')),
      items: [...m.querySelectorAll('.playableTile')].map(readTile).filter((i) => i.href && i.title),
    }))
    .filter((s) => s.title && s.items.length);
}

function readHome() {
  const sections = readShelves('.mixedSelectionModule', '.mixedSelectionModule__titleText');
  return sections.length ? { kind: 'home', sections } : null;
}

const CATEGORIES = [
  { id: 'likes', title: 'Liked songs', sub: 'Every track you’ve liked', href: '/you/likes', icon: 'heart' },
  { id: 'sets', title: 'Playlists', sub: 'Made by you, or saved', href: '/you/sets', icon: 'playlist' },
  { id: 'albums', title: 'Albums', sub: 'Albums you’ve saved', href: '/you/albums', icon: 'album' },
];
const tilesIn = (n) => [...(n?.querySelectorAll('.playableTile') || [])].map(readTile).filter((i) => i.href && i.title);

function readLibrary() {
  const byHref = new Map();
  const sections = [...document.querySelectorAll('.collectionSection')];
  for (const s of sections) {
    for (const a of s.querySelectorAll('a[href^="/you/"]')) byHref.set(hrefOf(a), s);
  }
  if (!CATEGORIES.some((c) => byHref.has(c.href))) return null;
  CATEGORIES.forEach((c, i) => {
    const s = sections[i];
    if (!byHref.has(c.href) && s && !s.querySelector('a[href^="/you/"]')) byHref.set(c.href, s);
  });
  const cats = CATEGORIES.map((c) => ({ id: c.id, href: c.href, items: tilesIn(byHref.get(c.href)) }));
  return { kind: 'library', cats };
}

let scRequire = null;
let scStores = null;
let scStoresTried = 0;
let scFound = {};
function modelStores() {
  if (scStores) return scStores;
  if (Date.now() - scStoresTried >= 3000) {
    scStoresTried = Date.now();
    try {
      if (!scRequire) {
        const id = 'nymori-models';
        window.webpackJsonp?.push([[id], { [id]: (m, e, r) => { scRequire = r; } }, [[id]]]);
      }
      for (const mod of Object.values(scRequire?.c || {})) {
        const C = mod?.exports;
        const t = typeof C === 'function' && C.prototype?.resource_type;
        if ((t === 'sound' || t === 'playlist' || t === 'user') && C.instances?._store) scFound[t] ||= C.instances._store;
      }
      if (scFound.sound && scFound.playlist && scFound.user) scStores = [scFound.sound, scFound.playlist, scFound.user];
    } catch {}
  }
  return Object.values(scFound);
}
function scDetails() {
  const byPath = new Map();
  for (const store of modelStores()) {
    for (const m of Object.values(store)) {
      const a = m?.attributes;
      if (!a?.permalink_url) continue;
      const path = a.permalink_url.replace(/^https?:\/\/[^/]+/, '');
      byPath.set(path, a);
      const open = path.replace(/\/s-[A-Za-z0-9]+$/, '');
      if (open !== path && !byPath.has(open)) byPath.set(open, a);
    }
  }
  return byPath;
}
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : undefined);
function detailsOf(a) {
  if (!a) return {};
  return {
    dur: num(a.full_duration || a.duration),
    plays: num(a.playback_count),
    likes: num(a.likes_count),
    tracks: num(a.track_count),
    genre: (a.genre || '').trim() || undefined,
    year: /^\d{4}/.exec(a.release_date || a.display_date || a.created_at || '')?.[0],
  };
}

function readCategory(id) {
  const section = document.querySelector('.collectionSection');
  if (!section) return null;
  const items = tilesIn(section);
  const details = scDetails();
  for (const it of items) {
    const d = detailsOf(details.get(it.href.split('?')[0]));
    if (!d.year) delete d.year;
    Object.assign(it, d);
  }
  if (id === 'albums') {
    for (const [i, t] of [...section.querySelectorAll('.playableTile')].entries()) {
      const y = /·\s*(\d{4})\s*$/.exec(txt(t.querySelector('.playableTile__description')));
      if (y && items[i]) items[i].year = y[1];
    }
  }
  if (!items.length && section.querySelector('.audibleTilePlaceholder, .sc-loading, .loading')) return null;
  return { kind: 'category', id, items };
}

function readSearch() {
  const q = new URLSearchParams(location.search).get('q') || '';
  const results = [];
  const artists = [];
  for (const li of document.querySelectorAll('.searchList__item')) {
    const sound = li.querySelector('.sound');
    if (sound) {
      const titleA = sound.querySelector('.soundTitle__title');
      const userA = sound.querySelector('.soundTitle__username');
      const label = sound.getAttribute('aria-label') || '';
      const kind = sound.classList.contains('track') ? 'Track' : /^album/i.test(label) ? 'Album' : 'Playlist';
      results.push({
        href: hrefOf(titleA),
        title: txt(titleA),
        sub: txt(sound.querySelector('.soundTitle__usernameText')),
        subHref: hrefOf(userA),
        art: artOf(sound.querySelector('.sound__artwork')),
        kind,
        when: txt(sound.querySelector('.soundTitle__uploadTime time span[aria-hidden]')),
        tag: txt(sound.querySelector('.soundTitle__tag')),
        playable: true,
      });
      continue;
    }
    const user = li.querySelector('.userItem');
    if (user) {
      const a = user.querySelector('.userItem__title a');
      artists.push({
        href: hrefOf(a),
        title: txt(a),
        sub: txt(user.querySelector('.sc-ministats-followers span[aria-hidden]')),
        art: artOf(user.querySelector('.userItem__coverArt')),
        round: true,
        verified: user.classList.contains('m-verified'),
      });
    }
  }
  const tabs = [...document.querySelectorAll('.searchOptions__navigationLink')]
    .map((a) => ({ label: txt(a), href: hrefOf(a) }))
    .filter((t) => t.href && !/\/search\/go\b/.test(t.href));
  if (!results.length && !artists.length) return null;
  return { kind: 'search', q, tabs, results, artists };
}

const NOT_ARTIST = /^\/(you|search|discover|stream|feed|upload|settings|messages|notifications|charts|pages|n|people|tags|stations|popular|terms-of-use|imprint|jobs|premium|pro|creator|creators|artists|mobile|go|signin|logout|login|signup|connect|apps|charts|player|oembed)\//;
const NOT_TRACK = /^\/[^/]+\/(sets|likes|reposts|tracks|albums|popular-tracks|followers|following|comments|spotlight|toptracks)\/?$/;
const TRACK_PATH = /^\/[^/]+\/[^/]+(\/s-[A-Za-z0-9]+)?\/?$/;
const isTrackPath = (p) => TRACK_PATH.test(p) && !NOT_ARTIST.test(p) && !NOT_TRACK.test(p);
const bigArt = (u) => (u || '').replace(/-(large|t\d+x\d+)\./, '-t500x500.');
const noSecret = (u) => (u || '').split(/[?#]/)[0].replace(/\/s-[A-Za-z0-9]+\/?$/, '').replace(/\/$/, '');

function webiFrame() {
  const want = `/n${location.pathname.replace(/\/$/, '')}`;
  let any = null;
  for (const f of document.querySelectorAll('iframe')) {
    if (host.contains(f)) continue;
    let p = '';
    try {
      p = f.contentWindow.location.pathname.replace(/\/$/, '');
    } catch {
      continue;
    }
    if (p === want) return f;
    if (!any && p.startsWith('/n/')) any = f;
  }
  return any;
}
function webiDoc() {
  try {
    return webiFrame()?.contentDocument || null;
  } catch {
    return null;
  }
}
function webiHere() {
  const f = webiFrame();
  try {
    return f && f.contentWindow.location.pathname.replace(/\/$/, '') === `/n${location.pathname.replace(/\/$/, '')}` ? f.contentDocument : null;
  } catch {
    return null;
  }
}
let trackArtist = '';
const onScreen = (n) => !!n && n.getClientRects().length > 0;
const iconOf = (b) => b.querySelector('svg path')?.getAttribute('d') || '';
const WEBI_ICONS = {
  play: ['m19.653 11.367', 'M6.5 4.25a.75'],
  like: ['M21.25 9.9375', 'M7.88889 3C6.40208'],
  repost: ['M19 4.25C19.4142'],
  copy: ['M18.8058 5.0691'],
};
const WEBI_ON = { like: 'M7.88889 3C6.40208' };
const squash = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
function webiShows(main, title) {
  if (!title) return true;
  const h = squash(main.querySelector('h1')?.textContent);
  return !!h && (h === squash(title) || h.includes(squash(title)));
}
function webiBtn(kind, m) {
  const d = webiHere();
  const main = d?.querySelector('main');
  if (!main) return null;
  if (kind !== 'follow' && m?.kind === 'track' && !webiShows(main, m.title)) return null;
  if (kind === 'follow') {
    const u = trackArtist;
    const link = [...main.querySelectorAll('a[href$="/followers"]')].find((a) => onScreen(a) && (!u || new URL(a.href).pathname === `${u}/followers`));
    let box = link;
    while (box && box !== main && !box.querySelector('button.MuiButton-root')) box = box.parentElement;
    return box && box !== main ? box.querySelector('button.MuiButton-root') : null;
  }
  const icons = WEBI_ICONS[kind];
  if (!icons) return null;
  return [...main.querySelectorAll('button')].find((b) => onScreen(b) && icons.some((p) => iconOf(b).startsWith(p))) || null;
}
const TRACK_BTN = {
  play: '.fullListenHero .sc-button-play, .soundTitle__playButtonHero .sc-button-play',
  like: '.l-listen-engagement .sc-button-like, .soundActions .sc-button-like',
  repost: '.l-listen-engagement .sc-button-repost, .soundActions .sc-button-repost',
  copy: '.l-listen-engagement .sc-button-copylink, .soundActions .sc-button-copylink',
  queue: '.l-listen-engagement .sc-button-queue, .soundActions .sc-button-queue',
  follow: '.l-about-left .sc-button-follow, .userBadge .sc-button-follow',
};
function trackBtn(kind, m = lastModel) {
  return document.querySelector(TRACK_BTN[kind]) || webiBtn(kind, m);
}
socialHooks.playButton = () => trackBtn('play');

let atpKey = null;
let atpBtn = null;
function addToPlaylist(id) {
  modelStores();
  const r = scRequire;
  if (!id || !r) return false;
  try {
    atpKey ||=
      Object.keys(r.m).find((k) => {
        const s = String(r.m[k]);
        return s.includes('className:"sc-button-addtoset"') && s.includes('getModalArgs') && s.includes('soundIds');
      }) || null;
    if (!atpKey) return false;
    const Btn = r(atpKey);
    atpBtn?.el?.remove();
    atpBtn = new Btn({ resource_id: id, resource_type: 'sound', soundIds: [id] });
    atpBtn.render();
    atpBtn.el.style.cssText = 'position:fixed;left:50%;top:40%;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.appendChild(atpBtn.el);
    atpBtn.onClick();
    setTimeout(update, 300);
    return true;
  } catch (e) {
    console.warn('[nymori] add to playlist:', e);
    return false;
  }
}

let toastTimer = 0;
const toastEl = el('div', 'stoast');
app.append(toastEl);
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2600);
}

const atpHide = document.createElement('style');
atpHide.textContent = '.modal:has(.addToPlaylistList),.modal:has(.addToPlaylistList) *,.modal:has(.createPlaylist__saveButton),.modal:has(.createPlaylist__saveButton) *{visibility:hidden!important;pointer-events:none!important;opacity:0!important}';
const atpModal = () => [...document.querySelectorAll('.modal')].find((m) => m.querySelector('.addToPlaylistList, .createPlaylist__saveButton')) || null;
const atpTabs = (mod) => [...mod.querySelectorAll('.tabs__tab')];
function atpRead(mod) {
  return [...mod.querySelectorAll('.addToPlaylistList__item')].map((li) => {
    const a = li.querySelector('.addToPlaylistItem__titleLink');
    const b = li.querySelector('.addToPlaylistButton');
    return {
      href: hrefOf(a),
      title: txt(a),
      art: artOf(li).replace(/-t300x300\./, '-t200x200.'),
      count: parseInt(txt(li.querySelector('.addToPlaylistItem__count')), 10),
      private: !!li.querySelector('.sc-label-private'),
      added: !!b && (b.classList.contains('sc-button-selected') || b.getAttribute('aria-pressed') === 'true'),
      can: !!b && !b.disabled,
    };
  }).filter((p) => p.href && p.title);
}
const CHECK = 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z';
let atp = null;
function closeAtp() {
  if (!atp) return;
  const a = atp;
  atp = null;
  clearInterval(a.timer);
  removeEventListener('keydown', a.onKey, true);
  a.back.classList.remove('on');
  setTimeout(() => a.back.remove(), 200);
  atpModal()?.querySelector('.modal__closeButton')?.click();
  setTimeout(() => {
    if (!atp) atpHide.remove();
  }, 600);
}
function openAtp(m) {
  closeAtp();
  if (!m.id) return;
  (document.head || document.documentElement).appendChild(atpHide);
  if (!addToPlaylist(m.id)) {
    atpHide.remove();
    scOwnFor = location.href;
    update();
    return;
  }
  const list = el('div', 'atp-list', el('p', 'atp-note', 'Loading your playlists…'));
  const q = el('input', 'filter-in');
  q.type = 'search';
  q.placeholder = 'Find a playlist';
  q.spellcheck = false;
  const name = el('input', 'atp-name');
  name.placeholder = 'Playlist name';
  name.maxLength = 100;
  name.spellcheck = false;
  const priv = el('input');
  priv.type = 'checkbox';
  const make = el('button', 'atp-make', 'Create');
  make.type = 'button';
  const form = el('div', 'atp-form', name, el('label', 'atp-priv', priv, icon(LOCK), 'Private'), make);
  form.hidden = true;
  const newBtn = el('button', 'atp-new', el('span', 'atp-plus', icon('M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z')), el('span', '', 'New playlist'));
  newBtn.type = 'button';
  newBtn.addEventListener('click', () => {
    form.hidden = !form.hidden;
    newBtn.classList.toggle('is-on', !form.hidden);
    if (!form.hidden) {
      name.value ||= m.title.slice(0, 100);
      name.focus();
      name.select();
    }
  });
  const shut = el('button', 'atp-x', icon('close'));
  shut.type = 'button';
  shut.title = 'Close';
  shut.addEventListener('click', closeAtp);
  const panel = el(
    'div',
    'atp',
    el('div', 'atp-head', artBox({ art: m.art, title: m.title }, 'atp-cover'), el('div', 'atp-titles', el('span', 'hero-eyebrow', 'Add to playlist'), el('div', 'atp-track', m.title)), shut),
    el('label', 'filter atp-find', icon('search'), q),
    newBtn,
    form,
    list
  );
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Add to playlist');
  const back = el('div', 'atp-back', panel);
  back.addEventListener('mousedown', (e) => {
    if (e.target === back) closeAtp();
  });
  app.append(back);
  requestAnimationFrame(() => back.classList.add('on'));
  const me = { back, timer: 0, json: '', pending: new Map(), making: 0, onKey: null, seen: false, opened: Date.now(), first: new Map() };
  me.onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      closeAtp();
    }
  };
  addEventListener('keydown', me.onKey, true);
  atp = me;

  const draw = (items) => {
    const f = q.value.trim().toLowerCase();
    const shown = items.filter((p) => !f || p.title.toLowerCase().includes(f));
    const json = JSON.stringify([f, shown, [...me.pending]]);
    if (json === me.json) return;
    me.json = json;
    if (!items.length) return list.replaceChildren(el('p', 'atp-note', 'You don’t have any playlists yet. Make one above.'));
    if (!shown.length) return list.replaceChildren(el('p', 'atp-note', `No playlist called “${q.value.trim()}”.`));
    list.replaceChildren(
      ...shown.map((p) => {
        const wait = me.pending.has(p.href);
        const on = wait ? me.pending.get(p.href) : p.added;
        const btn = el('button', `atp-add${on ? ' is-on' : ''}${wait ? ' is-wait' : ''}`, icon(on ? CHECK : 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z'), el('span', '', on ? 'Added' : 'Add'));
        btn.type = 'button';
        btn.disabled = !p.can || wait;
        btn.title = on ? `Remove from ${p.title}` : `Add to ${p.title}`;
        btn.addEventListener('click', () => {
          const mod = atpModal();
          const li = mod && [...mod.querySelectorAll('.addToPlaylistList__item')].find((x) => hrefOf(x.querySelector('.addToPlaylistItem__titleLink')) === p.href);
          const b = li?.querySelector('.addToPlaylistButton');
          if (!b) return toast('Couldn’t reach SoundCloud, try again');
          me.pending.set(p.href, !on);
          b.click();
          setTimeout(() => {
            if (me.pending.get(p.href) === !on) me.pending.delete(p.href);
          }, 4000);
          tick();
        });
        if (!me.first.has(p.href)) me.first.set(p.href, { count: p.count, added: p.added });
        const was = me.first.get(p.href);
        const n = Math.max(0, was.count + (on ? 1 : 0) - (was.added ? 1 : 0));
        const sub = el('span', 'atp-sub', p.private ? el('span', 'atp-lock', icon(LOCK)) : null, Number.isFinite(n) ? `${n} ${n === 1 ? 'track' : 'tracks'}` : '');
        return el('div', `atp-row${on ? ' is-on' : ''}`, artBox({ art: p.art, title: p.title }, 'atp-art'), el('div', 'atp-info', el('div', 'atp-ttl', p.title), sub), btn);
      })
    );
  };
  const tick = () => {
    if (atp !== me) return;
    const mod = atpModal();
    if (!mod) {
      if (me.seen) return closeAtp();
      if (Date.now() - me.opened > 6000) {
        toast('Couldn’t reach SoundCloud, try again');
        closeAtp();
      }
      return;
    }
    me.seen = true;
    if (document.querySelector('iframe[src*="captcha-delivery.com"]')) {
      toast('SoundCloud wants to check you’re human first');
      return closeAtp();
    }
    const items = atpRead(mod);
    for (const [href, want] of me.pending) if (items.find((p) => p.href === href)?.added === want) me.pending.delete(href);
    if (items.length || mod.querySelector('.addToPlaylistList__item, .sc-list-empty, .emptyNetworkPage, .addToPlaylistList')) {
      if (items.length || !mod.querySelector('.loading, .sc-loading')) draw(items);
    }
    const scroller = mod.querySelector('.lazyLoadingList');
    if (scroller && mod.querySelector('.loading, .sc-loading')) mod.scrollTop = mod.scrollHeight;
  };
  q.addEventListener('input', tick);
  const madeIds = (title) => {
    modelStores();
    return new Set(Object.values(scFound.playlist || {}).map((x) => x?.attributes).filter((a) => a?.id && a.title === title).map((a) => a.id));
  };
  const idle = () => {
    me.making = 0;
    make.disabled = false;
    make.textContent = 'Create';
  };
  const create = () => {
    const title = name.value.trim();
    const mod = atpModal();
    if (!title || !mod || me.making) return;
    const tab = atpTabs(mod)[1];
    if (!tab) return toast('Couldn’t reach SoundCloud, try again');
    tab.click();
    me.making = title;
    make.disabled = true;
    make.textContent = 'Creating…';
    const before = madeIds(title);
    const start = Date.now();
    const ready = setInterval(() => {
      if (atp !== me) return clearInterval(ready);
      const box = mod.querySelector('.createPlaylist');
      const save = box?.querySelector('.createPlaylist__saveButton');
      const input = box?.querySelector('.createPlaylist__title input');
      const hasSong = !!box?.querySelector('.createPlaylistSounds li');
      if (!(save && input && hasSong)) {
        if (Date.now() - start > 5000) {
          clearInterval(ready);
          idle();
          toast('Couldn’t reach SoundCloud, try again');
        }
        return;
      }
      clearInterval(ready);
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, title);
      for (const t of ['keydown', 'input', 'keyup', 'change', 'blur']) input.dispatchEvent(new Event(t, { bubbles: true }));
      box.querySelector(`input[type=radio][value=${priv.checked ? 'private' : 'public'}]`)?.click();
      setTimeout(() => {
        save.click();
        const sent = Date.now();
        const check = setInterval(() => {
          if (atp !== me) return clearInterval(check);
          const made = [...madeIds(title)].some((id) => !before.has(id));
          if (made) {
            clearInterval(check);
            idle();
            toast(`Made “${title}” with this song in it`);
            closeAtp();
          } else if (Date.now() - sent > 12000) {
            clearInterval(check);
            idle();
            atpTabs(mod)[0]?.click();
            toast('SoundCloud didn’t make the playlist. Try again, or use SoundCloud’s version.');
          }
        }, 300);
      }, 150);
    }, 150);
  };
  make.addEventListener('click', create);
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') create();
  });
  me.timer = setInterval(tick, 300);
  setTimeout(() => q.focus(), 50);
}

const LIBRARY_LISTS = new Set(['library-playlist', 'like']);
function forgetLibrary(olderThan = 0) {
  modelStores();
  let n = 0;
  for (const mod of Object.values(scRequire?.c || {})) {
    const store = typeof mod?.exports === 'function' && mod.exports.instances?._store;
    if (!store) continue;
    for (const [k, list] of Object.entries(store)) {
      if (list?.models && LIBRARY_LISTS.has(list.model?.prototype?.resource_type) && Date.now() - (list.lastFetchTime || 0) >= olderThan) {
        delete store[k];
        n++;
      }
    }
  }
  return n;
}
function refreshLibrary(btn) {
  if (btn) btn.disabled = true;
  forgetLibrary();
  const here = location.pathname + location.search;
  const hop = (p) => {
    history.replaceState(history.state, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  };
  hop(here === '/you/library' ? '/you/sets' : '/you/library');
  setTimeout(() => hop(here), 250);
}
function forgetStaleLibrary() {
  if (!/^\/you\//.test(location.pathname)) forgetLibrary(60 * 1000);
}
addEventListener('focus', forgetStaleLibrary);
setInterval(forgetStaleLibrary, 5 * 60 * 1000);
function refreshBtn() {
  const b = el('button', 'sc-toggle', 'Refresh');
  b.type = 'button';
  b.title = 'Get your library from SoundCloud again';
  b.addEventListener('click', () => refreshLibrary(b));
  return b;
}
const isOn = (b) => {
  if (!b) return false;
  if (b.classList.contains('sc-button-selected') || b.getAttribute('aria-pressed') === 'true') return true;
  if (iconOf(b).startsWith(WEBI_ON.like)) return true;
  if (b.classList.contains('MuiButton-root') && !b.querySelector('svg')) return !b.classList.contains('MuiButton-contained');
  return false;
};
const ownAll = (li, sel) => [...li.querySelectorAll(sel)].filter((n) => n.closest('li') === li);
const own = (li, sel) => ownAll(li, sel)[0] || null;
function webiCommentItems() {
  const main = webiHere()?.querySelector('main');
  if (!main) return null;
  return [...main.querySelectorAll('li')].filter((li) => onScreen(li) && own(li, 'img') && own(li, 'p') && own(li, '[role=group]'));
}
const commentLikeBtn = (li) => ownAll(li, 'button').find((b) => WEBI_ICONS.like.some((p) => iconOf(b).startsWith(p))) || null;
function webiComments() {
  const items = webiCommentItems();
  if (!items) return null;
  return items
    .map((li, i) => {
      const who = ownAll(li, 'a').find((a) => !a.querySelector('img') && txt(a));
      const group = own(li, '[role=group]');
      const hidden = [...group.querySelectorAll(':scope > span[aria-hidden]')];
      const like = commentLikeBtn(li);
      const likes = like ? parseInt(txt(like.parentElement?.nextElementSibling), 10) : NaN;
      return {
        i,
        webi: true,
        user: txt(who),
        href: who ? new URL(who.href).pathname : '',
        avatar: (own(li, 'img')?.src || '').replace(/-large\./, '-t50x50.'),
        at: txt(group.querySelector('[role=button]')),
        when: txt(hidden[hidden.length - 1]),
        body: ownAll(li, 'p').map((p) => p.textContent.trim()).filter(Boolean).join('\n'),
        canLike: !!like,
        liked: isOn(like),
        likes: Number.isFinite(likes) ? likes : 0,
      };
    })
    .filter((c) => c.user && c.body);
}
function webiCommentAt(i) {
  const li = webiCommentItems()?.[i];
  (li && own(li, '[role=group]'))?.querySelector('[role=button]')?.click();
}
function webiCommentLike(i) {
  const li = webiCommentItems()?.[i];
  const b = li && commentLikeBtn(li);
  b?.click();
  return !!b;
}

function readBadge(b) {
  const a = b.querySelector('.soundTitle__title');
  const u = b.querySelector('.soundTitle__username');
  return { href: hrefOf(a), title: txt(a), sub: txt(u), subHref: hrefOf(u), art: artOf(b), playable: !!b.querySelector('.sc-button-play') };
}

const plainText = (s) => {
  const t = String(s || '');
  if (!/<[a-z!/]|&[a-z#0-9]+;/i.test(t)) return t.trim();
  const d = new DOMParser().parseFromString(t.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (d.body.textContent || '').trim();
};
function readTrack() {
  const path = location.pathname.replace(/\/$/, '');
  const details = scDetails();
  const a = details.get(path) || details.get(noSecret(path));
  if (!a || a.kind !== 'track') {
    if (webiDoc()?.querySelector('main')) quickGiveUp = true;
    return null;
  }
  const hero = document.querySelector('.fullListenHero .soundTitle__title');
  const fresh = !!hero && txt(hero) === txt({ textContent: a.title });
  const u = a.user || {};
  trackArtist = (u.permalink_url || '').replace(/^https?:\/\/[^/]+/, '');
  const tags = [];
  if (a.genre) tags.push(a.genre.trim());
  for (const m of (a.tag_list || '').matchAll(/"([^"]+)"|(\S+)/g)) tags.push((m[1] || m[2]).trim());
  const webiList = fresh ? null : webiComments();
  const comments = webiList || (fresh ? [...document.querySelectorAll('.commentsList__item')] : []).map((li, i) => ({
    i,
    user: txt(li.querySelector('.commentItem__usernameLink')),
    href: hrefOf(li.querySelector('.commentItem__usernameLink')),
    avatar: artOf(li.querySelector('.commentItem__avatar')),
    at: txt(li.querySelector('.commentItem__timestampLink')),
    when: txt(li.querySelector('.commentItem__createdAt [aria-hidden]')),
    body: txt(li.querySelector('.commentItem__body')),
  })).filter((c) => c.user && c.body);
  const badges = (sel) => (fresh ? [...document.querySelectorAll(`${sel} .soundBadge`)] : []).map(readBadge).filter((x) => x.href && x.title);
  return {
    kind: 'track',
    id: a.id,
    href: path,
    url: noSecret(a.permalink_url),
    link: (a.permalink_url || '').split(/[?#]/)[0],
    title: a.title || '',
    art: bigArt(a.artwork_url || u.avatar_url),
    artist: { name: u.username || '', href: (u.permalink_url || '').replace(/^https?:\/\/[^/]+/, ''), avatar: (u.avatar_url || '').replace(/-large\./, '-t200x200.'), verified: !!u.verified, followers: num(u.followers_count) },
    date: a.display_date || a.release_date || a.created_at || '',
    dur: num(a.full_duration || a.duration),
    plays: num(a.playback_count),
    likes: num(a.likes_count),
    reposts: num(a.reposts_count),
    commentCount: num(a.comment_count),
    commentable: a.commentable !== false,
    description: plainText(a.description),
    tags: [...new Set(tags.filter(Boolean))].slice(0, 8),
    wave: a.waveform_url || '',
    liked: isOn(trackBtn('like')),
    reposted: isOn(trackBtn('repost')),
    following: isOn(trackBtn('follow')),
    canFollow: !!trackBtn('follow'),
    canQueue: !!trackBtn('queue'),
    comments,
    commentsHere: fresh ? !!document.querySelector('.commentsList, .commentForm') : !!webiList || !webiDoc(),
    related: badges('.relatedSoundsModule'),
    inSets: badges('.soundInSetsModule'),
  };
}

const PROFILE_TABS = 'popular-tracks|tracks|albums|sets|reposts';
const PROFILE_PATH = new RegExp(`^/([^/]+)(/(${PROFILE_TABS}))?/?$`);
const NOT_PERSON = /^\/(you|discover|stream|feed|upload|search|settings|messages|notifications|charts|logout|signin|signup|login|terms-of-use|pages|jobs|premium|pro|people|stations|mobile|go|artists|creators|imprint|popular|tags|n|charts|for-artists|next|gift|apps|connect)(\/|$)/i;
const isProfilePath = (p) => PROFILE_PATH.test(p) && !NOT_PERSON.test(p);

const nymoriOf = new Map();
function nymoriFor(scId) {
  if (!scId || !api.social) return null;
  const key = String(scId);
  if (!nymoriOf.has(key)) {
    nymoriOf.set(key, undefined);
    api.social.call('scLookup', key).then(
      (p) => nymoriOf.set(key, p && p.id ? { id: String(p.id), name: String(p.name || ''), avatar: String(p.avatar || '') } : null),
      () => nymoriOf.set(key, null)
    );
  }
  return nymoriOf.get(key) || null;
}
api.on('account', () => nymoriOf.clear());

function readProfile() {
  const m = PROFILE_PATH.exec(location.pathname);
  const header = document.querySelector('.profileHeader');
  const main = document.querySelector('.userMain');
  if (!m || !header || !main) return null;
  const details = scDetails();
  const u = details.get(`/${m[1]}`) || details.get(`/${m[1].toLowerCase()}`);
  if (!u || u.kind !== 'user') return null;
  if (txt(header.querySelector('.profileHeaderInfo__userName')).indexOf(txt({ textContent: u.username })) < 0) return null;
  const base = `/${u.permalink || m[1]}`;
  const items = [...main.querySelectorAll('.soundList__item .sound')].map((sound) => {
    const titleA = sound.querySelector('.soundTitle__title');
    const userA = sound.querySelector('.soundTitle__username');
    const label = sound.getAttribute('aria-label') || '';
    const href = hrefOf(titleA);
    const model = details.get(href.split('?')[0]);
    const kind = model
      ? model.kind === 'track' ? 'Track' : model.is_album || /^(album|ep|single|compilation)$/.test(model.set_type || '') ? 'Album' : 'Playlist'
      : sound.classList.contains('track') || /^track/i.test(label) ? 'Track' : /^album/i.test(label) ? 'Album' : 'Playlist';
    return {
      href,
      title: txt(titleA),
      sub: txt(sound.querySelector('.soundTitle__usernameText')),
      subHref: hrefOf(userA),
      art: artOf(sound.querySelector('.sound__artwork')),
      kind,
      when: txt(sound.querySelector('.soundTitle__uploadTime time span[aria-hidden]')),
      playable: !!sound.querySelector('.sc-button-play'),
      ...detailsOf(model),
    };
  }).filter((i) => i.href && i.title);
  if (!items.length && main.querySelector('.sc-loading, .loading, .soundList__placeholder')) return null;
  const tabs = [...document.querySelectorAll('.userInfoBar__tabs a')].map((a) => ({ label: txt(a), href: hrefOf(a) })).filter((t) => t.href && t.label);
  const follow = document.querySelector('.userInfoBar .sc-button-follow, .profileHeader .sc-button-follow');
  const people = (sel) =>
    [...document.querySelectorAll(`${sel} .userBadge`)].map((b) => {
      const a = b.querySelector('.userBadge__usernameLink');
      return { href: hrefOf(a), title: txt(a), art: artOf(b), round: true, verified: b.classList.contains('m-verified'), sub: b.querySelector('.sc-ministats-item[title*="follower"]')?.getAttribute('title') || '' };
    }).filter((p) => p.href && p.title);
  const place = [u.city, u.country_code && new Intl.DisplayNames(['en'], { type: 'region' }).of(u.country_code)].filter(Boolean).join(', ');
  return {
    kind: 'profile',
    base,
    tab: m[3] || '',
    name: u.username || m[1],
    fullName: (u.full_name || '').trim(),
    avatar: (u.avatar_url || '').replace(/-large\./, '-t500x500.'),
    banner: u.visuals?.visuals?.[0]?.visual_url || '',
    verified: !!u.verified,
    place,
    followers: num(u.followers_count),
    following: num(u.followings_count),
    tracks: num(u.track_count),
    bio: plainText(u.description),
    links: [...document.querySelectorAll('.web-profiles a')].map((a, i) => ({ label: txt(a), i })).filter((l) => l.label),
    tabs,
    items,
    canFollow: !!follow,
    following_: isOn(follow),
    fans: people('.relatedArtistsModule'),
    nymori: nymoriFor(u.id),
  };
}

const SET_PATH = /^\/([^/]+)\/sets\/([^/]+)(\/s-[A-Za-z0-9]+)?\/?$/;
const isSetPath = (p) => SET_PATH.test(p) && !NOT_PERSON.test(p);
const pathOf = (u) => (u || '').replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0];
const SET_SEL = {
  like: '.listenEngagement__footer .sc-button-like, .systemPlaylistDetails__controls .sc-button-like',
  repost: '.listenEngagement__footer .sc-button-repost',
  queue: '.listenEngagement__footer .sc-button-queue, .systemPlaylistDetails__controls .sc-button-queue',
  follow: '.l-about-left .sc-button-follow, .userBadge .sc-button-follow',
  play: '.fullListenHero .sc-button-play, .systemPlaylistHero .sc-button-play',
};
const setBtn = (kind) => document.querySelector(SET_SEL[kind]);
const SET_LABEL = { album: 'Album', ep: 'EP', single: 'Single', compilation: 'Compilation' };
function soundsById() {
  modelStores();
  const store = scFound.sound;
  const out = new Map();
  if (!store) return out;
  for (const m of Object.values(store)) {
    const a = m?.attributes;
    if (a?.id && a.title) out.set(a.id, a);
  }
  return out;
}
const stubAsked = new Map();
const STUB_BATCH = 6;
const STUB_GIVE_UP = 10000;
function fillStubs(ids) {
  const store = scFound.sound;
  if (!store) return;
  let n = 0;
  for (const id of ids) {
    if (n >= STUB_BATCH) break;
    if (stubAsked.has(id)) continue;
    const m = store[id];
    if (typeof m?.fetch !== 'function') continue;
    stubAsked.set(id, Date.now());
    n++;
    try {
      m.fetch();
    } catch {}
  }
}
function readPlaylist() {
  const path = location.pathname.replace(/\/$/, '');
  const details = scDetails();
  const a = details.get(path) || details.get(noSecret(path));
  if (!a || a.kind !== 'playlist') return null;
  const heroTitle = document.querySelector('.fullListenHero .soundTitle__title');
  if (!heroTitle || txt(heroTitle) !== txt({ textContent: a.title })) return null;
  const u = a.user || {};
  const owner = pathOf(u.permalink_url);
  trackArtist = owner;
  const list = a.tracks || [];
  const known = list.some((t) => !t.title) ? soundsById() : null;
  const tracks = list.map((t, i) => {
    const s = t.title ? t : known?.get(t.id);
    if (!s) {
      const at = stubAsked.get(t.id);
      return at && Date.now() - at > STUB_GIVE_UP ? { i, id: t.id, gone: true } : { i, id: t.id, loading: true };
    }
    const su = s.user || {};
    return {
      i,
      id: s.id,
      title: s.title,
      href: pathOf(s.permalink_url),
      url: noSecret(s.permalink_url),
      art: (s.artwork_url || su.avatar_url || '').replace(/-large\./, '-t200x200.'),
      sub: su.username || '',
      subHref: pathOf(su.permalink_url),
      genre: (s.genre || '').trim(),
      plays: num(s.playback_count),
      likes: num(s.likes_count),
      dur: num(s.full_duration || s.duration),
      blocked: s.policy === 'BLOCK',
    };
  });
  fillStubs(tracks.filter((t) => t.loading).map((t) => t.id));
  const tags = [];
  if (a.genre) tags.push(a.genre.trim());
  for (const m of (a.tag_list || '').matchAll(/"([^"]+)"|(\S+)/g)) tags.push((m[1] || m[2]).trim());
  const firstArt = tracks.find((t) => t.art)?.art || '';
  const album = !!a.is_album || /^(album|ep|single|compilation)$/.test(a.set_type || '');
  const follow = setBtn('follow');
  return {
    kind: 'set',
    id: a.id,
    href: path,
    url: noSecret(a.permalink_url),
    link: (a.permalink_url || '').split(/[?#]/)[0],
    title: a.title || '',
    label: album ? SET_LABEL[a.set_type] || 'Album' : 'Playlist',
    art: bigArt(a.artwork_url || firstArt || u.avatar_url),
    private: a.sharing === 'private',
    artist: { name: u.username || '', href: owner, avatar: (u.avatar_url || '').replace(/-large\./, '-t200x200.'), verified: !!u.verified, followers: num(u.followers_count) },
    mine: !!owner && api.user()?.href === owner,
    date: a.release_date || a.display_date || a.published_at || a.created_at || '',
    updated: a.last_modified || '',
    count: num(a.track_count) ?? tracks.length,
    dur: num(a.duration),
    likes: num(a.likes_count),
    reposts: num(a.reposts_count),
    description: plainText(a.description),
    tags: [...new Set(tags.filter(Boolean))].slice(0, 8),
    liked: isOn(setBtn('like')),
    reposted: isOn(setBtn('repost')),
    canLike: !!setBtn('like'),
    canRepost: !!setBtn('repost'),
    canQueue: !!setBtn('queue'),
    canFollow: !!follow,
    following: isOn(follow),
    tracks,
  };
}

const MIX_PATH = /^\/discover\/sets\/[^/]+\/?$/;
const bgOf = (n) => /url\(["']?(.*?)["']?\)/.exec(n?.style.backgroundImage || '')?.[1] || '';
const smallArt = (d) => (d.artwork_url || d.user?.avatar_url || '').replace(/-large\./, '-t200x200.');
function readMix() {
  const hero = document.querySelector('.systemPlaylistHero');
  const title = txt(hero?.querySelector('.fullHero__titleTextText') || hero?.querySelector('.fullHero__titleTextLineBig'));
  if (!title) return null;
  const details = scDetails();
  const tracks = [...document.querySelectorAll('.systemPlaylistTrackList__item')].map((li, i) => {
    const a = li.querySelector('.trackItem__trackTitle');
    const u = li.querySelector('.trackItem__username');
    const href = hrefOf(a);
    const path = pathOf(href);
    const d = details.get(path) || {};
    return {
      i,
      id: d.id,
      title: d.title || txt(a),
      href,
      url: noSecret(d.permalink_url || location.origin + path),
      art: smallArt(d) || artOf(li),
      sub: d.user?.username || txt(u),
      subHref: hrefOf(u),
      genre: (d.genre || '').trim(),
      plays: num(d.playback_count),
      likes: num(d.likes_count),
      dur: num(d.full_duration || d.duration),
      blocked: !!li.querySelector('.trackItem.m-blocked, .trackItem.m-unavailable'),
    };
  }).filter((t) => t.href);
  if (!tracks.length && !document.querySelector('.systemPlaylistTrackList')) return null;
  const like = setBtn('like');
  return {
    kind: 'set',
    mix: true,
    id: location.pathname,
    href: location.pathname,
    url: location.origin + location.pathname,
    link: location.origin + location.pathname,
    title,
    label: /station/i.test(location.pathname) ? 'Station' : 'Mix',
    art: bgOf(hero.querySelector('.fullHero__artwork span.sc-artwork, span.sc-artwork')).replace(/-t\d+x\d+\./, '-t500x500.'),
    private: false,
    artist: { name: txt(hero.querySelector('.fullHero__titleTextLineSmall')), href: '' },
    mine: false,
    count: undefined,
    dur: undefined,
    likes: undefined,
    reposts: undefined,
    description: '',
    tags: [],
    liked: isOn(like),
    reposted: false,
    canLike: !!like,
    canRepost: false,
    canQueue: !!setBtn('queue'),
    canFollow: false,
    tracks,
  };
}

const notSide = (n) => !n.closest('.l-sidebar-right, .sidebarModule, .listenNetworkSidebar, .systemPlaylistHero');
const inContent = (sel) => [...document.querySelectorAll(`#content ${sel}`)].filter(notSide);
function readSound(s, details) {
  const t = s.querySelector('.soundTitle__title');
  const u = s.querySelector('.soundTitle__username');
  const href = hrefOf(t);
  const d = details.get(pathOf(href)) || {};
  const by = s.querySelector('.soundContext__usernameLink');
  const owner = d.user?.permalink_url ? pathOf(d.user.permalink_url) : hrefOf(u);
  const set = s.classList.contains('playlist');
  return {
    href,
    title: d.title || txt(t),
    sub: d.user?.username || txt(s.querySelector('.soundTitle__usernameText')),
    subHref: hrefOf(u),
    art: smallArt(d) || artOf(s.querySelector('.sound__artwork')),
    kind: set ? (d.is_album ? 'Album' : 'Playlist') : 'Track',
    genre: (d.genre || '').trim() || undefined,
    plays: num(d.playback_count),
    likes: num(d.likes_count),
    dur: num(d.full_duration || d.duration),
    tracks: num(d.track_count),
    year: set ? /^\d{4}/.exec(d.release_date || d.display_date || d.created_at || '')?.[0] : undefined,
    repost: by && owner && hrefOf(by) !== owner ? txt(by) : '',
    playable: true,
  };
}
function readPerson(b, details) {
  const a = b.querySelector('.userBadgeListItem__heading');
  const href = hrefOf(a);
  const d = details.get(href) || {};
  const f = num(d.followers_count);
  return {
    href,
    title: d.username || txt(a),
    sub: f === undefined ? '' : `${count(f)} ${f === 1 ? 'follower' : 'followers'}`,
    art: (d.avatar_url || '').replace(/-large\./, '-t300x300.') || artOf(b),
    round: true,
    verified: !!d.verified,
  };
}
const TAB_LABEL = {
  library: 'Overview', likes: 'Likes', sets: 'Playlists', albums: 'Albums', stations: 'Stations', following: 'Following',
  followers: 'Followers', history: 'History', comments: 'Comments', recommended: 'Related tracks', reposts: 'Reposts',
  tracks: 'Tracks', 'popular-tracks': 'Popular', playlists: 'Playlists',
};
const nameOf = (path, details) => details.get(path)?.username || decodeURIComponent(path.slice(1));
const LIST_PAGES = [
  { re: /^\/(feed|stream)\/?$/, head: () => ['Feed', 'New from people you follow'] },
  { re: /^\/you\/history\/?$/, head: () => ['History', 'What you’ve played lately'] },
  { re: /^\/you\/following\/?$/, head: () => ['Following', 'People you follow'] },
  { re: /^\/you\/stations\/?$/, head: () => ['Stations', 'Stations you’ve liked'] },
  { re: /^\/charts(\/[^/]+)*\/?$/, head: () => ['Charts', 'What’s big on SoundCloud right now'] },
  { re: /^\/tags\/([^/]+)(\/[^/]+)?\/?$/, head: (m) => [`#${decodeURIComponent(m[1])}`, 'Tracks with this tag'] },
  {
    re: /^\/([^/]+)\/sets\/([^/]+)\/(likes|reposts)\/?$/,
    head: (m, d) => [m[3] === 'likes' ? 'Liked by' : 'Reposted by', details(d, `/${m[1]}/sets/${m[2]}`)],
  },
  {
    re: /^\/([^/]+)\/([^/]+)\/(recommended|sets|likes|reposts)\/?$/,
    guard: NOT_ARTIST,
    head: (m, d) => [{ recommended: 'Related tracks', sets: 'In playlists', likes: 'Liked by', reposts: 'Reposted by' }[m[3]], details(d, `/${m[1]}/${m[2]}`)],
  },
  {
    re: /^\/([^/]+)\/(likes|followers|following)\/?$/,
    guard: NOT_PERSON,
    head: (m, d) => {
      const n = nameOf(`/${m[1]}`, d);
      return [{ likes: `Liked by ${n}`, followers: `${n}’s followers`, following: `Followed by ${n}` }[m[2]], ''];
    },
  },
];
function details(d, path) {
  const a = d.get(path);
  return a ? `${a.title}${a.user?.username ? ` · ${a.user.username}` : ''}` : '';
}
const listPage = (p) => LIST_PAGES.find((x) => x.re.test(p) && !x.guard?.test(p));
function readList() {
  const page = listPage(location.pathname);
  if (!page) return null;
  const d = scDetails();
  const [title, sub] = page.head(page.re.exec(location.pathname), d);
  const tracks = inContent('.sound').filter((s) => !s.parentElement.closest('.sound')).map((s) => readSound(s, d)).filter((t) => t.href && t.title);
  const people = inContent('.userBadgeListItem').map((b) => readPerson(b, d)).filter((p) => p.href && p.title);
  const shelves = readShelves('#content .mixedSelectionModule', '.mixedSelectionModule__titleText');
  const tiles = inContent('.playableTile').filter((t) => !t.closest('.mixedSelectionModule')).map(readTile).filter((i) => i.href && i.title);
  const tabs = inContent('.g-tabs-link').map((a) => {
    const href = hrefOf(a);
    const seg = href.split('?')[0].replace(/\/$/, '').split('/').pop();
    const label = /^\/tags\/[^/]+\/?$/.test(href.split('?')[0]) ? 'New' : TAB_LABEL[seg] || txt(a);
    return { label, href, on: a.classList.contains('active') || href.split('?')[0] === location.pathname };
  }).filter((t) => t.href);
  const empty = !tracks.length && !people.length && !shelves.length && !tiles.length;
  if (empty && (!document.querySelector('#content .lazyLoadingList') || document.querySelector('#content .loading, #content .sc-loading'))) return null;
  return { kind: 'list', title, sub, tabs, tracks, people, shelves, tiles };
}

const ROUTES = [
  { match: MIX_PATH, read: readMix },
  { match: /^\/(discover)?\/?$/, read: readHome },
  { match: /^\/search(\/(sounds|people|albums|sets))?\/?$/, read: readSearch },
  { match: /^\/you\/library\/?$/, read: readLibrary },
  { match: /^\/you\/likes\/?$/, read: () => readCategory('likes') },
  { match: /^\/you\/sets\/?$/, read: () => readCategory('sets') },
  { match: /^\/you\/albums\/?$/, read: () => readCategory('albums') },
  { match: { test: isSetPath }, read: readPlaylist },
  { match: { test: isProfilePath }, read: readProfile },
  { match: { test: isTrackPath }, read: readTrack },
  { match: { test: (p) => !!listPage(p) }, read: readList },
];

function scItem(href) {
  for (const a of document.querySelectorAll(`a[href="${CSS.escape(href)}"]`)) {
    if (host.contains(a)) continue;
    const item = a.closest('.playableTile, .sound, .searchList__item, .userItem, .soundBadge, .trackItem');
    if (item) return item;
  }
  return null;
}
let playAfterNav = 0;
function playItem(href) {
  const b = scItem(href)?.querySelector('.sc-button-play');
  if (b) return b.click();
  // Not on SoundCloud's page (e.g. an old like): open the song and start it there.
  api.navigate(href);
  clearInterval(playAfterNav);
  const path = href.split('?')[0];
  const until = Date.now() + 10000;
  playAfterNav = setInterval(() => {
    if (Date.now() > until) return clearInterval(playAfterNav);
    if (location.pathname !== path) return;
    const btn = trackBtn('play');
    if (!btn) return;
    clearInterval(playAfterNav);
    if (!btn.classList.contains('sc-button-pause')) btn.click();
  }, 250);
}
function go(href) {
  if (href) api.navigate(href);
}

const scMax = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);
function syncScroll() {
  const max = view.scrollHeight - view.clientHeight;
  scrollTo(0, max > 0 ? Math.round((view.scrollTop / max) * scMax()) : 0);
}
const WARM_TRIES = 20;
const WARM_DWELL = 1200;
let warmedFor = '';
let warmTries = 0;
let warming = false;
let warmTried = new WeakSet();
const bare = () =>
  [...document.querySelectorAll('span.sc-artwork')].filter(
    (s) => !s.style.backgroundImage && !warmTried.has(s) && s.getClientRects().length,
  );
function warmImages(key) {
  if (warmedFor !== key) {
    warmedFor = key;
    warmTries = 0;
    warmTried = new WeakSet();
  }
  if (warming || warmTries >= WARM_TRIES) return;
  const span = bare()[0];
  if (!span) return;
  warmTries++;
  warming = true;
  span.scrollIntoView({ block: 'center' });
  setTimeout(() => {
    warmTried.add(span);
    for (const s of bare()) {
      const r = s.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) warmTried.add(s);
    }
    warming = false;
    syncScroll();
  }, WARM_DWELL);
}

const PLAY = 'M8 5.1v13.8a1 1 0 0 0 1.5.9l10.6-6.9a1 1 0 0 0 0-1.7L9.5 4.2A1 1 0 0 0 8 5.1';
const PAUSE = 'M7 4h3.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1m6.5 0H17a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1';
const VERIFIED = 'M23 12l-2.4-2.8.3-3.7-3.6-.8-1.9-3.2L12 3 8.6 1.5 6.7 4.7l-3.6.8.3 3.7L1 12l2.4 2.8-.3 3.7 3.6.8 1.9 3.2L12 21l3.4 1.5 1.9-3.2 3.6-.8-.3-3.7zm-12.9 4.6-3.8-3.8 1.4-1.4 2.4 2.4 6-6 1.4 1.4z';

function artBox(item, cls) {
  const box = el('div', `cover ${cls || ''} ${item.round ? 'round' : ''}`.trim());
  if (item.art) {
    const img = el('img');
    img.src = item.art;
    img.alt = '';
    img.loading = 'lazy';
    box.appendChild(img);
  } else {
    box.appendChild(el('span', 'ph', (item.title || '?').slice(0, 1)));
  }
  return box;
}
function playBtn(item, cls) {
  const b = el('button', `pb ${cls || ''}`.trim(), icon(PLAY));
  b.type = 'button';
  b.title = 'Play';
  b.dataset.href = item.href;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    playItem(item.href);
    setTimeout(paintPlaying, 300);
  });
  return b;
}
function subLink(item) {
  const s = el(item.subHref ? 'a' : 'span', 'sub', item.sub || '');
  if (item.subHref) {
    s.addEventListener('click', (e) => {
      e.stopPropagation();
      go(item.subHref);
    });
  }
  return s;
}

function card(item) {
  const c = el('div', `card ${item.round ? 'person' : ''}`.trim());
  c.dataset.href = item.href;
  const art = artBox(item);
  if (item.playable) art.appendChild(playBtn(item));
  c.append(art, el('div', 'ttl', item.title), subLink(item));
  if (item.verified) c.querySelector('.ttl').appendChild(icon(VERIFIED));
  c.addEventListener('click', () => go(item.href));
  return c;
}

function shelf(s) {
  const head = el('div', 'shelf-head', el('h2', '', s.title));
  const grid = el('div', 'grid');
  s.items.forEach((i) => grid.appendChild(card(i)));
  return el('section', 'shelf', head, grid);
}

function greeting() {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const name = api.user()?.name;
  return name ? `${part}, ${name}` : part;
}

function header(title, subtitle, ...extra) {
  const escape = el('button', 'sc-toggle', 'SoundCloud’s version');
  escape.type = 'button';
  escape.title = 'Show SoundCloud’s own page instead';
  escape.addEventListener('click', () => {
    scOwnFor = location.href;
    update();
  });
  return el('header', 'v-head', el('div', 'v-titles', el('h1', '', title), subtitle ? el('p', 'v-sub', subtitle) : null), ...extra, escape);
}

function row(item, i) {
  const r = el('div', 'row');
  r.dataset.href = item.href;
  const art = artBox(item, 'sm');
  art.appendChild(playBtn(item, 'sm'));
  const meta = el('div', 'info', el('div', 'ttl', item.title), subLink(item));
  const kind = el('span', `kind k-${(item.kind || '').toLowerCase()}`, item.kind || '');
  r.append(el('span', 'num', String(i + 1)), art, meta, item.tag ? el('span', 'tag', item.tag) : el('span'), kind, el('span', 'when', item.when || ''));
  r.addEventListener('click', () => go(item.href));
  return r;
}

let kept = new Map();
let keeping = null;
function keep(key, make) {
  if (keeping && !keeping.has(key)) {
    const old = kept.get(key);
    const node = old || make();
    keeping.set(key, node);
    return node;
  }
  return make();
}

const clock = (ms) => {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const count = (n) => (n === undefined ? '' : compact.format(n));
const stat = (ic, n, title) => {
  const s = el('span', 'stat');
  if (n !== undefined) {
    s.append(icon(ic), count(n));
    s.title = `${n.toLocaleString()} ${title}`;
  }
  return s;
};

function listRow(item, i, songs) {
  const r = el('div', 'row trow');
  r.dataset.href = item.href;
  const art = artBox(item, 'sm');
  art.appendChild(playBtn(item, 'sm'));
  const tag = songs ? item.genre : item.year;
  r.append(
    el('span', 'num', String(i + 1)),
    art,
    el('div', 'info', el('div', 'ttl', item.title), subLink(item)),
    tag ? el('span', 'tag', tag) : el('span', 'tag empty-tag'),
    songs ? stat('play', item.plays, 'plays') : el('span', 'stat', item.tracks === undefined ? '' : `${item.tracks} ${item.tracks === 1 ? 'track' : 'tracks'}`),
    stat('heart', item.likes, 'likes'),
    el('span', 'dur', clock(item.dur))
  );
  r.addEventListener('click', () => go(item.href));
  return r;
}
function listHead(songs) {
  return el(
    'div',
    'row trow rows-head',
    el('span', 'num', '#'),
    el('span'),
    el('span', '', 'Title'),
    el('span', 'tag', songs ? 'Genre' : 'Year'),
    el('span', 'stat', songs ? 'Plays' : 'Tracks'),
    el('span', 'stat', 'Likes'),
    el('span', 'dur', icon('clock'))
  );
}
function gridCard(item, songs) {
  const sub = item.year && !songs ? `${item.sub} · ${item.year}` : item.sub;
  const c = card({ ...item, sub });
  const bits = [songs ? (item.plays === undefined ? '' : `${count(item.plays)} plays`) : item.tracks === undefined ? '' : `${item.tracks} tracks`, clock(item.dur)].filter(Boolean);
  if (bits.length) c.appendChild(el('div', 'card-meta', bits.join(' · ')));
  return c;
}

const VIEW_KEY = 'nymori.libraryView';
const views = (() => {
  try {
    return JSON.parse(localStorage.getItem(VIEW_KEY)) || {};
  } catch {
    return {};
  }
})();
const viewOf = (id) => views[id] || (id === 'likes' ? 'list' : 'grid');
function viewToggle(id) {
  const box = el('div', 'view-toggle');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Show as');
  for (const [mode, ic, label] of [['list', 'rows', 'List'], ['grid', 'grid', 'Grid']]) {
    const b = el('button', `vt ${viewOf(id) === mode ? 'is-on' : ''}`.trim(), icon(ic));
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', String(viewOf(id) === mode));
    b.addEventListener('click', () => {
      views[id] = mode;
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify(views));
      } catch {}
      redraw();
    });
    box.appendChild(b);
  }
  return box;
}

const catOf = (id) => CATEGORIES.find((c) => c.id === id);

function catTile(c, items) {
  const t = el('button', `cat cat-${c.id}`);
  t.type = 'button';
  const arts = items.map((i) => i.art).filter(Boolean).slice(0, 3);
  const fan = el('div', 'cat-fan');
  arts.forEach((a, n) => {
    const img = el('img');
    img.src = a;
    img.alt = '';
    img.style.setProperty('--n', String(n));
    fan.appendChild(img);
  });
  t.append(
    fan,
    el('span', 'cat-badge', icon(c.icon)),
    el('span', 'cat-text', el('span', 'cat-ttl', c.title), el('span', 'cat-sub', c.sub))
  );
  t.addEventListener('click', () => go(c.href));
  return t;
}

function catChips(current) {
  const chips = el('div', 'chips cat-chips');
  for (const c of CATEGORIES) {
    const b = el('button', `chip ${c.id === current ? 'is-on' : ''}`.trim(), icon(c.icon), c.title);
    b.type = 'button';
    b.addEventListener('click', () => go(c.href));
    chips.appendChild(b);
  }
  return chips;
}

// All your likes, fetched from SoundCloud in one go, so old likes are a sort or a search away
// instead of a long scroll that makes SoundCloud load them 24 at a time.
const allLikes = { items: null, loading: false, failed: false, at: 0, user: '' };
const LIKES_FRESH = 10 * 60 * 1000;
function likeItem(x) {
  const t = x?.track;
  const href = pathOf(t?.permalink_url);
  if (!href || !t.title) return null;
  const d = detailsOf(t);
  if (!d.year) delete d.year;
  return {
    href,
    title: t.title,
    sub: t.user?.username || '',
    subHref: pathOf(t.user?.permalink_url),
    art: String(t.artwork_url || t.user?.avatar_url || '').replace(/-large\./, '-t200x200.'),
    round: false,
    playable: true,
    ...d,
  };
}
function clientId() {
  if (!scClientId) {
    for (const e of performance.getEntriesByType('resource')) {
      const m = /^https:\/\/api-v2\.soundcloud\.com\/[^#]*[?&]client_id=([\w-]+)/.exec(e.name);
      if (m) scClientId = m[1];
    }
  }
  return scClientId;
}
async function loadAllLikes(force = false) {
  const me = api.user()?.href || '';
  if (!me || allLikes.loading) return;
  if (!force && allLikes.items && allLikes.user === me && Date.now() - allLikes.at < LIKES_FRESH) return;
  const cid = clientId();
  if (!cid) return;
  allLikes.loading = true;
  allLikes.failed = false;
  try {
    const who = await fetch(`https://api-v2.soundcloud.com/resolve?${new URLSearchParams({ url: `https://soundcloud.com${me}`, client_id: cid })}`).then((r) => (r.ok ? r.json() : null));
    if (!Number.isFinite(who?.id)) throw new Error('no user');
    const items = [];
    const seen = new Set();
    let next = `https://api-v2.soundcloud.com/users/${who.id}/track_likes?${new URLSearchParams({ limit: '200', linked_partitioning: '1', client_id: cid })}`;
    for (let page = 0; next && page < 100; page++) {
      const r = await fetch(next);
      if (!r.ok) throw new Error(`likes ${r.status}`);
      const j = await r.json();
      for (const x of j.collection || []) {
        const it = likeItem(x);
        if (it && !seen.has(it.href)) {
          seen.add(it.href);
          items.push(it);
        }
      }
      next = typeof j.next_href === 'string' && j.next_href.startsWith('https://api-v2.soundcloud.com/') ? j.next_href : '';
      if (next && !/[?&]client_id=/.test(next)) next += `${next.includes('?') ? '&' : '?'}client_id=${cid}`;
    }
    Object.assign(allLikes, { items, at: Date.now(), user: me });
  } catch (e) {
    console.warn('[nymori] loading all likes failed', e);
    allLikes.failed = true;
  } finally {
    allLikes.loading = false;
    if (location.pathname.startsWith('/you/likes')) redraw();
  }
}

const SORT_KEY = 'nymori.likesSort';
let likesSort = (() => {
  try {
    return localStorage.getItem(SORT_KEY) === 'oldest' ? 'oldest' : 'recent';
  } catch {
    return 'recent';
  }
})();
const LIKES_PAGE = 200;
let likesLimit = LIKES_PAGE;
let likesLimitFor = '';
// 'all' shows the full fetched list (sorting or searching); 'dom' shows what SoundCloud's page has loaded,
// which keeps playing inside your likes queue.
function likesMode(m) {
  if (m.id !== 'likes') return 'dom';
  const q = (filters.get('likes') || '').trim();
  return (likesSort === 'oldest' || q) && allLikes.items ? 'all' : 'dom';
}
function sortToggle() {
  const box = el('div', 'view-toggle sort-toggle');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Sort');
  for (const [mode, label] of [['recent', 'Recent'], ['oldest', 'Oldest']]) {
    const b = el('button', `vt txt ${likesSort === mode ? 'is-on' : ''}`.trim(), label);
    b.type = 'button';
    b.title = mode === 'recent' ? 'Newest likes first' : 'Oldest likes first';
    b.setAttribute('aria-pressed', String(likesSort === mode));
    b.addEventListener('click', () => {
      likesSort = mode;
      try {
        localStorage.setItem(SORT_KEY, mode);
      } catch {}
      view.scrollTop = 0;
      redraw();
    });
    box.appendChild(b);
  }
  return box;
}

const filters = new Map();
let filterBox = null;
function filterInput(page) {
  if (!filterBox || filterBox.dataset.page !== page) {
    const input = el('input', 'filter-in');
    input.type = 'search';
    input.placeholder = 'Filter';
    input.spellcheck = false;
    input.value = filters.get(page) || '';
    input.addEventListener('input', () => {
      filters.set(page, input.value);
      redraw();
    });
    filterBox = el('label', 'filter', icon('search'), input);
    filterBox.dataset.page = page;
  }
  return filterBox;
}
const matches = (item, q) => !q || `${item.title} ${item.sub} ${item.genre || ''}`.toLowerCase().includes(q);

function catHero(c, m, shown) {
  const first = shown.find((i) => i.playable !== false);
  const play = el('button', 'hero-play', icon(PLAY), el('span', '', 'Play'));
  play.type = 'button';
  play.disabled = !first;
  play.addEventListener('click', () => first && playItem(first.href));
  const escape = el('button', 'sc-toggle', 'SoundCloud’s version');
  escape.type = 'button';
  escape.title = 'Show SoundCloud’s own page instead';
  escape.addEventListener('click', () => {
    scOwnFor = location.href;
    update();
  });
  return el(
    'header',
    `hero hero-${c.id}`,
    el('div', 'hero-art', icon(c.icon)),
    el('div', 'hero-text', el('span', 'hero-eyebrow', 'Library'), el('h1', '', c.title), el('p', 'v-sub', c.sub)),
    el('div', 'hero-actions', play, filterInput(c.id), refreshBtn(), escape)
  );
}

function emptyState(c) {
  const text = c.id === 'likes' ? 'Songs you like show up here.' : c.id === 'sets' ? 'Playlists you make or save show up here.' : 'Albums you save show up here.';
  return el('div', 'empty', el('span', 'empty-ic', icon(c.icon)), el('p', '', text));
}

const WAVE_BARS = 160;
const waves = new Map();
function waveFor(url) {
  if (!url || !/^https:\/\/wave\.sndcdn\.com\//.test(url)) return null;
  const have = waves.get(url);
  if (Array.isArray(have)) return have;
  if (!have) {
    waves.set(
      url,
      fetch(url)
        .then((r) => r.json())
        .then((w) => {
          const s = w.samples || [];
          const max = w.height || Math.max(1, ...s);
          const bars = Array.from({ length: WAVE_BARS }, (_, i) => {
            const part = s.slice(Math.floor((i * s.length) / WAVE_BARS), Math.floor(((i + 1) * s.length) / WAVE_BARS));
            return part.length ? Math.max(...part) / max : 0;
          });
          waves.set(url, bars);
          for (const n of view.querySelectorAll('.wave')) if (n.dataset.url === url) fillWave(n, bars);
        })
        .catch(() => waves.delete(url))
    );
  }
  return null;
}
function waveSvg(bars) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${WAVE_BARS * 4} 100`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', bars.map((h, i) => {
    const bh = Math.max(3, h * 100);
    return `M${i * 4} ${100 - bh}h3v${bh}h-3z`;
  }).join(''));
  svg.appendChild(p);
  return svg;
}
function fillWave(box, bars) {
  box.querySelector('.wave-base').replaceChildren(waveSvg(bars));
  box.querySelector('.wave-done').replaceChildren(waveSvg(bars));
  box.classList.add('ready');
}

const isCurrent = (m) => {
  const s = api.state();
  return !!s?.url && noSecret(s.url) === m.url;
};
let starting = null;
function scPlayButton(m) {
  return trackBtn('play', m) || scItem(m.href)?.querySelector('.sc-button-play') || null;
}
function startTrack(m) {
  if (isCurrent(m)) return api.cmd('toggle');
  if (starting?.url === m.url && Date.now() < starting.until) return;
  const b = scPlayButton(m);
  if (b) return b.click();
  starting = { url: m.url, until: Date.now() + 6000 };
  paintTrack();
  const page = location.href;
  const wait = setInterval(() => {
    const gone = location.href !== page;
    const btn = !gone && scPlayButton(m);
    if (btn || gone || Date.now() > starting.until) {
      clearInterval(wait);
      starting = null;
      btn?.click();
      setTimeout(paintTrack, 300);
    }
  }, 100);
}
function seekTrack(m, f) {
  if (isCurrent(m)) return api.cmd('seek', f);
  startTrack(m);
  const until = Date.now() + 4000;
  const wait = setInterval(() => {
    if (isCurrent(m) && api.state()?.duration) {
      clearInterval(wait);
      api.cmd('seek', f);
    } else if (Date.now() > until) clearInterval(wait);
  }, 150);
}

const dateFmt = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
const dateOf = (s) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : dateFmt.format(d);
};
function actBtn(ic, label, on, onClick) {
  const b = el('button', `t-act ${on ? 'is-on' : ''}`.trim(), icon(ic), el('span', '', label));
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-pressed', String(!!on));
  b.addEventListener('click', onClick);
  return b;
}
const copyLink = (m) => {
  const url = m.link || (location.origin + m.href);
  if (nymoriShell.copyLink?.(url)) toast('Link copied');
  else press('copy')();
};
const press = (kind) => () => {
  trackBtn(kind)?.click();
  setTimeout(update, 250);
};

function trackHero(m) {
  const hero = el('header', 't-hero');
  if (m.art) hero.style.setProperty('--art', `url("${m.art.replace(/["\\]/g, '')}")`);
  const art = artBox({ art: m.art, title: m.title }, 't-art');
  const play = el('button', 'hero-play t-play', icon(PLAY), el('span', '', 'Play'));
  play.type = 'button';
  play.addEventListener('click', () => {
    startTrack(m);
    setTimeout(paintTrack, 300);
  });
  const artist = el('a', 't-artist', m.artist.name);
  if (m.artist.verified) artist.appendChild(icon(VERIFIED));
  artist.addEventListener('click', () => go(m.artist.href));
  const meta = [dateOf(m.date), clock(m.dur)].filter(Boolean).join(' · ');
  const stats = el(
    'div',
    't-stats',
    stat('play', m.plays, 'plays'),
    stat('heart', m.likes, 'likes'),
    stat('repeat', m.reposts, 'reposts'),
    stat('M4 4h16v12H6l-2 2zm2 2v8h12V6z', m.commentCount, 'comments')
  );
  const escape = el('button', 'sc-toggle', 'SoundCloud’s version');
  escape.type = 'button';
  escape.title = 'Show SoundCloud’s own page instead';
  escape.addEventListener('click', () => {
    scOwnFor = location.href;
    update();
  });
  const actions = el(
    'div',
    't-actions',
    play,
    actBtn(m.liked ? 'heart' : 'heartLine', m.liked ? 'Liked' : 'Like', m.liked, press('like')),
    actBtn('repeat', m.reposted ? 'Reposted' : 'Repost', m.reposted, press('repost')),
    m.canQueue ? actBtn('queue', 'Next up', false, press('queue')) : null,
    m.id ? actBtn('playlistAdd', 'Add to playlist', false, () => openAtp(m)) : null,
    actBtn(LINK, 'Copy link', false, () => copyLink(m)),
    escape
  );
  hero.append(
    el('div', 't-bg'),
    el('div', 't-top', art, el('div', 't-text', el('span', 'hero-eyebrow', 'Track'), el('h1', '', m.title), artist, meta ? el('p', 'v-sub', meta) : null, stats)),
    trackWave(m),
    actions
  );
  return hero;
}

function trackWave(m) {
  const box = el('div', 'wave', el('div', 'wave-base'), el('div', 'wave-done'), el('span', 'wave-time'));
  box.dataset.url = m.wave;
  box.title = 'Jump to this point';
  const bars = waveFor(m.wave);
  if (bars) fillWave(box, bars);
  box.addEventListener('click', (e) => {
    const r = box.getBoundingClientRect();
    seekTrack(m, (e.clientX - r.left) / r.width);
    setTimeout(paintTrack, 300);
  });
  return box;
}

function artistCard(m) {
  const a = m.artist;
  const card = el('div', 't-card t-artist-card');
  const pic = artBox({ art: a.avatar, title: a.name, round: true }, 't-avatar');
  const name = el('div', 'ttl', a.name);
  if (a.verified) name.appendChild(icon(VERIFIED));
  const follow = el('button', `t-follow ${m.following ? 'is-on' : ''}`.trim(), m.following ? 'Following' : 'Follow');
  follow.type = 'button';
  follow.addEventListener('click', (e) => {
    e.stopPropagation();
    press('follow')();
  });
  card.append(pic, el('div', 'info', name, el('span', 'sub', a.followers === undefined ? '' : `${count(a.followers)} ${a.followers === 1 ? 'follower' : 'followers'}`)), m.canFollow ? follow : null);
  card.addEventListener('click', () => go(a.href));
  return card;
}

function commentRow(c) {
  const r = el('div', 't-comment');
  const pic = artBox({ art: c.avatar, title: c.user, round: true }, 't-cav');
  const who = el('a', 't-cuser', c.user);
  who.addEventListener('click', () => go(c.href));
  const head = el('div', 't-chead', who);
  if (c.at) {
    const at = el('button', 't-cat', c.at);
    at.type = 'button';
    at.title = `Play from ${c.at}`;
    at.addEventListener('click', () => {
      if (c.webi) webiCommentAt(c.i);
      else document.querySelectorAll('.commentsList__item')[c.i]?.querySelector('.commentItem__timestampLink')?.click();
      setTimeout(paintTrack, 300);
    });
    head.append(el('span', 't-cdot', 'at'), at);
  }
  if (c.when) head.append(el('span', 't-cwhen', c.when));
  r.append(pic, el('div', 't-cbody', head, el('p', '', c.body)));
  if (c.canLike) {
    const n = el('span', '', c.likes ? count(c.likes) : '');
    const like = el('button', `t-clike${c.liked ? ' is-on' : ''}`, icon(c.liked ? 'heart' : 'heartLine'), n);
    like.type = 'button';
    like.title = c.liked ? 'Unlike this comment' : 'Like this comment';
    like.setAttribute('aria-pressed', String(!!c.liked));
    const show = (on, likes) => {
      like.classList.toggle('is-on', on);
      like.title = on ? 'Unlike this comment' : 'Like this comment';
      like.setAttribute('aria-pressed', String(on));
      like.replaceChildren(icon(on ? 'heart' : 'heartLine'), el('span', '', likes ? count(likes) : ''));
    };
    like.addEventListener('click', () => {
      const wasOn = like.classList.contains('is-on');
      const was = parseInt(like.textContent, 10) || 0;
      if (!webiCommentLike(c.i)) return;
      show(!wasOn, Math.max(0, was + (wasOn ? -1 : 1)));
      setTimeout(() => {
        const now = webiComments()?.[c.i];
        if (now && now.user === c.user && now.body === c.body) show(now.liked, now.likes);
        paintTrack();
      }, 1500);
    });
    r.append(like);
  }
  return r;
}

function aboutCard(m) {
  if (!m.description && !m.tags.length) return null;
  const about = el('section', `t-card t-about${m.description ? '' : ' only-tags'}`);
  if (m.description) about.appendChild(el('p', 't-desc', m.description));
  if (m.tags.length) {
    const tags = el('div', 't-tags');
    for (const t of m.tags) {
      const b = el('button', 't-tag', el('i', '', '#'), t);
      b.title = `More tracks tagged ${t}`;
      b.type = 'button';
      b.addEventListener('click', () => go(`/tags/${encodeURIComponent(t.toLowerCase().replace(/\s+/g, '-'))}`));
      tags.appendChild(b);
    }
    about.appendChild(tags);
  }
  return about;
}

function renderTrack(m) {
  const left = el('div', 't-main');
  const about = aboutCard(m);
  if (about) left.appendChild(about);
  const title = m.commentCount ? `${m.commentCount.toLocaleString()} ${m.commentCount === 1 ? 'comment' : 'comments'}` : 'Comments';
  const list = el('div', 't-comments');
  m.comments.forEach((c) => list.appendChild(keep(`cm|${JSON.stringify(c)}`, () => commentRow(c))));
  if (!m.comments.length) list.appendChild(el('p', 'v-sub', !m.commentsHere && m.commentCount ? 'The comments are on SoundCloud’s version of this page.' : m.commentable ? (m.commentCount ? 'Loading comments…' : 'No comments yet.') : 'Comments are turned off for this track.'));
  left.appendChild(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', title)), list));

  const side = el('aside', 't-side', artistCard(m));
  if (m.related.length) {
    const rows = el('div', 'rows');
    m.related.forEach((r, i) => rows.appendChild(keep(`rel|${JSON.stringify(r)}`, () => sideRow(r))));
    side.appendChild(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Related tracks')), rows));
  }
  if (m.inSets.length) {
    const grid = el('div', 'grid t-sets');
    m.inSets.forEach((s) => grid.appendChild(keep(`set|${JSON.stringify(s)}`, () => card(s))));
    side.appendChild(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Appears in')), grid));
  }
  return [trackHero(m), el('div', 't-body', left, side)];
}
function sideRow(item) {
  const r = el('div', 'row t-rel');
  r.dataset.href = item.href;
  const art = artBox(item, 'sm');
  if (item.playable) art.appendChild(playBtn(item, 'sm'));
  r.append(art, el('div', 'info', el('div', 'ttl', item.title), subLink(item)));
  r.addEventListener('click', () => go(item.href));
  return r;
}

function paintTrack() {
  const m = lastModel;
  if (!m || m.kind !== 'track' || view.hidden) return;
  const s = api.state();
  const cur = isCurrent(m);
  const pos = cur ? position() : 0;
  const f = cur && s.duration ? Math.max(0, Math.min(1, pos / s.duration)) : 0;
  for (const w of view.querySelectorAll('.wave')) {
    if (Math.abs(f - (w._f ?? -1)) * (w.clientWidth || 1) >= 0.5) {
      w._f = f;
      w.style.setProperty('--done', `${(f * 100).toFixed(3)}%`);
    }
    w.classList.toggle('is-current', cur);
    const t = cur ? `${clock(pos * 1000) || '0:00'} / ${clock(s.duration * 1000)}` : clock(m.dur);
    const te = w.querySelector('.wave-time');
    if (te.textContent !== t) te.textContent = t;
  }
  const play = view.querySelector('.t-play');
  if (play) {
    const on = cur && s.playing;
    play.querySelector('svg path').setAttribute('d', on ? PAUSE : PLAY);
    const loading = !cur && starting?.url === m.url;
    play.querySelector('span').textContent = on ? 'Pause' : cur ? 'Resume' : loading ? 'Loading…' : 'Play';
    play.classList.toggle('is-loading', loading);
  }
}

function profileHero(m) {
  const hero = el('header', 't-hero p-hero');
  const bg = m.banner || m.avatar;
  if (bg) hero.style.setProperty('--art', `url("${bg.replace(/["\\]/g, '')}")`);
  if (m.banner) hero.classList.add('has-banner');
  const pic = artBox({ art: m.avatar, title: m.name, round: true }, 'p-avatar');
  const name = el('h1', '', m.name);
  if (m.verified) name.appendChild(icon(VERIFIED));
  const statLink = (n, label, href) => {
    const a = el('a', 'p-stat', el('b', '', count(n)), ` ${label}`);
    a.addEventListener('click', () => go(href));
    return n === undefined ? null : a;
  };
  const actions = el('div', 't-actions');
  if (m.canFollow) {
    const f = el('button', `t-follow big ${m.following_ ? 'is-on' : ''}`.trim(), m.following_ ? 'Following' : 'Follow');
    f.type = 'button';
    f.addEventListener('click', () => {
      document.querySelector('.userInfoBar .sc-button-follow, .profileHeader .sc-button-follow')?.click();
      setTimeout(update, 250);
    });
    actions.appendChild(f);
  }
  if (m.nymori) {
    const n = el('button', 't-act p-nymori', icon('user'), el('span', '', 'nymori profile'));
    n.type = 'button';
    n.title = `${m.nymori.name} on nymori`;
    n.addEventListener('click', () => socialHooks.open?.({ page: 'profile', id: m.nymori.id }));
    actions.appendChild(n);
  }
  const escape = el('button', 'sc-toggle', 'SoundCloud’s version');
  escape.type = 'button';
  escape.title = 'Show SoundCloud’s own page instead';
  escape.addEventListener('click', () => {
    scOwnFor = location.href;
    update();
  });
  actions.appendChild(escape);
  const subLine = [m.fullName && m.fullName !== m.name ? m.fullName : '', m.place].filter(Boolean).join(' · ');
  hero.append(
    el('div', 't-bg'),
    el(
      'div',
      't-top',
      pic,
      el(
        'div',
        't-text',
        el('span', 'hero-eyebrow', 'Profile'),
        name,
        subLine ? el('p', 'v-sub', subLine) : null,
        el('div', 'p-stats', statLink(m.followers, 'followers', `${m.base}/followers`), statLink(m.following, 'following', `${m.base}/following`), statLink(m.tracks, m.tracks === 1 ? 'track' : 'tracks', `${m.base}/tracks`))
      )
    ),
    actions
  );
  return hero;
}

function profileRow(item, i) {
  const r = el('div', 'row trow p-row');
  r.dataset.href = item.href;
  const art = artBox(item, 'sm');
  if (item.playable) art.appendChild(playBtn(item, 'sm'));
  const sub = item.subHref && item.sub ? subLink(item) : el('span', 'sub', item.when || '');
  const kind = item.kind === 'Track' ? (item.genre ? el('span', 'tag', item.genre) : el('span', 'tag empty-tag')) : el('span', `kind k-${item.kind.toLowerCase()}`, item.kind);
  r.append(
    el('span', 'num', String(i + 1)),
    art,
    el('div', 'info', el('div', 'ttl', item.title), sub),
    kind,
    item.kind === 'Track' ? stat('play', item.plays, 'plays') : el('span', 'stat', item.tracks === undefined ? '' : `${item.tracks} ${item.tracks === 1 ? 'track' : 'tracks'}`),
    stat('heart', item.likes, 'likes'),
    el('span', 'dur', clock(item.dur))
  );
  r.addEventListener('click', () => go(item.href));
  return r;
}

function renderProfile(m) {
  const out = [profileHero(m)];
  if (m.tabs.length) {
    const chips = el('div', 'chips p-tabs');
    for (const t of m.tabs) {
      const here = t.href.replace(/\/$/, '').toLowerCase() === location.pathname.replace(/\/$/, '').toLowerCase();
      const c = el('button', `chip ${here ? 'is-on' : ''}`.trim(), t.label);
      c.type = 'button';
      c.addEventListener('click', () => go(t.href));
      chips.appendChild(c);
    }
    out.push(chips);
  }
  const list = el('div', 'rows');
  m.items.forEach((item, i) => list.appendChild(keep(`p|${i}|${JSON.stringify(item)}`, () => profileRow(item, i))));
  if (!m.items.length) list.appendChild(el('p', 'v-sub no-match', 'Nothing here yet.'));
  const side = el('aside', 't-side');
  if (m.bio || m.links.length) {
    const about = el('section', `t-card t-about${m.bio ? '' : ' only-tags'}`);
    if (m.bio) about.appendChild(el('p', 't-desc', m.bio));
    if (m.links.length) {
      const links = el('div', 't-tags');
      for (const l of m.links) {
        const b = el('button', 't-tag', l.label);
        b.type = 'button';
        b.addEventListener('click', () => document.querySelectorAll('.web-profiles a')[l.i]?.click());
        links.appendChild(b);
      }
      about.appendChild(links);
    }
    side.appendChild(about);
  }
  if (m.fans.length) {
    const rows = el('div', 'rows');
    for (const p of m.fans) {
      const r = el('div', 'row t-rel');
      const art = artBox(p, 'sm');
      r.append(art, el('div', 'info', el('div', 'ttl', p.title), el('span', 'sub', p.sub)));
      r.addEventListener('click', () => go(p.href));
      rows.appendChild(keep(`fan|${JSON.stringify(p)}`, () => r));
    }
    side.appendChild(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Fans also like')), rows));
  }
  out.push(el('div', 't-body', el('div', 't-main', list), side));
  return out;
}

const isNow = (url) => {
  const s = api.state();
  return !!url && !!s?.url && noSecret(s.url) === url;
};
function setItem(t) {
  const same = (li) => noSecret(pathOf(li?.querySelector('.trackItem__trackTitle')?.getAttribute('href'))) === noSecret(t.href);
  const items = [...document.querySelectorAll('.trackList__item, .systemPlaylistTrackList__item')];
  return same(items[t.i]) ? items[t.i] : items.find(same) || null;
}
let setStarting = null;
function playSetTrack(t) {
  if (isNow(t.url)) return api.cmd('toggle');
  const hit = () => setItem(t)?.querySelector('.sc-button-play');
  const b = hit();
  if (b) return b.click();
  const page = location.href;
  setStarting = { url: t.url, until: Date.now() + 8000 };
  paintSet();
  const wait = setInterval(() => {
    const gone = location.href !== page;
    const btn = !gone && hit();
    if (btn || gone || Date.now() > setStarting.until) {
      clearInterval(wait);
      setStarting = null;
      btn?.click();
      if (!gone) syncScroll();
      setTimeout(paintSet, 300);
    } else {
      scrollTo(0, scMax());
      dispatchEvent(new Event('scroll'));
    }
  }, 250);
}
function playSet(m) {
  if (m.tracks.some((t) => isNow(t.url))) return api.cmd('toggle');
  const b = setBtn('play');
  if (b) b.click();
  else if (m.tracks[0] && !m.tracks[0].loading) playSetTrack(m.tracks[0]);
}
const pressSet = (kind) => () => {
  setBtn(kind)?.click();
  setTimeout(update, 250);
};
const EDIT = 'M3 17.2V21h3.8l11-11-3.8-3.8zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8z';
const LINK = 'M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0M8.5 20a4.5 4.5 0 0 1-3.2-7.7l2.1-2.1 1.4 1.4-2.1 2.1a2.5 2.5 0 0 0 3.5 3.5l2.1-2.1 1.4 1.4-2.1 2.1A4.5 4.5 0 0 1 8.5 20m8-5.8-1.4-1.4 2.1-2.1a2.5 2.5 0 0 0-3.5-3.5l-2.1 2.1-1.4-1.4 2.1-2.1a4.5 4.5 0 0 1 6.4 6.4z';
const LOCK = 'M17 9V7A5 5 0 0 0 7 7v2a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2M9 7a3 3 0 0 1 6 0v2H9z';

function setHero(m) {
  const hero = el('header', 't-hero s-hero');
  if (m.art) hero.style.setProperty('--art', `url("${m.art.replace(/["\\]/g, '')}")`);
  const art = artBox({ art: m.art, title: m.title }, 't-art');
  const play = el('button', 'hero-play s-play', icon(PLAY), el('span', '', 'Play'));
  play.type = 'button';
  play.disabled = !m.tracks.length;
  play.addEventListener('click', () => {
    playSet(m);
    setTimeout(paintSet, 300);
  });
  const artist = el('a', 't-artist', m.artist.name);
  if (m.artist.verified) artist.appendChild(icon(VERIFIED));
  if (m.artist.href) artist.addEventListener('click', () => go(m.artist.href));
  else artist.classList.add('is-plain');
  const meta = [m.count === undefined ? '' : `${m.count.toLocaleString()} ${m.count === 1 ? 'track' : 'tracks'}`, clock(m.dur), dateOf(m.date)].filter(Boolean).join(' · ');
  const eyebrow = el('span', 'hero-eyebrow', m.label);
  if (m.private) eyebrow.append(el('span', 's-private', icon(LOCK), 'Private'));
  const escape = el('button', 'sc-toggle', 'SoundCloud’s version');
  escape.type = 'button';
  escape.title = 'Show SoundCloud’s own page instead';
  escape.addEventListener('click', () => {
    scOwnFor = location.href;
    update();
  });
  const actions = el(
    'div',
    't-actions',
    play,
    m.canLike ? actBtn(m.liked ? 'heart' : 'heartLine', m.liked ? 'Liked' : 'Like', m.liked, pressSet('like')) : null,
    m.canRepost ? actBtn('repeat', m.reposted ? 'Reposted' : 'Repost', m.reposted, pressSet('repost')) : null,
    m.canQueue ? actBtn('queue', 'Next up', false, pressSet('queue')) : null,
    actBtn(LINK, 'Copy link', false, () => copyLink(m)),
    m.mine
      ? actBtn(EDIT, 'Edit', false, () => {
          scOwnFor = location.href;
          update();
          setTimeout(() => document.querySelector('.listenEngagement .sc-button-edit')?.click(), 300);
        })
      : null,
    escape
  );
  hero.append(
    el('div', 't-bg'),
    el(
      'div',
      't-top',
      art,
      el('div', 't-text', eyebrow, el('h1', '', m.title), artist, meta ? el('p', 'v-sub', meta) : null, el('div', 't-stats', stat('heart', m.likes, 'likes'), stat('repeat', m.reposts, 'reposts')))
    ),
    actions
  );
  return hero;
}

function setRow(t) {
  if (t.gone) {
    return el('div', 'row trow s-row s-wait s-gone', el('span', 'num', String(t.i + 1)), el('div', 'cover sm s-gone-art'), el('div', 'info', el('div', 'ttl', 'Track unavailable'), el('span', 'sub', 'Removed, private or blocked where you are')), el('span'), el('span'), el('span'), el('span'));
  }
  if (t.loading) {
    return el('div', 'row trow s-row s-wait', el('span', 'num', String(t.i + 1)), el('div', 'sk s-sk-art'), el('div', 'info', el('div', 'sk sk-line'), el('div', 'sk sk-line short')), el('span'), el('span'), el('span'), el('span'));
  }
  const r = el('div', `row trow s-row${t.blocked ? ' is-blocked' : ''}`);
  r.dataset.url = t.url;
  r.title = t.blocked ? 'Not available in your country' : '';
  const art = artBox(t, 'sm');
  const pb = el('button', 'pb sm', icon(PLAY));
  pb.type = 'button';
  pb.title = 'Play';
  art.appendChild(pb);
  const ttl = el('a', 'ttl', t.title);
  ttl.title = 'Open track page';
  ttl.addEventListener('click', (e) => {
    e.stopPropagation();
    go(t.href);
  });
  r.append(
    el('span', 'num', String(t.i + 1)),
    art,
    el('div', 'info', ttl, subLink(t)),
    t.genre ? el('span', 'tag', t.genre) : el('span', 'tag empty-tag'),
    stat('play', t.plays, 'plays'),
    stat('heart', t.likes, 'likes'),
    el('span', 'dur', clock(t.dur))
  );
  r.addEventListener('click', () => {
    playSetTrack(t);
    setTimeout(paintSet, 300);
  });
  return r;
}

function renderSet(m) {
  const list = el('div', 'rows s-list', listHead(true));
  m.tracks.forEach((t) => list.appendChild(keep(`s|${t.i}|${JSON.stringify(t)}`, () => setRow(t))));
  if (!m.tracks.length) list.appendChild(el('p', 'v-sub no-match', m.mine ? 'Nothing here yet. Add songs from any track page.' : 'Nothing here yet.'));
  if (m.mix) return [setHero(m), el('div', 't-body s-solo', el('div', 't-main', list))];
  const side = el('aside', 't-side', artistCard(m));
  const about = aboutCard(m);
  if (about) side.appendChild(about);
  return [setHero(m), el('div', 't-body', el('div', 't-main', list), side)];
}

function listChips(tabs) {
  const chips = el('div', 'chips');
  for (const t of tabs) {
    const c = el('button', `chip ${t.on ? 'is-on' : ''}`.trim(), t.label);
    c.type = 'button';
    c.addEventListener('click', () => go(t.href));
    chips.appendChild(c);
  }
  return chips;
}
function renderList(m) {
  const out = [header(m.title, m.sub)];
  if (m.tabs.length > 1) out.push(listChips(m.tabs));
  for (const s of m.shelves) out.push(shelf(s));
  if (m.tiles.length) {
    const grid = el('div', 'grid');
    for (const t of m.tiles) grid.appendChild(keep(`c|${JSON.stringify(t)}`, () => card(t)));
    out.push(m.tracks.length ? el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Recently played')), grid) : grid);
  }
  if (m.people.length) {
    const grid = el('div', 'grid people');
    for (const p of m.people) grid.appendChild(keep(`p|${JSON.stringify(p)}`, () => card(p)));
    out.push(grid);
  }
  if (m.tracks.length) {
    const list = el('div', 'rows', listHead(true));
    m.tracks.forEach((t, i) =>
      list.appendChild(
        keep(`t|${i}|${JSON.stringify(t)}`, () => {
          const r = listRow(t, i, t.kind === 'Track');
          if (t.kind !== 'Track') r.querySelector('.info').appendChild(el('span', 'l-ctx', t.kind));
          if (t.repost) r.querySelector('.info').appendChild(el('span', 'l-ctx', icon('repeat'), t.repost));
          return r;
        })
      )
    );
    out.push(m.tiles.length ? el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Tracks')), list) : list);
  }
  if (!m.tracks.length && !m.people.length && !m.shelves.length && !m.tiles.length) out.push(el('div', 'empty', el('p', '', 'Nothing here yet.')));
  return out;
}

function paintSet() {
  const m = lastModel;
  if (!m || m.kind !== 'set' || view.hidden) return;
  const s = api.state();
  const now = s?.url ? noSecret(s.url) : '';
  let here = false;
  for (const r of view.querySelectorAll('.s-row[data-url]')) {
    const on = !!now && r.dataset.url === now;
    here ||= on;
    r.classList.toggle('is-playing', on);
    r.classList.toggle('is-loading', !on && setStarting?.url === r.dataset.url);
    const p = r.querySelector('.pb svg path');
    const d = on && s.playing ? PAUSE : PLAY;
    if (p && p.getAttribute('d') !== d) p.setAttribute('d', d);
  }
  const play = view.querySelector('.s-play');
  if (play) {
    const on = here && s.playing;
    play.querySelector('svg path').setAttribute('d', on ? PAUSE : PLAY);
    play.querySelector('span').textContent = on ? 'Pause' : here ? 'Resume' : 'Play';
  }
}

const RENDER = {
  track: renderTrack,
  set: renderSet,
  list: renderList,
  profile: renderProfile,
  home(m) {
    const friends = socialHooks.homeShelf?.();
    return [header(greeting(), 'Fresh picks from SoundCloud, for you.'), ...(friends ? [friends] : []), ...m.sections.map(shelf)];
  },
  library(m) {
    const by = Object.fromEntries(m.cats.map((c) => [c.id, c.items]));
    const out = [
      header('Library', 'Your liked songs, playlists and albums.', refreshBtn()),
      el('div', 'cats', ...CATEGORIES.map((c) => catTile(c, by[c.id] || []))),
    ];
    if (by.likes?.length) out.push(shelf({ title: 'Recently liked', items: by.likes.slice(0, 6) }));
    if (by.sets?.length) out.push(shelf({ title: 'Your playlists', items: by.sets.slice(0, 6) }));
    return out;
  },
  category(m) {
    const c = catOf(m.id);
    const q = (filters.get(m.id) || '').trim().toLowerCase();
    const songs = m.id === 'likes';
    if (songs) loadAllLikes();
    const all = likesMode(m) === 'all';
    let source = m.items;
    if (all) source = likesSort === 'oldest' ? [...allLikes.items].reverse() : allLikes.items;
    else if (songs && likesSort === 'oldest') source = [...m.items].reverse();
    let shown = source.filter((i) => matches(i, q));
    const total = shown.length;
    if (all) {
      const limitKey = `${likesSort}|${q}`;
      if (limitKey !== likesLimitFor) {
        likesLimitFor = limitKey;
        likesLimit = LIKES_PAGE;
      }
      shown = shown.slice(0, likesLimit);
    }
    const out = [catHero(c, m, shown), el('div', 'cat-bar', catChips(m.id), songs ? sortToggle() : null, viewToggle(m.id))];
    if (songs && !all && (likesSort === 'oldest' || q)) {
      out.push(el('p', 'v-sub likes-note', allLikes.loading || (!allLikes.items && !allLikes.failed) ? 'Loading all your likes…' : 'Couldn’t load all your likes, so this only covers what’s loaded so far.'));
    }
    if (!m.items.length && !all) return [...out, emptyState(c)];
    if (!shown.length) return [...out, el('p', 'v-sub no-match', all ? `None of your likes match “${q}”.` : `Nothing matches “${q}” in what’s loaded so far.`)];
    if (viewOf(m.id) === 'list') {
      const list = el('div', 'rows', listHead(songs));
      shown.forEach((item, i) => list.appendChild(keep(`t|${i}|${JSON.stringify(item)}`, () => listRow(item, i, songs))));
      out.push(list);
    } else {
      const grid = el('div', 'grid');
      for (const item of shown) grid.appendChild(keep(`c|${JSON.stringify(item)}`, () => gridCard(item, songs)));
      out.push(grid);
    }
    if (all && total > shown.length) {
      const more = el('button', 'sc-toggle likes-more', `Show more (${(total - shown.length).toLocaleString()} left)`);
      more.type = 'button';
      more.addEventListener('click', () => {
        likesLimit += LIKES_PAGE * 2;
        redraw();
      });
      out.push(more);
    }
    return out;
  },
  search(m) {
    const out = [header(m.q ? `“${m.q}”` : 'Search', 'Search results')];
    if (m.tabs.length) {
      const chips = el('div', 'chips');
      for (const t of m.tabs) {
        const here = t.href.split('?')[0] === location.pathname;
        const c = el('button', `chip ${here ? 'is-on' : ''}`.trim(), t.label);
        c.type = 'button';
        c.addEventListener('click', () => go(t.href));
        chips.appendChild(c);
      }
      out.push(chips);
    }
    const [top, ...rest] = m.results;
    if (top) {
      const t = el('div', 'best');
      t.dataset.href = top.href;
      const art = artBox(top, 'lg');
      t.append(
        art,
        el('div', 'best-meta', el('span', 'kind', top.kind), el('div', 'best-ttl', top.title), subLink(top), playBtn(top, 'lg'))
      );
      t.addEventListener('click', () => go(top.href));
      out.push(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Top result')), t));
    }
    if (m.artists.length) {
      const grid = el('div', 'grid people');
      m.artists.forEach((a) => grid.appendChild(card(a)));
      out.push(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', 'Artists')), grid));
    }
    if (rest.length) {
      const list = el('div', 'rows');
      rest.forEach((r, i) => list.appendChild(row(r, i)));
      out.push(el('section', 'shelf', el('div', 'shelf-head', el('h2', '', top ? 'More results' : 'Results')), list));
    }
    return out;
  },
};

const ITEM_SEL = '.playableTile, .sound, .searchList__item, .userItem, .soundBadge, .trackItem';
function playingHrefs() {
  const set = new Set();
  for (const b of document.querySelectorAll('.sc-button-pause')) {
    const item = b.closest(ITEM_SEL);
    if (item) for (const a of item.querySelectorAll('a[href]')) set.add(a.getAttribute('href'));
  }
  const s = api.state();
  if (s?.playing && /^https:\/\/soundcloud\.com\//.test(s.url || '')) set.add(new URL(s.url).pathname);
  return set;
}
function paintPlaying() {
  const playing = playingHrefs();
  for (const n of view.querySelectorAll('[data-href]')) {
    if (n.classList.contains('pb')) continue;
    const on = playing.has(n.dataset.href);
    if (n.dataset.pp === String(on)) continue;
    n.dataset.pp = String(on);
    n.classList.toggle('is-playing', on);
    n.querySelector('.pb svg path')?.setAttribute('d', on ? PAUSE : PLAY);
  }
}

const friendImg = (u) => {
  const i = el('img');
  i.alt = '';
  i.referrerPolicy = 'no-referrer';
  if (/^https:\/\/cdn\.discordapp\.com\//.test(u.avatar || '')) i.src = u.avatar;
  return i;
};
const likedLine = (who) => {
  const names = who.slice(0, 2).map((u) => u.name);
  const more = who.length - names.length;
  return `Liked by ${names.join(names.length === 2 && !more ? ' and ' : ', ')}${more ? ` and ${more} other${more === 1 ? '' : 's'}` : ''}`;
};
function friendStack(who, max, more = true) {
  const box = el('span', 'flk');
  who.slice(0, max).forEach((u) => box.appendChild(friendImg(u)));
  if (more && who.length > max) box.appendChild(el('b', '', `+${who.length - max}`));
  box.title = likedLine(who);
  return box;
}
function heroLikes(who) {
  const line = el('div', 't-liked', friendStack(who, 4));
  const text = el('span', '', 'Liked by ');
  const shown = who.slice(0, 3);
  shown.forEach((u, i) => {
    const a = el('a', '', u.name);
    a.addEventListener('click', () => socialHooks.openProfile?.(u.id));
    text.append(a, i < shown.length - 2 ? ', ' : i === shown.length - 2 ? (who.length > 3 ? ', ' : ' and ') : '');
  });
  if (who.length > 3) text.append(` and ${who.length - 3} more`);
  line.appendChild(text);
  return line;
}
function paintFriendLikes() {
  if (!socialHooks.likedBy) return;
  const v = String(socialHooks.likesVersion());
  for (const n of view.querySelectorAll('.card[data-href], .row[data-href], .s-row[data-url]')) {
    if (n.dataset.flk === v) continue;
    n.dataset.flk = v;
    n.querySelector('.cover > .flk')?.remove();
    const path = n.dataset.href || (n.dataset.url || '').replace(/^https:\/\/soundcloud\.com/, '');
    const who = socialHooks.likedBy(path);
    const cover = n.querySelector('.cover');
    if (who.length && cover) cover.appendChild(n.classList.contains('card') ? friendStack(who, 3) : friendStack(who, 2, false));
  }
  const text = lastModel?.kind === 'track' ? view.querySelector('.t-hero .t-text') : null;
  if (text && text.dataset.flk !== v + location.pathname) {
    text.dataset.flk = v + location.pathname;
    text.querySelector('.t-liked')?.remove();
    const who = socialHooks.likedBy(location.pathname);
    if (who.length) text.appendChild(heroLikes(who));
  }
}

let scOwnFor = '';
socialHooks.scOwn = () => !!scOwnFor && scOwnFor === location.href && app.dataset.layout !== 'classic';
socialHooks.leaveScOwn = () => {
  scOwnFor = '';
  update();
};
let lastKey = '';
let lastJson = '';
let lastModel = null;
const LOADING = '\0loading';
const LOAD_WAIT = 8000;
const QUICK_WAIT = 2500;
let quickGiveUp = false;
let staleKey = '';
let staleSince = 0;
let waitKey = '';
let waitSince = 0;

function modalOpen() {
  for (const d of document.querySelectorAll('.modal, [role="dialog"][aria-modal="true"]')) {
    const r = d.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(d).visibility !== 'hidden') return true;
  }
  return false;
}

// Re-read SoundCloud's page only when its content changed (or every few seconds as a safety net).
let pageDirty = true;
let lastRead = 0;
let watched = null;
const contentObs = new MutationObserver(() => {
  pageDirty = true;
});
function watchContent() {
  const c = document.getElementById('content');
  if (c === watched) return;
  contentObs.disconnect();
  watched = c;
  pageDirty = true;
  if (c) contentObs.observe(c, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'href', 'title'] });
}
function paintExtras(model) {
  paintPlaying();
  paintFriendLikes();
  paintTrack();
  paintSet();
  if ((model.kind === 'list' || model.mix) && !warming && view.scrollHeight - view.clientHeight - view.scrollTop < 600 && document.querySelector('#content .lazyLoadingList')) {
    scrollTo(0, scMax());
    dispatchEvent(new Event('scroll'));
  }
}
// When SoundCloud loads more of a list, add the new songs instead of rebuilding the whole page.
function appendToCategory(model) {
  const old = lastModel;
  if (model.kind !== 'category' || old?.kind !== 'category' || old.id !== model.id) return false;
  if (likesMode(model) === 'all') return true;
  if ((filters.get(model.id) || '').trim() || (model.id === 'likes' && likesSort === 'oldest')) return false;
  if (model.items.length <= old.items.length || !old.items.length) return false;
  for (let i = 0; i < old.items.length; i++) if (old.items[i].href !== model.items[i].href) return false;
  const songs = model.id === 'likes';
  const list = viewOf(model.id) === 'list';
  const box = view.querySelector(list ? '.v-category .rows' : '.v-category .grid');
  if (!box) return false;
  for (let i = old.items.length; i < model.items.length; i++) {
    const item = model.items[i];
    const k = list ? `t|${i}|${JSON.stringify(item)}` : `c|${JSON.stringify(item)}`;
    const node = list ? listRow(item, i, songs) : gridCard(item, songs);
    kept.set(k, node);
    box.appendChild(node);
  }
  return true;
}

function update() {
  const r = ROUTES.find((x) => x.match.test(location.pathname));
  const why = !r ? 'other page' : app.dataset.layout === 'classic' ? 'classic layout' : pageState.active ? 'extension page'
    : scOwnFor === location.href ? 'asked for SoundCloud' : modalOpen() ? 'dialog open' : '';
  const off = !!why;
  view.dataset.showing = why || 'nymori';
  watchContent();
  const pageKey = location.pathname + location.search;
  if (!off && pageKey === lastKey && lastModel && !view.hidden && !pageDirty && Date.now() - lastRead < 3000) {
    paintExtras(lastModel);
    return;
  }
  pageDirty = false;
  lastRead = Date.now();
  let model = null;
  quickGiveUp = false;
  if (!off) {
    try {
      model = r.read();
    } catch (e) {
      console.error('[nymori] reading the page failed', e);
    }
  }
  const key = location.pathname + location.search;
  if (!model) {
    if (!off && lastKey !== key) {
      if (waitKey !== key) {
        waitKey = key;
        waitSince = Date.now();
      }
      if (Date.now() - waitSince < (quickGiveUp ? QUICK_WAIT : LOAD_WAIT)) {
        showLoading();
        return;
      }
    }
    if (!off && lastKey === key && !view.hidden) {
      if (staleKey !== key) {
        staleKey = key;
        staleSince = Date.now();
      }
      if (Date.now() - staleSince < LOAD_WAIT) return;
    }
    view.hidden = true;
    document.documentElement.classList.remove('cw-own-page');
    if (lastKey === LOADING) lastKey = '';
    return;
  }
  staleKey = '';
  waitKey = '';
  view.hidden = false;
  document.documentElement.classList.add('cw-own-page');
  const json = JSON.stringify(model);
  if (key !== lastKey || json !== lastJson) {
    if (key !== lastKey || !appendToCategory(model)) draw(model, key !== lastKey);
  }
  lastKey = key;
  lastJson = json;
  lastModel = model;
  paintExtras(model);
  if (json.includes('"art":""')) warmImages(key);
}
setInterval(update, 400);
setTimeout(update);
setInterval(() => {
  if (!view.hidden && lastModel?.kind === 'track' && state?.playing) paintTrack();
}, 125);
let seenHref = location.href;
setInterval(() => {
  if (location.href === seenHref) return;
  seenHref = location.href;
  update();
}, 50);
for (const k of ['pushState', 'replaceState']) {
  const orig = history[k];
  history[k] = function (...args) {
    const r = orig.apply(this, args);
    if (location.href !== seenHref) {
      seenHref = location.href;
      try {
        update();
      } catch (e) {
        console.error('[nymori] update failed', e);
      }
    }
    return r;
  };
}
addEventListener('popstate', () => setTimeout(update));

function showLoading() {
  if (lastKey !== LOADING) {
    const cards = Array.from({ length: 12 }, () => el('div', 'sk-card', el('div', 'sk sk-art'), el('div', 'sk sk-line'), el('div', 'sk sk-line short')));
    view.replaceChildren(el('div', 'v-page v-loading', el('div', 'sk sk-title'), el('div', 'sk-grid', ...cards)));
    view.scrollTop = 0;
    lastKey = LOADING;
    lastJson = '';
    lastModel = null;
  }
  view.hidden = false;
  document.documentElement.classList.add('cw-own-page');
}

function draw(model, newPage) {
  const scroll = newPage ? 0 : view.scrollTop;
  const focused = root.activeElement;
  if (newPage) kept = new Map();
  keeping = new Map();
  let parts;
  try {
    parts = RENDER[model.kind](model);
  } finally {
    kept = keeping;
    keeping = null;
  }
  view.replaceChildren(el('div', `v-page v-${model.kind}${newPage ? ' enter' : ''}`, ...parts));
  view.scrollTop = scroll;
  if (focused && focused.isConnected && root.activeElement !== focused) focused.focus({ preventScroll: true });
}
function redraw() {
  if (lastModel && !view.hidden) {
    draw(lastModel, false);
    paintPlaying();
  }
}

const noScrollbar = document.createElement('style');
noScrollbar.id = 'cw-no-scrollbar';
noScrollbar.textContent = 'html{scrollbar-width:none!important}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none!important;width:0!important}';
function pageScrollbar() {
  const hide = app.dataset.layout !== 'classic' &&
    (app.classList.contains('full-open') || app.classList.contains('social-open') || !view.hidden || !!pageState.active);
  barCover.hidden = !(app.dataset.layout !== 'classic' && (app.classList.contains('social-open') || !view.hidden || !!pageState.active));
  if (hide && !noScrollbar.isConnected) (document.head || document.documentElement).appendChild(noScrollbar);
  else if (!hide && noScrollbar.isConnected) noScrollbar.remove();
}
new MutationObserver(pageScrollbar).observe(app, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(pageScrollbar).observe(view, { attributes: true, attributeFilter: ['hidden'] });
api.on('pages', () => setTimeout(pageScrollbar));
api.on('pages', () => setTimeout(update));
api.on('layout', () => setTimeout(update));

view.addEventListener('scroll', () => {
  if (!view.hidden) syncScroll();
});
})();
