(() => {
  if (window.__cwPerf) return;
  Object.defineProperty(window, '__cwPerf', { value: true });

  const STEP = 100;
  const fnSource = Function.prototype.toString;
  const matches = new WeakMap();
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
  const pending = new Map();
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

  const st = window.setTimeout;
  window.setTimeout = function (fn, ms, ...rest) {
    if (ms === 1000 / 60 && typeof fn === 'function' && isLoop(fn, /getPosition\(\)/)) ms = STEP;
    return st.call(window, fn, ms, ...rest);
  };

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

  if (window.MediaDevices?.prototype?.enumerateDevices) {
    const realEnumerate = MediaDevices.prototype.enumerateDevices;
    MediaDevices.prototype.enumerateDevices = function enumerateDevices() {
      return Promise.resolve([]);
    };
    Object.defineProperty(window, '__cwOutputs', {
      value: () =>
        realEnumerate.call(navigator.mediaDevices).then((list) =>
          list.filter((d) => d.kind === 'audiooutput').map((d) => ({ id: d.deviceId, label: d.label }))
        ),
    });
  }
})();
