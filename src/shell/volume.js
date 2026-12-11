(() => {
  if (window.__cwVol) return;
  const KEY = 'cw-volume';
  let level = 1;
  let gain = 1;
  let active = true;
  try {
    const v = parseFloat(localStorage.getItem(KEY));
    if (v >= 0 && v <= 1) {
      level = v;
      gain = v ** 3;
    }
  } catch {}
  const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const asked = new WeakMap();
  const seen = new Set();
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
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (!asked.has(this)) {
      adopt(this);
      apply(this);
    }
    return play.apply(this, args);
  };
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
      // Exact play time of the audio that is playing, for a smooth progress bar.
      now() {
        for (const ref of seen) {
          const el = ref.deref();
          if (el && !el.paused && el.readyState >= 2 && Number.isFinite(el.currentTime)) return el.currentTime;
        }
        return null;
      },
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
