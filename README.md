<p align="center"><img src="assets/icon-256.png" width="96" alt=""></p>

<h1 align="center">nymori</h1>

<p align="center">SoundCloud on your desktop, the way you like it.</p>

<p align="center">
  <a href="https://github.com/fadedrreality/nymori/releases/latest/download/nymori-Setup.exe"><img src="https://img.shields.io/badge/Download-for%20Windows-a78bfa?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"></a>
</p>

<p align="center"><a href="https://fadedrreality.github.io/nymori/">Website</a></p>

## What you get

- **Your look.** Themes and layouts, or switch back to SoundCloud's own look in one click.
- **Friends.** See what your friends are playing and listen along with them.
- **Your profile.** A bio, a banner and your favorite songs.
- **Extras.** Lyrics, an equalizer, listening stats, playback speed, music videos and more.
- **Discord.** Shows what you're listening to on your Discord profile.
- **No ads.**

## Install

1. Download the installer with the button above.
2. Open it and follow the steps. Windows may warn you because the app is new. Choose
   **More info**, then **Run anyway**.
3. Sign in to SoundCloud inside the app.

nymori updates itself.

## Questions

**Is it safe?** Your SoundCloud login stays on your PC, encrypted by Windows. The code is open
for anyone to read.

**Do I need an account?** No. A nymori account (Sign in with Discord) is only for friends,
profiles and backups.

**Is it made by SoundCloud?** No. nymori is a fan-made app and isn't connected to SoundCloud.

## For developers

Themes are `.css` files and extensions are folders with a `manifest.json` and a `main.js`. Put
them in `%APPDATA%\nymori\themes` or `%APPDATA%\nymori\extensions`. See [`themes`](themes) and
[`extensions`](extensions) for examples. Extensions use the `nymori` API, for example
`nymori.on('track', (t) => nymori.toast(t.title))`.

To run from source: `npm install`, then `npm start`.

License: MIT
