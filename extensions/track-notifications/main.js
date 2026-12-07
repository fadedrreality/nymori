let first = true;

nymori.on('track', (track) => {
  if (first) { first = false; return; }
  if (!track || document.hasFocus()) return;
  new Notification(track.title, {
    body: track.artist,
    icon: track.artwork || undefined,
    silent: true,
  });
});
