const STEPS = [15, 30, 60, 0]; // minutes, 0 = off
let idx = -1;
let timer = null;

function set(minutes) {
  clearTimeout(timer);
  timer = null;
  if (!minutes) return nymori.toast('Sleep timer off');
  timer = setTimeout(() => {
    nymori.player.pause();
    nymori.toast('Sleep timer: paused. Good night 🌙', 5000);
    idx = -1;
  }, minutes * 60 * 1000);
  nymori.toast(`Sleep timer: pausing in ${minutes} min`);
}

nymori.registerShortcut({
  id: 'cycle',
  title: 'Cycle the timer: 15 / 30 / 60 min / off',
  keys: 'Ctrl+Shift+S',
  run() {
    idx = (idx + 1) % STEPS.length;
    set(STEPS[idx]);
  },
});
