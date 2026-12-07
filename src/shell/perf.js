// nymori: keep SoundCloud's playback updates from eating CPU and memory.
// Runs in SoundCloud's page and in its track-page iframes (soundcloud.com/n/...), in every layout.
//
// While music plays, SoundCloud refreshes everything that shows the playback position (the
// waveform, the time, the "Comment at 1:52" box...) far more often than anyone can see:
//   - its newer track pages (the iframe) redraw on every screen refresh: 60 times a second, or
//     144 on a 144 Hz monitor. Each redraw re-renders several React components, so the page keeps
//     a CPU core busy and its memory swells by hundreds of MB between garbage collections
//     (well over 1 GB after a while).
//   - its player announces the position 60 times a second.
// Both are slowed to 10 times a second here, which still looks smooth for a progress bar.
// Nothing else is touched: other animations and timers run as usual.
// It also keeps Chromium's camera service from starting (see the end of this file).
(() => {
  if (window.__cwPerf) return;
  Object.defineProperty(window, '__cwPerf', { value: true });

  const STEP = 100; // ms between position updates
  const fnSource = Function.prototype.toString;
  const matches = new WeakMap(); // function -> is it one of SoundCloud's playback loops?
  const isLoop = (fn, re) => {
    let v = matches.get(fn);
    if (v === undefined) {
      try {
        v = re.test(fnSource.call(fn));
      } catch {
        v = false;
      }
      matches.set(fn, v);
    }
    return v;
  };

  // Track-page iframe: its playback store asks for an animation frame, tells every subscriber,
  // and asks again (notifySubscribersOnFrame). Make each of those requests wait STEP ms before
  // asking for the frame, so the loop still draws in step with the screen (and still pauses
  // while the window is hidden), just less often. Ids for it are negative so they can't clash
  // with the browser's own (positive) frame ids.
  // While nymori's own page covers the iframe (cw-own-page on the main page), nobody sees it:
  // once a second is plenty there, and saves the React work and the garbage it leaves.
  const COVERED_STEP = 1000;
  const covered = () => {
    try {
      return window !== window.top && window.top.document.documentElement.classList.contains('cw-own-page');
    } catch {
      return false;
    }
  };
  const raf = window.requestAnimationFrame;
  const caf = window.cancelAnimationFrame;
  const pending = new Map(); // our id -> { timer, frame }
  let nextId = -1;
  window.requestAnimationFrame = function (cb) {
    if (typeof cb !== 'function' || !isLoop(cb, /notifySubscribers\(\)/)) return raf.call(window, cb);
    const id = nextId--;
    const p = { timer: 0, frame: 0 };
    p.timer = setTimeout(() => {
      p.timer = 0;
      p.frame = raf.call(window, (t) => {
        pending.delete(id);
        cb(t);
      });
    }, covered() ? COVERED_STEP : STEP);
    pending.set(id, p);
    return id;
  };
  window.cancelAnimationFrame = function (id) {
    const p = pending.get(id);
    if (!p) return caf.call(window, id);
    pending.delete(id);
    if (p.timer) clearTimeout(p.timer);
    if (p.frame) caf.call(window, p.frame);
  };

  // Main page: the player's "time" event polls the position every 1000/60 ms.
  const st = window.setTimeout;
  window.setTimeout = function (fn, ms, ...rest) {
    if (ms === 1000 / 60 && typeof fn === 'function' && isLoop(fn, /getPosition\(\)/)) ms = STEP;
    return st.call(window, fn, ms, ...rest);
  };

  // SoundCloud's right sidebar has a "credit tracker" widget for artists: an iframe running a whole
  // second copy of SoundCloud's newer app. Every page that shows the sidebar makes a new one, and
  // SoundCloud never lets go of the old ones (it keeps a theme listener for each), so they pile
  // up: hundreds of MB after a while. nymori's layouts hide that sidebar entirely, so there it
  // gets an empty page instead. In Classic, where the sidebar shows, it loads as usual.
  // (window.__cwVol.isActive() is true exactly when one of nymori's layouts is on.)
  if (window === window.top) {
    const SKIP = /^https:\/\/soundcloud\.com\/n\/embeds\/credit-tracker/;
    const skip = (el, v) => el instanceof HTMLIFrameElement && SKIP.test(String(v)) && window.__cwVol?.isActive?.();
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
      ...srcDesc,
      set(v) {
        srcDesc.set.call(this, skip(this, v) ? 'about:blank' : v);
      },
    });
    const setAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, v) {
      if (skip(this, v) && String(name).toLowerCase() === 'src') v = 'about:blank';
      return setAttr.call(this, name, v);
    };
  }

  // SoundCloud's analytics script (dwt.soundcloud.com/tags.js) asks for the list of cameras and
  // microphones when the page loads. Answering it makes Chromium start its camera service: a
  // separate process of about 60 MB that then runs until nymori closes. Nothing in a music
  // player needs that list, so the answer is an empty one. (Playback, and picking the output
  // device in Windows, don't go through this.)
  if (window.MediaDevices?.prototype?.enumerateDevices) {
    const realEnumerate = MediaDevices.prototype.enumerateDevices;
    MediaDevices.prototype.enumerateDevices = function enumerateDevices() {
      return Promise.resolve([]);
    };
    // Settings → Audio output asks for the speakers and headphones, only while that page is open.
    Object.defineProperty(window, '__cwOutputs', {
      value: () =>
        realEnumerate.call(navigator.mediaDevices).then((list) =>
          list.filter((d) => d.kind === 'audiooutput').map((d) => ({ id: d.deviceId, label: d.label }))
        ),
    });
  }
})();
