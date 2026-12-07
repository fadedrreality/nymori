// nymori volume, in 1% steps. Injected into SoundCloud's page at document start, with the
// equalizer (see eqCode() in main.js): it has to be in place before SoundCloud's own scripts.
//
// SoundCloud's own volume has only 11 steps (0, 10, …, 100%). nymori leaves SoundCloud at 100%
// and scales the audio itself: whatever volume SoundCloud gives an <audio> element is multiplied
// by ours. SoundCloud still reads back the value it set, so it never notices. Only active in
// nymori's layouts; in Classic, SoundCloud's own slider is in charge.
// Like SoundCloud's slider, the percentage follows a loudness curve (level³), so each step sounds
// like an even change instead of everything happening at the bottom of the slider.
//
// Being here first matters: SoundCloud keeps spare <audio> elements for the next tracks. When
// this ran later (with the rest of the shell), those were made before it and could start a song
// at full volume.
// The shell's slider (shell.js) drives it through window.__cwVol.
(() => {
  if (window.__cwVol) return;
  const KEY = 'cw-volume';
  let level = 1; // slider position, 0..1
  let gain = 1; // what the audio is multiplied by: level³
  let active = true;
  try {
    const v = parseFloat(localStorage.getItem(KEY));
    if (v >= 0 && v <= 1) {
      level = v;
      gain = v ** 3;
    }
  } catch {}
  const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const asked = new WeakMap(); // element -> the volume SoundCloud set
  const seen = new Set(); // WeakRefs to the elements we've touched
  const apply = (el) => {
    try {
      desc.set.call(el, Math.max(0, Math.min(1, asked.get(el) * (active ? gain : 1))));
    } catch {}
  };
  const adopt = (el) => {
    if (asked.has(el)) return;
    asked.set(el, desc.get.call(el));
    seen.add(new WeakRef(el));
  };
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    configurable: true,
    enumerable: desc.enumerable,
    get() {
      return asked.has(this) ? asked.get(this) : desc.get.call(this);
    },
    set(v) {
      adopt(this);
      asked.set(this, Number(v));
      apply(this);
    },
  });
  // Any element that starts playing gets our volume first, however it was made.
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (!asked.has(this)) {
      adopt(this);
      apply(this);
    }
    return play.apply(this, args);
  };
  // And in case something starts it another way (autoplay): catch the "play" event too.
  document.addEventListener(
    'play',
    (e) => {
      const el = e.target;
      if (el instanceof HTMLMediaElement && !asked.has(el)) {
        adopt(el);
        apply(el);
      }
    },
    true
  );
  const applyAll = () => {
    for (const ref of seen) {
      const el = ref.deref();
      if (el) apply(el);
      else seen.delete(ref);
    }
  };
  let saveTimer = 0;
  Object.defineProperty(window, '__cwVol', {
    value: Object.freeze({
      get: () => level,
      isActive: () => active,
      set(v) {
        level = Math.max(0, Math.min(1, Number(v) || 0));
        gain = level ** 3;
        applyAll();
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          try {
            localStorage.setItem(KEY, String(level));
          } catch {}
        }, 300);
      },
      setActive(on) {
        active = !!on;
        applyAll();
      },
    }),
  });
})();
