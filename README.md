<div align="center">
  <img src="docs/pulse.png" width="94" alt="Pulse waveform logo">
  <h1>Pulse</h1>
  <p>Search YouTube, play local music and listen with friends on Windows.</p>
  <p><a href="https://github.com/DIONWALID2/Pulse/releases/latest/download/Pulse-Lite.exe"><img alt="Download Pulse for Windows x64" src="https://img.shields.io/badge/Pulse_Lite-4.8_MB-ffbe99?style=for-the-badge&amp;labelColor=302445"></a></p>
  <p><a href="https://github.com/DIONWALID2/Pulse/releases/latest">Release notes and SHA-256</a> · <a href="#listen-with-friends">Listen Along</a> · <a href="#privacy">Privacy</a> · <a href="#build-from-source">Build from source</a></p>
</div>

![Pulse on Windows showing the library, mixes, offline switch and player controls](docs/player.png)

## Choose a download

**Lite** is a 4.8 MB online installer with all player features. It downloads a 23.7 MB audio helper when the matching version is missing. A fresh installation with WebView2 already present transfers about 28.5 MB. If WebView2 is missing, Setup downloads it automatically. This reduces the initial download, not playback memory usage.

[Regular Setup (28.8 MB)](https://github.com/DIONWALID2/Pulse/releases/latest/download/Pulse-Setup.exe) includes the audio helper. Use it if Lite cannot reach GitHub during installation.

### Windows without WebView2

[Download Pulse Standalone for Windows x64](https://github.com/DIONWALID2/Pulse/releases/latest/download/Pulse-Standalone.exe) if you cannot install WebView2 or need to run setup offline. Run this file once. It installs a private copy of the Microsoft rendering engine alongside Pulse. No separate WebView2 installation or administrator account is required. Allow about 1 GB on disk. Streaming and search still need internet access.

Automatic Pulse updates preserve the private runtime. Install a newer standalone package to refresh the bundled engine. Prefer regular Setup when possible for Microsoft's automatic runtime security updates.

## Get started

1. [Download Pulse Lite for Windows x64](https://github.com/DIONWALID2/Pulse/releases/latest/download/Pulse-Lite.exe).
2. Run **Pulse-Lite.exe** while online. Setup installs Pulse for your Windows account, creates shortcuts and opens the player. No ZIP extraction, API key or developer tools are required.
3. Search by song or artist, paste a YouTube link, or use the upload button to import local audio. Double-click a playlist in Your Library to play it.

Supports 64-bit Windows 10 and 11. Setup checks for [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) and installs it when missing. That step needs internet access. The player interface is built into Pulse.exe.

This release is unsigned. Windows may ask for confirmation. Verify the file against the [release checksum](https://github.com/DIONWALID2/Pulse/releases/latest) before running it. A [portable ZIP](https://github.com/DIONWALID2/Pulse/releases/latest/download/Pulse-Windows-x64.zip) is also available. Extract the entire ZIP and keep yt-dlp.exe beside Pulse.exe for online playback.

```powershell
Get-FileHash .\Pulse-Lite.exe -Algorithm SHA256
```

## Automatic updates

Install version 0.1.3 or later using Pulse Setup. Online, Pulse checks the latest stable GitHub release on startup and every six hours. It verifies a signed manifest and the installer digest, then installs on full exit. Use **Settings → Quit Pulse** when an update is ready. Minimizing keeps the current version running. Open Pulse normally after setup finishes.

Turn off **Automatically update Pulse on quit** in Settings to opt out. Offline mode pauses checks. Portable copies require manual updates. The release signature is for Pulse's updater only. Windows may still show a SmartScreen warning because the installer lacks a trusted Windows publisher certificate.

## Gaming mode

Gaming mode is on by default. Minimize Pulse or close it to the tray while playing. Pulse pauses visual updates, skips next-track preloading and defers rebuilding hidden lists. Track changes may take a little longer. Turn Gaming mode off in Settings to keep preloading. Launching Pulse again restores the existing player. WebView2 uses separate renderer, graphics and utility processes for one window.

## Playback and preferences

Preview nine themes in Settings before choosing one. Click outside a dialog to dismiss it. Reopen a download or Spotify conversion using its progress button. Pausing retains completed songs and matches while Pulse stays open. The interrupted download restarts from the beginning of that song. Online playback retries failed streams with increasing delays of up to one minute. Pause or select another song to stop retrying.

## Inside Pulse

| Feature | How it works |
| --- | --- |
| Audio playback | Stream audio with cover art, control the queue, shuffle, repeat and use the compact player. |
| Library | Save likes, organize playlists and revisit recently played songs. |
| Offline listening | Use the download arrow on a song or collection. Turn on Offline mode to test saved music. Only save content you have permission to download. |
| Spotify import | In Your Library, import a public playlist link or CSV. Pulse matches songs to YouTube. Public embeds may omit tracks and automatic matches can be wrong. Use manual review for more control. |
| Lyrics | Open Now Playing for synchronized lyrics. Word timing depends on the available source. |
| Personalization | Choose a theme, adjust the equalizer or set a sleep timer in Settings. |
| Background playback | X hides Pulse in the system tray by default. Click its tray icon to restore it or right-click and choose **Quit Pulse**. Turn off **Hide Pulse in the system tray when I close it** in Settings to quit with X. The minimize button keeps Pulse on the taskbar. |

Spotify import transfers playlist metadata only. Online playback depends on provider availability, region and network conditions. No recordings come with Pulse.

## Listen with friends

Open **Listen Along**, start a room and send its code privately. Guests enter the code in their own copy of Pulse. The host controls playback and each device streams its own audio.

For Discord, open the desktop client and enable **Discord activity** in Pulse. Artwork is optional. If friends cannot see a song, select **Show as Playing Pulse instead of Listening** and refresh activity. Pulse can confirm Discord accepted the track locally, but cannot check another person’s profile view. Hosts can turn on **Allow joining from Discord** for the current room while a YouTube song plays. Guests should have Pulse open, enable activity and confirm the join prompt. Discord joining is experimental and has not been verified between two live accounts. Use the room code if Join is missing.

## Privacy

- The library, preferences and offline audio live in the local WebView2 profile under `%LOCALAPPDATA%\PulseRust\WebView`. Treat this folder as private. Back it up before clearing app data.
- Online searches, artwork and playback contact YouTube. Pulse caches featured and saved track thumbnails locally for offline use. Playlist import can contact Spotify. Lyrics requests can send track metadata to LyricsPlus and LRCLIB.
- Discord sharing starts off. The application ID is public. Listeners never need a bot token or client secret.
- Listen Along sends encrypted playback updates through the public EMQX relay. The relay can see connection IPs. Listeners do not connect directly to one another. Anyone with an invitation may gain access. End the room to invalidate its code.
- To update, quit Pulse, run the latest installer. The local profile is separate from the program files.

## Build from source

Install Node.js 22, Rust stable for Windows MSVC, Visual Studio C++ Build Tools, the Windows SDK and WebView2. Run these commands in PowerShell from the project root.

```powershell
.\build.ps1
cargo test --release --locked
node test-discord.mjs
.\test-window.ps1
```

The build creates **preview/Pulse.exe** with its UI and a checksum-verified yt-dlp helper. The window test runs the standalone executable with an isolated profile. For release packaging, run package.ps1 and then installer.ps1 with Inno Setup 7 on PATH. Rust handles the native window, media helper and Discord IPC. The UI uses JavaScript, Vite and WebView2 through Wry and Tao.

## Support

[Report a bug](https://github.com/DIONWALID2/Pulse/issues/new) with your Windows version, Pulse version and steps to reproduce. Remove private links, room codes, profile paths and personal data first. See [security reporting](SECURITY.md) and [third-party notices](THIRD_PARTY.md).

Pulse is an independent project by [DIONWALID2](https://github.com/DIONWALID2). It is unaffiliated with YouTube, Spotify and Discord.

### Building the standalone installer

Run `build.ps1`, then `package.ps1`, then `standalone.ps1` with Inno Setup on PATH. The last script verifies the pinned Microsoft CAB and executable signature before packaging. Update the pinned runtime on each security release. Distribute the standalone installer and its SHA-256 file alongside the standard release assets.
