// nymori shell: the Admin page, for admin accounts only (the server checks every request too).
// Overview (how nymori is doing), People (find someone, ban, verify, clear their profile),
// Reports (people and wrong lyrics) and Extensions (the review queue).
// Shares shell.js's scope (api, el, icon, app, socialHooks); talks to the server through
// api.social like the Friends view.
(() => {
const S = api.social;
const av = el('div', 'social admin');
av.hidden = true;
app.appendChild(av);

let tab = 'overview';
let openedAt = '';
let person = null; // the person shown in People, or null for the list
let peopleQuery = { q: '', filter: 'recent' };
let refreshTimer = 0;
let seq = 0;

let account = S.account();
const isAdmin = () => !!account?.user?.admin;
const txt = (tag, cls, s) => el(tag, cls, s == null ? '' : String(s));
const num = (n) => Number(n || 0).toLocaleString();
const plural = (n, one, many = `${one}s`) => `${num(n)} ${Number(n) === 1 ? one : many}`;
function ago(t) {
  if (!t) return 'never';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
const date = (t) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function button(cls, label, onClick) {
  const b = el('button', `abtn ${cls || ''}`.trim(), label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
// Actions that are hard to undo ask twice: the first click turns the button into "Sure? Click again".
function sureButton(cls, label, onClick) {
  let armed = 0;
  const b = button(cls, label, async () => {
    if (!armed) {
      armed = setTimeout(() => {
        armed = 0;
        b.textContent = label;
        b.classList.remove('armed');
      }, 3000);
      b.textContent = 'Sure? Click again';
      b.classList.add('armed');
      return;
    }
    clearTimeout(armed);
    armed = 0;
    b.disabled = true;
    try {
      await onClick();
    } finally {
      b.disabled = false;
    }
  });
  return b;
}
function avatar(u, size = 36) {
  const i = el('img', 'aav');
  i.width = i.height = size;
  if (/^https:\/\/cdn\.discordapp\.com\//.test(u.avatar || '')) i.src = u.avatar;
  return i;
}
let statusTimer = 0;
function status(msg, bad) {
  const s = av.querySelector('.astatus');
  if (!s) return;
  s.textContent = msg;
  s.classList.toggle('bad', !!bad);
  s.classList.add('on');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => s.classList.remove('on'), 2600);
}
async function act(label, fn) {
  try {
    await fn();
    status(label);
    render(true);
  } catch (e) {
    status(e?.message || String(e), true);
  }
}

// ---- opening and closing

function openAdmin() {
  if (!isAdmin()) return;
  socialHooks.close?.();
  api.closePage();
  av.hidden = false;
  app.classList.add('social-open');
  openedAt = location.href;
  render();
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => tab === 'overview' && render(true), 30000);
  markActive();
}
function closeAdmin() {
  if (av.hidden) return;
  av.hidden = true;
  clearInterval(refreshTimer);
  if (!socialHooks.isOpen()) app.classList.remove('social-open');
  markActive();
}
socialHooks.openAdmin = openAdmin;
socialHooks.closeAdmin = closeAdmin;
socialHooks.isAdminOpen = () => !av.hidden;
socialHooks.isAdmin = isAdmin;
// Opening Friends (or anything that closes it) closes this too.
const openFriends = socialHooks.open;
socialHooks.open = (...a) => {
  closeAdmin();
  return openFriends?.(...a);
};
const closeFriends = socialHooks.close;
socialHooks.close = (...a) => {
  closeAdmin();
  return closeFriends?.(...a);
};
setInterval(() => {
  if (!av.hidden && location.href !== openedAt) closeAdmin();
}, 400);
api.on('pages', (p) => p.active && closeAdmin());
// The Admin tab shows only for admins; the account arrives (or changes) after the shell is drawn.
function setAccount(a) {
  const was = isAdmin();
  account = a;
  if (!isAdmin()) closeAdmin();
  if (was !== isAdmin()) renderNav();
}
api.on('account', setAccount);
S.call('account').then(setAccount, () => {});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || av.hidden || e.composedPath().some((n) => n.tagName === 'INPUT')) return;
  if (person) {
    person = null;
    render();
  } else closeAdmin();
});

// ---- drawing

const TABS = [
  ['overview', 'Overview'],
  ['people', 'People'],
  ['reports', 'Reports'],
  ['extensions', 'Extensions'],
];

async function render(quiet) {
  const my = ++seq;
  const body = el('div', 'abody');
  const head = el(
    'div',
    'ahead',
    el('div', 'atitle', txt('h1', '', 'Admin'), txt('p', '', 'Keep an eye on nymori and act on reports.')),
    button('', 'Refresh', () => render())
  );
  const tabs = el('div', 'atabs');
  for (const [id, label] of TABS) {
    const b = button(id === tab ? 'on' : '', label, () => {
      tab = id;
      person = null;
      render();
    });
    tabs.append(b);
  }
  if (!quiet) body.append(txt('div', 'aloading', 'Loading…'));
  const page = el('div', 'v-page enter apage', head, tabs, body, txt('div', 'astatus', ''));
  if (!quiet) av.replaceChildren(page);
  let content;
  try {
    content = await (tab === 'overview' ? overview() : tab === 'people' ? people() : tab === 'reports' ? reports() : extensions());
  } catch (e) {
    content = txt('div', 'aempty', `Couldn't load this: ${e?.message || e}`);
  }
  if (my !== seq) return; // something newer is being drawn
  if (quiet) {
    av.querySelector('.abody')?.replaceChildren(content);
    return;
  }
  body.replaceChildren(content);
}

function tile(label, value, sub, warn) {
  return el('div', `atile${warn ? ' warn' : ''}`, txt('b', '', value), txt('span', '', label), sub ? txt('small', '', sub) : null);
}

async function overview() {
  const s = await S.call('adminStats');
  const waiting = (s.reportedPeople || 0) + (s.reportedExtensions || 0) + (s.lyricsReports || 0);
  const grid = el(
    'div',
    'atiles',
    tile('People', num(s.users), `+${num(s.new24h)} today · +${num(s.new7d)} this week`),
    tile('Active today', num(s.active24h), `${num(s.active7d)} this week`),
    tile('Online now', num(s.online), `${num(s.playing)} playing`),
    tile('Listening along', num(s.listeningAlong), 'right now'),
    tile('Friendships', num(s.friendships), `${num(s.requests)} requests waiting`),
    tile('Reports waiting', num(waiting), `${num(s.reportedPeople)} people · ${num(s.reportedExtensions)} extensions · ${num(s.lyricsReports)} lyrics`, waiting > 0),
    tile('Extensions', num(s.extensions), `${num(s.pendingExtensions)} waiting for review`, s.pendingExtensions > 0),
    tile('Banned', num(s.banned), `${num(s.verified)} verified publishers`)
  );
  // Sign-ups, the last 14 days (today on the right).
  const max = Math.max(1, ...s.signupsByDay);
  const bars = el('div', 'achart');
  s.signupsByDay.forEach((n, i) => {
    const day = new Date(Date.now() - (13 - i) * 864e5);
    const b = el('div', 'acol', el('i', '', ''), txt('span', '', day.getDate()));
    b.firstChild.style.height = `${Math.max(2, (n / max) * 100)}%`;
    b.title = `${day.toLocaleDateString()}: ${n} new`;
    bars.append(b);
  });
  const top = el('div', 'alist');
  for (const t of s.topTracks || []) {
    top.append(el('div', 'arow', el('div', 'agrow', txt('b', '', t.title), txt('span', '', t.artist)), txt('small', '', `${plural(t.people, 'person', 'people')} · ${plural(t.plays, 'play')}`)));
  }
  if (!top.childNodes.length) top.append(txt('div', 'aempty', 'No plays this month yet.'));
  return el(
    'div',
    '',
    grid,
    el('div', 'acols', el('section', 'acard', txt('h3', '', 'Sign-ups, last 14 days'), bars), el('section', 'acard', txt('h3', '', 'Most played this month'), top)),
    txt('p', 'anote', `Updated ${new Date(s.at).toLocaleTimeString()}. Refreshes every 30 seconds while open.`)
  );
}

// ---- People

const FILTERS = [
  ['recent', 'Newest'],
  ['active', 'Recently active'],
  ['reported', 'Reported'],
  ['banned', 'Banned'],
  ['verified', 'Verified'],
];

async function people() {
  if (person) return personPage(person);
  const input = el('input', 'asearch');
  input.type = 'search';
  input.placeholder = 'Search by name, username or Discord id';
  input.value = peopleQuery.q;
  let t = 0;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      peopleQuery.q = input.value.trim();
      fillList();
    }, 300);
  });
  const chips = el('div', 'achips');
  for (const [id, label] of FILTERS) {
    chips.append(
      button(peopleQuery.filter === id ? 'chip on' : 'chip', label, () => {
        peopleQuery.filter = id;
        chips.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('on', FILTERS[i][0] === id));
        fillList();
      })
    );
  }
  const list = el('div', 'alist');
  async function fillList() {
    const q = { ...peopleQuery };
    const rows = await S.call('adminUsers', q.q, q.filter).catch((e) => (status(e.message, true), []));
    if (q.q !== peopleQuery.q || q.filter !== peopleQuery.filter) return;
    list.replaceChildren(
      ...rows.map((u) =>
        el(
          'button',
          'arow person',
          avatar(u),
          el('div', 'agrow', el('b', '', u.name, u.banned ? txt('em', 'bad', 'banned') : null, u.verified ? txt('em', 'ok', 'verified') : null, u.admin ? txt('em', '', 'admin') : null), txt('span', '', `@${u.username} · joined ${date(u.created)}`)),
          txt('small', u.reports ? 'warn' : '', u.reports ? `${u.reports} report${u.reports > 1 ? 's' : ''}` : `seen ${ago(u.lastSeen)}`)
        )
      )
    );
    list.querySelectorAll('.person').forEach((r, i) =>
      r.addEventListener('click', () => {
        person = rows[i].id;
        render();
      })
    );
    if (!rows.length) list.append(txt('div', 'aempty', 'Nobody matches.'));
  }
  await fillList();
  setTimeout(() => input.focus());
  return el('div', '', input, chips, list);
}

async function personPage(uid) {
  const u = await S.call('adminUser', uid);
  const back = button('', '← All people', () => {
    person = null;
    render();
  });
  const facts = el(
    'div',
    'afacts',
    ...[
      ['Discord id', u.id],
      ['Joined', date(u.created)],
      ['Last seen', ago(u.lastSeen)],
      ['Signed in on', `${u.sessions} device${u.sessions === 1 ? '' : 's'}`],
      ['Friends', u.friends],
      ['Profile', u.private ? 'friends only' : 'public'],
      ['SoundCloud', u.soundcloud || 'not linked'],
      ['Playing', u.nowPlaying ? `${u.nowPlaying.title} · ${u.nowPlaying.artist}` : 'nothing right now'],
    ].map(([k, v]) => el('div', '', txt('span', '', k), txt('b', '', v)))
  );
  const actions = el(
    'div',
    'aacts',
    button('', 'Open profile', () => socialHooks.open?.({ page: 'profile', id: u.id })),
    u.admin
      ? null
      : u.banned
        ? button('', 'Unban', () => act('Unbanned', () => S.call('adminBan', u.id, false)))
        : sureButton('danger', 'Ban', () => act('Banned: hidden everywhere, can’t sign in', () => S.call('adminBan', u.id, true))),
    button('', u.verified ? 'Remove verified' : 'Mark as verified publisher', () => act(u.verified ? 'No longer verified' : 'Verified', () => S.call('adminVerify', u.id, !u.verified))),
    u.bio ? sureButton('', 'Clear bio', () => act('Bio cleared', () => S.call('adminClear', u.id, { bio: true }))) : null,
    u.bannerImage ? sureButton('', 'Remove banner picture', () => act('Banner picture removed', () => S.call('adminClear', u.id, { banner: true }))) : null,
    u.sessions ? sureButton('', 'Sign out everywhere', () => act('Signed out everywhere', () => S.call('adminSignOut', u.id))) : null,
    u.reports.length ? button('', 'Dismiss reports', () => act('Reports dismissed', () => S.call('adminDismiss', u.id))) : null
  );
  const bio = u.bio ? el('section', 'acard', txt('h3', '', 'Bio'), txt('p', 'abio', u.bio)) : null;
  const banner = u.bannerImage ? el('section', 'acard', txt('h3', '', 'Banner picture'), Object.assign(el('img', 'abanner'), { src: u.bannerImage })) : null;
  const reps = el('section', 'acard', txt('h3', '', `Reports (${u.reports.length})`));
  for (const r of u.reports) reps.append(el('div', 'arow', el('div', 'agrow', txt('b', '', r.reason), txt('span', '', `by ${r.reporter} · ${ago(r.created)}`))));
  if (!u.reports.length) reps.append(txt('div', 'aempty', 'No reports.'));
  const exts = u.extensions.length
    ? el('section', 'acard', txt('h3', '', 'Published extensions'), ...u.extensions.map((x) => el('div', 'arow', el('div', 'agrow', txt('b', '', x.name), txt('span', '', `${x.id} · ${x.status} · ${num(x.installs)} installs`)))))
    : null;
  return el(
    'div',
    '',
    back,
    el('div', 'aperson', avatar(u, 64), el('div', 'agrow', el('h2', '', u.name, u.banned ? txt('em', 'bad', 'banned') : null, u.verified ? txt('em', 'ok', 'verified') : null, u.admin ? txt('em', '', 'admin') : null), txt('span', '', `@${u.username}`))),
    actions,
    facts,
    bio,
    banner,
    reps,
    exts
  );
}

// ---- Reports

async function reports() {
  const [people, lyrics] = await Promise.all([S.call('adminProfileReports').catch(() => null), S.call('adminLyrics')]);
  const box = el('div', '');
  const ppl = el('section', 'acard', txt('h3', '', 'Reported people'));
  for (const r of people || []) {
    ppl.append(
      el(
        'div',
        'arow',
        el('div', 'agrow', el('b', '', r.display_name || r.username, r.banned ? txt('em', 'bad', 'banned') : null), txt('span', '', `${r.reports} report${r.reports > 1 ? 's' : ''} · ${ago(r.last)} · ${r.reasons}`), r.bio ? txt('span', 'abio', `Bio: ${r.bio}`) : null),
        button('', 'Open', () => {
          tab = 'people';
          person = r.user_id;
          render();
        }),
        button('', 'Dismiss', () => act('Reports dismissed', () => S.call('adminDismiss', r.user_id)))
      )
    );
  }
  if (!people?.length) ppl.append(txt('div', 'aempty', 'No reports. 🎉'));
  const lyr = el('section', 'acard', txt('h3', '', 'Wrong lyrics'));
  for (const r of lyrics || []) {
    lyr.append(
      el(
        'div',
        'arow',
        el('div', 'agrow', txt('b', '', r.title || r.url), txt('span', '', `${r.artist || ''} · ${r.reports} report${r.reports > 1 ? 's' : ''} · ${ago(r.last)}`)),
        button('', 'Open song', () => {
          closeAdmin();
          api.navigate(new URL(r.url).pathname);
        }),
        button('', 'Dismiss', () => act('Dismissed', () => S.call('adminDismissLyrics', r.url)))
      )
    );
  }
  if (!lyrics?.length) lyr.append(txt('div', 'aempty', 'No lyrics reports.'));
  box.append(ppl, lyr);
  return box;
}

// ---- Extensions

async function extensions() {
  const q = await S.call('adminQueue');
  const box = el('section', 'acard', txt('h3', '', 'Waiting for review, or reported'));
  for (const x of q) {
    const note = el('input', 'anote-in');
    note.placeholder = 'Why it was rejected (the author sees this)';
    box.append(
      el(
        'div',
        'arow ext',
        el(
          'div',
          'agrow',
          el('b', '', `${x.name} `, txt('em', x.status === 'pending' ? 'warn' : '', x.status), x.verified ? txt('em', 'ok', 'verified') : null),
          txt('span', '', `${x.id} · v${x.version} · by ${x.author} · ${(x.network || []).length ? `can reach ${x.network.join(', ')}` : 'no network'}`),
          x.reportReasons?.length ? txt('span', 'warn', `Reports: ${x.reportReasons.join(' | ')}`) : null,
          note
        ),
        button('primary', 'Approve', () => act('Approved', () => S.call('adminDecide', x.id, true))),
        button('danger', 'Reject', () => act('Rejected', () => S.call('adminDecide', x.id, false, note.value)))
      )
    );
  }
  if (!q.length) box.append(txt('div', 'aempty', 'Nothing to review.'));
  return el(
    'div',
    '',
    box,
    el('p', 'anote', 'Read an extension’s code before approving it: ', button('', 'Open the review queue', () => api.settings()), ' (Settings → Account → Review queue).')
  );
}
})();
