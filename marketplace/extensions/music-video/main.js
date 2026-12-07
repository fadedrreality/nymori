const API = 'https://cloudwave-api.cloudwave-app.workers.dev';
const YT = 'https://www.youtube-nocookie.com';

const found = new Map();

function volume() {
  let v = nymori.player.getVolume?.();
  if (!v) {
    const level = parseFloat(localStorage.getItem('cw-volume'));
    v = { gain: level >= 0 && level <= 1 ? level ** 3 : 0.1 };
  }
  const pct = Math.max(0, Math.min(1, v.gain)) * 100;
  return pct < 0.5 ? 0 : Math.max(1, Math.round(pct));
}

async function lookup(track) {
  const key = track.url || `${track.artist}|${track.title}`;
  if (found.has(key)) return found.get(key);
  const q = new URLSearchParams({ artist: track.artist || '', title: track.title || '' });
  const v = await nymori.fetch(`${API}/video?${q}`, 'json');
  const hit = v && v.id ? { id: v.id, title: v.title, channel: v.channel } : null;
  found.set(key, hit);
  return hit;
}

nymori.addStyle(`
  .cw-mv { max-width: 1100px; margin: 0 auto; }
  .cw-mv h1 { font-size: 28px; margin: 0 0 2px; }
  .cw-mv .sub { color: var(--font-secondary-color, #999); margin: 0 0 18px; }
  .cw-mv .frame { position: relative; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: #000;
    box-shadow: 0 18px 50px rgba(0,0,0,.45); margin: 0 auto;
    /* as big as fits on screen, title and caption included */
    width: min(100%, calc((100vh - var(--cw-top, 0px) - var(--cw-bottom, 0px) - 190px) * 16 / 9)); }
  .cw-mv iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .cw-mv .msg { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; padding: 24px;
    color: rgba(255,255,255,.75); font-size: 15px; line-height: 1.6; }
  .cw-mv .meta { display: flex; justify-content: space-between; gap: 16px; margin-top: 12px; color: var(--font-secondary-color, #999); font-size: 13px; }
  .cw-mv .meta b { color: var(--font-primary-color, #fff); font-weight: 600; }
`);

nymori.registerPage({
  title: 'Video',
  icon: 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1m7 4v6l5-3z',
  render(root) {
    root.innerHTML = `<div class="cw-mv"><h1>Music Video</h1><p class="sub"></p>
      <div class="frame"><div class="msg"></div></div><div class="meta"><span class="vt"></span><span class="note"></span></div></div>`;
    const sub = root.querySelector('.sub');
    const frame = root.querySelector('.frame');
    const msg = root.querySelector('.msg');
    const vt = root.querySelector('.vt');
    const note = root.querySelector('.note');
    let iframe = null;
    let videoPlaying = false;
    let pausedSoundCloud = false;
    let shownFor = '';
    let alive = true;

    const say = (text) => {
      iframe?.remove();
      iframe = null;
      videoPlaying = false;
      msg.textContent = text;
      msg.hidden = false;
      vt.textContent = '';
    };
    const post = (data) => iframe?.contentWindow?.postMessage(JSON.stringify(data), YT);
    const command = (func, ...args) => post({ event: 'command', func, args });
    let ready = false;
    let wantPlay = false;
    let sentVolume = -1;
    function syncVolume() {
      if (!ready) return;
      const v = volume();
      if (v === sentVolume) return;
      sentVolume = v;
      if (!v) return command('mute');
      command('setVolume', v);
      command('unMute');
    }
    const resumeSoundCloud = () => {
      if (pausedSoundCloud) nymori.player.play();
      pausedSoundCloud = false;
    };

    async function show(autoplay) {
      const t = nymori.player.getState();
      if (!t || !t.title) return say('Play a song, then come back here for its video.');
      const key = t.url || `${t.artist}|${t.title}`;
      if (key === shownFor) return;
      shownFor = key;
      sub.textContent = `${t.title} · ${t.artist}`;
      say('Looking for the official video…');
      let v;
      try {
        v = await lookup(t);
      } catch (e) {
        if (alive && shownFor === key) say(`Couldn’t look it up: ${e.message || e}`);
        return;
      }
      if (!alive || shownFor !== key) return;
      if (!v) return say('No official music video found for this song.');
      msg.hidden = true;
      iframe = document.createElement('iframe');
      ready = false;
      sentVolume = -1;
      wantPlay = autoplay;
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      iframe.allowFullscreen = true;
      const q = new URLSearchParams({ enablejsapi: '1', rel: '0', playsinline: '1', mute: '1', autoplay: '0', origin: location.origin });
      iframe.src = `${YT}/embed/${encodeURIComponent(v.id)}?${q}`;
      iframe.onload = () => post({ event: 'listening', id: 1, channel: 'widget' });
      frame.appendChild(iframe);
      vt.innerHTML = '';
      const b = document.createElement('b');
      b.textContent = v.title || '';
      vt.append(b, ` · ${v.channel || ''}`);
    }

    function onMessage(e) {
      if (e.origin !== YT || !iframe || e.source !== iframe.contentWindow) return;
      let d;
      try {
        d = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!ready && (d.event === 'onReady' || d.event === 'initialDelivery' || d.event === 'infoDelivery')) {
        ready = true;
        syncVolume();
        if (wantPlay) command('playVideo');
        return;
      }
      const s = d.event === 'onStateChange' ? d.info : d.event === 'infoDelivery' ? d.info?.playerState : undefined;
      if (s === 1) {
        videoPlaying = true;
        if (nymori.player.getState()?.playing) {
          nymori.player.pause();
          pausedSoundCloud = true;
        }
      } else if (s === 2) {
        videoPlaying = false;
      } else if (s === 0) {
        videoPlaying = false;
        resumeSoundCloud();
      }
    }
    window.addEventListener('message', onMessage);

    const offPlay = nymori.on('play', () => {
      if (videoPlaying) post({ event: 'command', func: 'pauseVideo', args: [] });
      pausedSoundCloud = false;
    });
    const offTrack = nymori.on('track', () => show(false));
    const offVolume = nymori.on('volume', syncVolume);
    const volTimer = nymori.player.getVolume ? 0 : setInterval(syncVolume, 500);

    note.textContent = 'Uses nymori’s volume. SoundCloud pauses while the video plays.';
    show(true);

    return () => {
      alive = false;
      window.removeEventListener('message', onMessage);
      offPlay();
      offTrack();
      offVolume();
      clearInterval(volTimer);
      iframe?.remove();
      resumeSoundCloud();
    };
  },
});
