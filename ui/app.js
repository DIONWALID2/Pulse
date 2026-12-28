import { transfer, playlistCode } from "./transfer.js";
import { streamAudio } from "./native.js";
import { prepareEQ, equalizer } from "./equalizer.js";
import { presence } from "./discord.js";
import { rooms } from "./rooms.js";
import { lyricPanel, metadata } from "./lyrics.js";
import { desktop, getAudio } from "./native.js";
import {
  validateAudio,
  saveAudio,
  readAudio,
  deleteAudio,
  downloadAudio,
} from "./offline.js";
import "@fontsource-variable/dm-sans";
import "./style.css";
import "./studio.css";
import "./extras.css";
import "./controls.css";
import {
  createIcons,
  AudioLines,
  House,
  Search,
  Library,
  Heart,
  History,
  Folder,
  Plus,
  Music,
  BadgeCheck,
  Play,
  Ellipsis,
  ListMusic,
  Shuffle,
  SkipBack,
  Pause,
  SkipForward,
  Repeat1,
  Volume2,
  VolumeX,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Upload,
  Download,
  LoaderCircle,
  Users,
  Copy,
  Radio,
  Mic2,
  Settings,
  PanelLeft,
  ChevronDown,
  ListPlus,
  ArrowUp,
  PictureInPicture2,
  Maximize2,
  Disc3,
  Sparkles,
} from "lucide";
const downloading = new Set();
const icons = {
  AudioLines,
  House,
  Search,
  Library,
  Heart,
  History,
  Folder,
  Plus,
  Music,
  BadgeCheck,
  Play,
  Ellipsis,
  ListMusic,
  Shuffle,
  SkipBack,
  Pause,
  SkipForward,
  Repeat1,
  Volume2,
  VolumeX,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Upload,
  Download,
  LoaderCircle,
  Users,
  Copy,
  Radio,
  Mic2,
  Settings,
  PanelLeft,
  ChevronDown,
  ListPlus,
  ArrowUp,
  PictureInPicture2,
  Maximize2,
  Disc3,
  Sparkles,
};
import songs from "./songs.json";
songs[9] = {
  ...songs[9],
  album: "Blonde",
  duration: 184,
};
const $ = (s) => document.querySelector(s),
  draw = () => {
    for (const i of downloading) showDownloadProgress(i, true);
    createIcons({ icons });
  },
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
const icon = (n) => '<i data-lucide="' + n + '"></i>';
const btn = (a, n, t, c = "") =>
  `<button class="${c}" data-action="${a}" title="${t}" aria-label="${t}">${icon(n)}</button>`;
let uiTimer, lyricTimer;
let background = false;
let gaming = localStorage.gaming !== "off";
let needsRender=false;
const savingPower=()=>background && gaming;
const offlineMode = localStorage.pulseOffline === "on";
if (desktop) {
  document.body.classList.add("nativeWindow");
  const bar = document.createElement("div");
  bar.id = "windowBar";
  bar.innerHTML = '<span>Pulse</span><button title="Minimize" aria-label="Minimize" data-window="min"><svg viewBox="0 0 16 16"><path d="M2 8h12"/></svg></button><button title="Maximize or restore" aria-label="Maximize or restore" data-window="toggle"><svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/></svg></button><button title="Close" aria-label="Close" data-window="close"><svg viewBox="0 0 16 16"><path d="m3 3 10 10M13 3 3 13"/></svg></button>';
  document.body.prepend(bar);
  const windowAction = name => window.pulseBridge.postMessage("win:" + name);
  bar.onclick = e => {
    const button = e.target.closest("button");
    if (button) windowAction(button.dataset.window);
  };
  let lastPress;
  bar.onmousedown = e => {
    if (e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault();
    const double = lastPress && e.timeStamp - lastPress.timeStamp < 450 &&
      Math.hypot(e.screenX-lastPress.screenX,e.screenY-lastPress.screenY)<5;
    lastPress = double ? null : e;
    windowAction(double ? "toggle" : "drag");
  };
}
const offlineSwitch = $("#offlineMode");
offlineSwitch.setAttribute("aria-checked", String(offlineMode));
offlineSwitch.title = offlineMode
  ? "Turn off offline mode"
  : "Turn on offline mode";
const cachedArt = new Map();
const artwork = song => cachedArt.get(song.id) ||
  (offlineMode || !navigator.onLine ? "assets/local.svg" : song.cover);
const thumbnail = song => artwork(song).replace("/maxresdefault.jpg","/mqdefault.jpg");
const img = i => `<img loading="lazy" src="${thumbnail(songs[i])}" alt="">`;
function playlistArt(list) {
  const first = list.find(i => songs[i]?.id);
  return first === undefined ? icon("music") : img(first);
}
document.addEventListener("error", event => {
  const image = event.target;
  if (image instanceof HTMLImageElement && image.src.startsWith("https://i.ytimg.com/"))
    image.src = "assets/local.svg";
}, true);
async function rememberArt(song) {
  if (!song.id || !song.cover.startsWith("https://i.ytimg.com/")) return;
  try {
    const cache = await caches.open("pulse-art-v1");
    const small = song.cover.replace("/maxresdefault.jpg", "/mqdefault.jpg");
    const hit = await cache.match(small);
    if (offlineMode || !navigator.onLine) {
      const saved = hit || await cache.match(song.cover);
      if (saved) cachedArt.set(song.id, URL.createObjectURL(await saved.blob()));
    } else if (!hit) await cache.add(small);
  } catch { /* Artwork is optional when storage or YouTube is unavailable. */ }
}
const time = (n) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
const mixes = [
  [1, 12, 8, 5],
  [10, 2, 0, 3],
  [14, 7, 11, 4],
  [3, 9, 6, 13],
  [8, 12, 1, 4],
  [4, 11, 5, 14],
];
const trends = [6, 1, 3, 7, 14, 0, 2, 4, 5, 8, 9, 10, 11, 12, 13, 15];
const state = JSON.parse(localStorage.pulse || "null") || {
  liked: [],
  recent: [],
  follow: [],
  links: [],
  lists: [
    ["Late Night Drive", [11, 6, 0, 7]],
    ["Chill Vibes", [5, 3, 2, 13]],
    ["Gym Mode", [10, 4, 8]],
    ["On Repeat", [14, 1, 9]],
    ["Deep Focus", [2, 5, 11]],
  ],
};

songs.push(...state.links);
state.copies ??= {};
for (const song of songs)
  if (song.id && state.copies[song.id]) song.offline = true;
const audioKey = (song) => (song.id ? "copy:" + song.id : song.url);
let audioMode = false;
const save = () => (localStorage.pulse = JSON.stringify(state));
let page = "Home",
  slide = 0,
  current = 6,
  queue = [...trends],
  visible = [],
  shuffle = false,
  repeat = false,
  volume = Number(localStorage.pulseVolume ?? 75),
  playing = false,
  player,
  audio = new Audio(),
  ready = false;
const localPlayer = audio,
  remotePlayer = new Audio();
const video = $("#video"),
  dialog = $("dialog"),
  search = $("#search");
let searchSeq = 0,
  resultIds = [],
  searchState = "",
  nextPreview = -1;
function keepTrack(id) {
  if (id >= 0) return id;
  const stored = storeTrack(songs[id]);
  queue = queue.map((i) => (i === id ? stored : i));
  resultIds = resultIds.map((i) => (i === id ? stored : i));
  save();
  return stored;
}
// Some search responses contain UTF-8 bytes decoded as Windows-1252.
// Only repair complete, valid UTF-8 sequences. Preserve other scripts.
function searchText(value) {
  const cp1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  return String(value).replace(
    /[\u00c2-\u00f4][\u0080-\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]{1,3}/g,
    (part) => {
      try {
        return decoder.decode(
          Uint8Array.from(part, (c) =>
            c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 128 + cp1252.indexOf(c),
          ),
        );
      } catch {
        return part;
      }
    },
  );
}
function keywordSearch() {
  const query = search.value.trim();
  if (!desktop || offlineMode || !query || source() || playlistId(query))
    return;
  if (query.length > 200) return message("Use 200 characters or fewer.");
  if (page !== "Search") go("Search");
  if (searchState === "loading") return;
  searchState = "loading";
  resultIds = [];
  render();
  window.pulseBridge.postMessage("search:" + ++searchSeq + ":" + query);
}
if (desktop && !offlineMode) {
  const searchSize = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    search.placeholder = width < 135 ? "Search" : width < 245 ? "Search YouTube" : "Search YouTube or paste a link";
  });
  searchSize.observe(search);
  search.setAttribute("aria-label", "Search YouTube or your library");
  window.pulseBridge.addEventListener("message", ({ data }) => {
    const prefix = "results:" + searchSeq + ":";
    if (typeof data !== "string" || !data.startsWith(prefix)) return;
    const payload = data.slice(prefix.length);
    searchState = payload === "error" ? "error" : "done";
    for (const line of payload.split(/\r?\n/)) {
      if (!line.startsWith("{")) continue;
      try {
        const { id, title, channel, duration } = JSON.parse(line);
        if (!/^[\w-]{11}$/.test(id) || !title) continue;
        let i = songs.findIndex((s) => s.id === id);
        if (i < 0) {
          i = nextPreview--;
          songs[i] = {
            id,
            title: searchText(title),
            artist: searchText(channel || "YouTube"),
            album: "YouTube",
            duration: Number(duration) || 0,
            cover: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
          };
        }
        resultIds.push(i);
      } catch {}
    }
    if (page === "Search") render();
  });
}

function pausePulse() {
  if (retryTimer) {clearTimeout(retryTimer); retryTimer = null; streamPaused = true; transport();}
  if (resolvingStream) streamPaused = true;
  if (audioMode) audio.pause();
  else player?.pauseVideo?.();
}
const clockTime = () =>
  audioMode ? audio.currentTime : player?.getCurrentTime?.() || 0;
let discordParty = "";
const discord = presence({
  clearInvite: () => { discordParty = ""; },
  invitation: () => discordParty && room.info.host && room.info.id
    ? { join: room.info.id, party: discordParty, size: room.info.count + 1 } : null,
  onJoin(code) {
    if (room.info.active || dialog.open) return message("Close the current panel or leave your room, then click Join again.");
    modal('<h2>Join from Discord?</h2><p>The host will control YouTube playback. The relay sees your IP address. Other listeners connect through the relay.</p><button class="green" id="acceptInvite">Join room</button> <button class="outline" data-action="close">Cancel</button>');
    $("#acceptInvite").onclick = () => {
      dialog.close();
      if (!room.info.active && localStorage.sharePresence === "yes") room.connect(code);
    };
  },
  desktop,
  offlineMode,
  modal,
  now: () => ({ song: songs[current], playing, at: clockTime() }),
});
let sleepUntil = 0;
function sleepMenu() {
  const note =
    sleepUntil < 0
      ? "After this song"
      : sleepUntil
        ? "Stops in " +
          Math.ceil((sleepUntil - Date.now()) / 60000) +
          " minutes"
        : "Off";
  modal(
    "<h2>Sleep timer</h2><p>" +
      note +
      "</p>" +
      [15, 30, 45, 60, 90, -1, 0]
        .map(
          (n) =>
            '<button class="plist" data-action="sleepAt:' +
            n +
            '">' +
            (n < 0 ? "End of this song" : n ? n + " minutes" : "Turn off") +
            "</button>",
        )
        .join(""),
  );
}
function finishSleep() {
  sleepUntil = 0;
  if (receiving) room.stop();
  pausePulse();
  message("Sleep timer finished");
}
let receiving = false;
const room = rooms({
  snapshot() {
    const song = songs[current];
    return {
      type: "pulse",
      id: (playing || audioMode || ready) && song.id ? song.id : null,
      at: clockTime(),
      playing,
    };
  },
  follow(data) {
    if (!data) {
      if (receiving) pausePulse();
      return;
    }
    if (!receiving || songs[current].id !== data.id) {
      if (!data.playing) return;
      receiving = true;
      const index = storeTrack(source("https://youtu.be/" + data.id));
      queue = [index];
      start(index, true);
      return;
    }
    if (!data.playing && (resolvingStream || retryTimer)) pausePulse();
    if (resolvingStream || streamFailed || (!audioMode && !ready)) return;
    if (Math.abs(clockTime() - data.at) > 0.65) seekTo(data.at);
    if (data.playing !== playing) {
      if (data.playing) {
        if (audioMode) playAudio();
        else player?.playVideo?.();
      } else pausePulse();
    }
  },
  changed() {
    const info = room.info;
    if (!info.active) receiving = false;
    if (!info.host || !info.id) discordParty = "";
    discord.update();
    document.body.classList.toggle("roomActive", info.active);
    if (dialog.open && $("#roomPanel")) paintRoom();
    else if (!info.active && info.status) message(info.status);
  },
});
function paintRoom() {
  const panel = $("#roomPanel");
  const { status, id, host, count, active } = room.info;
  panel.innerHTML =
    '<h2>Listen Along</h2><p role="status">' +
    esc(status) +
    (host && id ? " · " + count + " connected" : "") +
    "</p>" +
    (active
      ? (host && id
          ? '<button class="roomCode" data-action="copyRoom">' +
            esc(id) +
            icon("copy") +
            "</button><p>Share this code privately. Play a YouTube track in Pulse to start.</p>" +
            (desktop ? " <label class=\"pref\"><input type=\"checkbox\" id=\"inviteDiscord\"" + (discordParty ? " checked" : "") + ">Allow joining from Discord</label><p>Anyone who can access the Discord invite can join this room while you play. End the room to revoke its code.</p>" : "")
          : "") +
        '<button class="outline" data-action="leaveRoom">' +
        (host ? "End session" : "Leave session") +
        "</button>"
      : '<p>Play YouTube tracks together. The host shares track IDs, playback position and play or pause state. Each person plays their own copy.</p><button class="green" data-action="hostRoom">Start a room</button><form id="joinRoom"><input aria-label="Room code" required maxlength="43" placeholder="Private room code" autocomplete="off"><button class="outline">Join room</button></form><p>Encrypted through the public EMQX relay. The relay sees connection IPs. Other listeners do not connect to your device. Keep the code private.</p>');
  const invite = $("#inviteDiscord");
  if (invite) invite.onchange = () => {
    if (invite.checked && localStorage.sharePresence !== "yes") {
      invite.checked = false;
      return discord.setup();
    }
    discordParty = invite.checked ? crypto.randomUUID() : "";
    discord.update(true);
  };
  if ($("#joinRoom"))
    $("#joinRoom").onsubmit = (e) => {
      e.preventDefault();
      const code = $("#joinRoom input").value.trim();
      if (!/^[A-Za-z0-9_-]{43}$/.test(code))
        return message("Enter the 43-character room code.");
      room.connect(code);
    };
  draw();
}
window.addEventListener("pagehide", () => room.stop());
const stage = $("#stage");
window.addEventListener("resize", () => {
  if (!stage.hidden && innerWidth < 1050 && tab === "split")
    openStage("lyrics");
});
$("#findWord").onclick = () => {
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Find in lyrics";
  input.className = "wordQuery";
  const panel = $("#lyrics .lyricBar");
  const old = panel.querySelector(".wordQuery");
  if (old) {
    old.remove();
    lyrics.find("");
    return;
  }
  panel.prepend(input);
  input.focus();
  input.oninput = () => lyrics.find(input.value);
  input.onkeydown = (e) => {
    if (e.key === "Enter") lyrics.find(input.value, true);
    if (e.key === "Escape") {
      e.stopPropagation();
      input.remove();
      lyrics.find("");
    }
  };
};
const lyrics = lyricPanel($("#lyrics"), seekTo, offlineMode);
let trackShown = "",
  tab = "lyrics",
  speed = 1,
  loopA = null,
  loopB = null,
  lastTime = 0,
  lastSave = 0,
  counted = false;
state.plays ??= {};
state.seconds ??= 0;
const themes = ["Dusk", "Glacier", "Rose", "Midnight", "Forest", "Ember", "Orchid", "Ocean", "Latte"];
function setTheme(theme) {
  document.body.dataset.theme = theme;
  localStorage.pulseTheme = theme;
}
setTheme(localStorage.pulseTheme || "Dusk");
document.body.classList.toggle("narrow", localStorage.pulseRail === "small");
function seekTo(t) {
  if (audioMode) audio.currentTime = t;
  else player?.seekTo?.(t, true);
}
function openStage(which = tab) {
  if (which === "split" && innerWidth < 1050) which = "lyrics";
  if (document.body.classList.contains("mini")) stageAction("mini");
  tab = which;
  document.body.classList.add("listening");
  stage.hidden = false;
  paintStage();
}
function closeStage() {
  document.body.classList.remove("listening");
  stage.hidden = true;
  updateTimers();
}
new ResizeObserver(() => positionVideo()).observe($(".record"));
function positionVideo() {
  if (stage.hidden || video.hidden) return;
  const r = $(".visual").getBoundingClientRect();
  for (const [key, value] of Object.entries({
    vx: r.left,
    vy: r.top,
    vw: r.width,
    vh: r.height,
  }))
    video.style.setProperty("--" + key, value + "px");
}
new ResizeObserver(positionVideo).observe($(".visual"));
window.addEventListener("resize", positionVideo);
function paintStage() {
  updateTimers();
  if (savingPower()) return;
  if (stage.hidden) {
    if (document.body.classList.contains("mini") && audioMode) ensureLyrics();
    return;
  }
  const song = songs[current];
  const src =
    artwork(song);
  stage.style.setProperty("--cover", 'url("' + src + '")');
  $("#sleeve").src = src;
  $("#playingTitle").textContent = song.title;
  $("#playingArtist").textContent = song.artist;
  $("#stageLike").innerHTML =
    like(current) + btn("add:" + current, "list-plus", "Save to playlist");
  $("#stageTabs")
    .querySelectorAll("button")
    .forEach((b) =>
      b.setAttribute("aria-pressed", b.dataset.action === "tab:" + tab),
    );
  stage.classList.toggle("split", tab === "split");
  $("#lyrics").hidden = tab === "queue";
  $("#upNext").hidden = tab === "lyrics";
  if (tab !== "queue") ensureLyrics();
  if (tab !== "lyrics") {
    $("#upNext").innerHTML = queue
      .map(
        (i, j) =>
          '<div class="queueItem ' +
          (i === current ? "live" : "") +
          '"><button data-action="pick:' +
          j +
          '">' +
          img(i) +
          "<div><b>" +
          esc(songs[i].title) +
          "</b><span>" +
          esc(songs[i].artist) +
          "</span></div></button>" +
          (j ? btn("raise:" + j, "arrow-up", "Move up") : "") +
          (i !== current
            ? btn("dismiss:" + j, "x", "Remove from queue")
            : icon("audio-lines")) +
          "</div>",
      )
      .join("");
  }
  $("#speed").textContent = speed + "×";
  $("#loop").textContent =
    loopB !== null ? "Clear loop" : loopA !== null ? "Set B" : "A–B loop";
  $("#loop").classList.toggle("on", loopA !== null);
  positionVideo();
  draw();
}
function ensureLyrics() {
  const song = songs[current];
  const key = current + "-" + song.title;
  if (trackShown !== key) {
    trackShown = key;
    lyrics.load(song);
  }
}
function displayClock(t) {
  if (!savingPower() && document.body.classList.contains("mini") && audioMode) {
    const active = lyrics.currentLine(t) || songs[current].title;
    if ($("#miniText").textContent !== active)
      $("#miniText").textContent = active;
  }
  if (!savingPower() && !stage.hidden && tab !== "queue" && !playing) lyrics.tick(t);
  if (playing && loopB !== null && t >= loopB) seekTo(loopA);
  const now = performance.now();
  if (playing && lastTime && now - lastTime < 3000) {
    state.seconds += (now - lastTime) / 1000;
    if (now - lastSave > 15000) {
      save();
      lastSave = now;
    }
  }
  lastTime = now;
}
function applyClosePreference() {
  if (desktop) window.pulseBridge.postMessage(localStorage.minimizeOnClose === "no" ? "close:exit" : "close:minimize");
}
applyClosePreference();
let updateStatus = "Checking for updates…";
function refreshUpdateLabel() {
  const el = $("#updateStatus");
  if (el) el.textContent = offlineMode ? "Offline mode pauses updates." :
    localStorage.autoUpdates === "no" ? "Automatic updates are off." : updateStatus;
}
function checkUpdates() {
  if (desktop && !offlineMode && localStorage.autoUpdates !== "no")
    window.pulseBridge.postMessage("updates:on");
}
if (desktop && !offlineMode) {
  window.pulseBridge.addEventListener("message", ({data}) => {
    if (typeof data === "string" && data.startsWith("update:")) {
      updateStatus = data.slice(7);
      refreshUpdateLabel();
      if (updateStatus.startsWith("Update ready")) message(updateStatus);
    }
  });
  checkUpdates();
  setInterval(checkUpdates, 6 * 60 * 60 * 1000);
}
function settings() {
  modal(
    '<h2>Settings</h2><div class="themeList">' +
      themes
        .map(
          (t) =>
            '<button class="swatch" data-theme="'+t+'" aria-pressed="'+(document.body.dataset.theme===t)+'" data-action="theme:'+t+'"><span class="miniTheme" aria-hidden="true"><span></span><b></b><em></em></span>' +
            t +
            (document.body.dataset.theme === t ? icon("check") : "") +
            "</button>",
        )
        .join("") +
      '</div><label class="pref"><input type="checkbox" id="autoStage" ' +
      (localStorage.pulseExpand !== "no" ? "checked" : "") +
      ">Open Now Playing when a track starts</label>" +
      (desktop ? '<label class="pref"><input type="checkbox" id="gaming" '+(gaming ? "checked" : "")+'>Gaming mode · reduce background activity</label><label class="pref"><input type="checkbox" id="minimizeOnClose" ' +
        (localStorage.minimizeOnClose !== "no" ? "checked" : "") +
        '>Hide Pulse in the system tray when I close it</label><p>X hides Pulse from the taskbar and keeps music playing. Click the tray icon to reopen, or right-click it and select Quit Pulse. Turn this off to quit with X.</p><label class="pref"><input type="checkbox" id="autoUpdates" ' +
        (localStorage.autoUpdates !== "no" ? "checked" : "") +
        '>Automatically update Pulse on quit</label><p id="updateStatus" role="status"></p><button class="plist quitPulse" id="quitPulse">Quit Pulse</button>' : "") +
      "<button class='outline' data-action='eq'>Equalizer</button><button class='plist' data-action='sleep'>Sleep timer</button><button class='plist' data-action='discord'>Discord activity</button><h2>Listening stats</h2><p>" +
      Math.floor(state.seconds / 60) +
      " minutes · " +
      Object.values(state.plays).reduce((a, b) => a + b, 0) +
      " plays</p>" +
      Object.entries(state.plays)
        .filter(([i]) => songs[i] && !songs[i].removed)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(
          ([i, n]) =>
            '<button class="plist" data-action="statSong:' +
            i +
            '">' +
            img(i) +
            "<b>" +
            esc(songs[i].title) +
            "</b> ×" +
            n +
            "</button>",
        )
        .join(""),
  );
  if (desktop) {
    $("#gaming").onchange = e => {
      gaming = e.target.checked;
      localStorage.gaming = gaming ? "on" : "off";
    };
    $("#minimizeOnClose").onchange = e => {
      localStorage.minimizeOnClose = e.target.checked ? "yes" : "no";
      applyClosePreference();
    };
    refreshUpdateLabel();
    $("#autoUpdates").onchange = e => {
      localStorage.autoUpdates = e.target.checked ? "yes" : "no";
      if (e.target.checked) checkUpdates();
      else window.pulseBridge.postMessage("updates:off");
      refreshUpdateLabel();
    };
    $("#quitPulse").onclick = () => window.pulseBridge.postMessage("app:quit");
  }
  $("#autoStage").onchange = (e) =>
    (localStorage.pulseExpand = e.target.checked ? "yes" : "no");
}
function stageAction(a, arg, i) {
  switch (a) {
    case "expand":
      openStage();
      break;
    case "shrink":
      closeStage();
      break;
    case "tab":
      openStage(arg);
      break;
    case "theme":
      setTheme(arg);
      settings();
      break;
    case "profile":
      settings();
      break;
    case "statSong":
      dialog.close();
      queue = [i];
      start(i);
      break;
    case "lookup": {
      const song = songs[current],
        info = metadata(song);
      modal(
        '<h2>Find lyrics</h2><form id="findLyrics"><input required placeholder="Song title" aria-label="Song title"><input placeholder="Artist" aria-label="Artist"><button class="green">Search lyrics</button></form>',
      );
      const form = $("#findLyrics");
      form.elements[0].value = info.title;
      form.elements[1].value = info.artist;
      form.onsubmit = (e) => {
        e.preventDefault();
        dialog.close();
        if (song === songs[current])
          lyrics.load(song, true, {
            title: form.elements[0].value.trim(),
            artist: form.elements[1].value.trim(),
          });
      };
      break;
    }
    case "rail":
      localStorage.pulseRail = document.body.classList.toggle("narrow")
        ? "small"
        : "large";
      break;
    case "pick":
      start(queue[i]);
      break;
    case "raise":
      if (i > 0) [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]];
      paintStage();
      break;
    case "dismiss":
      queue.splice(i, 1);
      paintStage();
      break;
    case "speed": {
      const rates = audioMode
        ? [0.75, 1, 1.25, 1.5, 2]
        : player?.getAvailablePlaybackRates?.() || [];
      if (!rates.length) {
        message("Start playback to adjust speed.");
        break;
      }
      speed = rates[(rates.indexOf(speed) + 1) % rates.length];
      if (audioMode) audio.playbackRate = speed;
      else player?.setPlaybackRate(speed);
      paintStage();
      break;
    }
    case "loop": {
      const t = Number($("#position").value);
      if (loopA === null) loopA = t;
      else if (loopB !== null) loopA = loopB = null;
      else if (t > loopA) loopB = t;
      else message("Choose an end time after " + time(loopA) + ".");
      paintStage();
      break;
    }
    case "mini": {
      if (!desktop) return false;
      const mini = document.body.classList.toggle("mini");
      if (mini) {
        closeStage();
        if (audioMode) ensureLyrics();
        $("#miniText").textContent = songs[current].title;
      }
      window.pulseBridge.postMessage(mini ? "mini:on" : "mini:off");
      break;
    }
    default:
      return false;
  }
  return true;
}
window.addEventListener("pagehide", save);
window.addEventListener("keydown", (e) => {
  if (
    dialog.open ||
    (e.target.matches("input,textarea,select,button") && e.key !== "Escape")
  )
    return;
  if (e.key === "Escape") closeStage();
  if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.altKey)
    openStage("lyrics");
  if (e.code === "Space") {
    e.preventDefault();
    action("play");
  }
});
if ("mediaSession" in navigator) {
  for (const [name, act] of Object.entries({
    nexttrack: "next",
    previoustrack: "prev",
    play: "play",
    pause: "play",
  })) {
    navigator.mediaSession.setActionHandler(name, () => {
      if ((name === "play" && playing) || (name === "pause" && !playing))
        return;
      action(act);
    });
  }
}
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  const files = Array.from(e.dataTransfer.files).filter((f) =>
    f.type.startsWith("audio/"),
  );
  if (files.length) {
    closeStage();
    $("#files").onchange({ target: { files } });
  }
});

function nav(a, n, t) {
  return `<button class="${page === a ? "active" : ""}" title="${t}" data-action="go:${a}">${icon(n)}<span>${t}</span></button>`;
}
function sidebar() {
  $("aside").innerHTML =
    `<strong><button data-action="rail" title="Toggle library">${icon("audio-lines")}</button><span>Pulse</span></strong><nav>${nav("Home", "house", "Discover")}${nav("Search", "search", "Search")}${nav("Library", "library", "Your Library")}</nav><hr><nav>${nav("Liked Songs", "heart", "Liked Songs")}${nav("Recently Played", "history", "Recently Played")}${nav("Offline", "folder", "Offline")}<button data-action="discord" title="Discord activity">${icon("radio")}<span>Discord</span></button><button data-action="listen" title="Listen Along">${icon("users")}<span>Listen Along</span></button></nav><hr><div class="heading">Playlists ${btn("new", "plus", "Create playlist")}</div>${state.lists.map(([name, list], i) => `<button class="plist" data-action="go:p${i}">${playlistArt(list)}${esc(name)}</button>`).join("")}`;
}

const mixNames = [
  "Slow Bloom",
  "After Dark",
  "Electric Haze",
  "Velvet Hours",
  "Daybreak",
  "Neon Drive",
];
function hero() {
  const i = [0, 1, 3][slide];
  return (
    '<div class="hero" style="--photo:url(' +
    artwork(songs[i]) +
    ')"><div class="heroCopy"><small>' +
    icon("disc-3") +
    " Artist spotlight</small><h1>" +
    songs[i].artist +
    '</h1><div class="actions"><button class="green" data-action="artist">' +
    icon("play") +
    'Play now</button><button class="outline" data-action="follow">' +
    (state.follow.includes(i)
      ? icon("check") + "Following"
      : icon("plus") + "Follow") +
    '</button></div></div><button class="vinyl" data-action="artist" title="Play ' +
    songs[i].artist +
    '"><span></span>' +
    img(i) +
    '</button><div class="dots">' +
    [0, 1, 2]
      .map(
        (j) =>
          '<button class="' +
          (slide === j ? "selected" : "") +
          '" data-action="slide:' +
          j +
          '" title="Spotlight ' +
          (j + 1) +
          '"></button>',
      )
      .join("") +
    "</div></div>"
  );
}
function cards() {
  return (
    '<div class="cards">' +
    mixes
      .map(
        (m, j) =>
          '<button data-action="go:m' +
          j +
          '"><div class="art" style="background-image:url(' +
          thumbnail(songs[m[0]]) +
          ')"><small>0' +
          (j + 1) +
          "</small>" +
          icon("audio-lines") +
          "</div><b>" +
          mixNames[j] +
          "</b><span>" +
          m
            .slice(0, 2)
            .map((i) => songs[i].artist)
            .join(", ") +
          "</span></button>",
      )
      .join("") +
    "</div>"
  );
}
const requestedTitles = new Set();
const titles = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (offlineMode || !entry.isIntersecting) continue;
      const index = Number(entry.target.dataset.track);
      const song = songs[index];
      if (
        song?.album !== "YouTube" ||
        !song.title.startsWith("YouTube • ") ||
        requestedTitles.has(index)
      )
        continue;
      requestedTitles.add(index);
      fetch(
        "https://www.youtube.com/oembed?format=json&url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=" + song.id),
      )
        .then((r) => r.json())
        .then((data) => {
          if (!data.title) return;
          song.title = data.title;
          song.artist = data.author_name || song.artist;
          save();
          document
            .querySelectorAll('[data-track="' + index + '"]')
            .forEach((element) => {
              element.querySelector("b").textContent = song.title;
              element.querySelector("span").textContent = song.artist;
            });
          if (current === index) transport();
        })
        .catch(() => {});
    }
  },
  { rootMargin: "100px" },
);
function rows(list) {
  visible = list;
  return (
    list
      .map((i, j) => {
        let s = songs[i];
        return `<div class="row ${current === i ? "current" : ""}"><button data-track="${i}" data-action="song:${j}"><em>${current === i ? icon("audio-lines") : j + 1}</em>${img(i)}<div><b>${esc(s.title)}</b><span>${esc(s.artist)}</span></div></button><span>${esc(s.album)}</span>${s.offline ? btn("removeOffline:" + i, "check", "Remove offline copy", "on") : btn("download:" + i, "download", s.url || desktop ? "Download for offline listening" : "Add offline audio")}${like(i)}<span>${s.duration ? time(s.duration) : "–"}</span>${btn("add:" + i, "ellipsis", "Add to playlist")}</div>`;
      })
      .join("") || "<p>No tracks here yet.</p>"
  );
}
function like(i) {
  return btn(
    "like:" + i,
    "heart",
    state.liked.includes(i) ? "Unlike" : "Like",
    state.liked.includes(i) ? "on filled" : "",
  );
}
function heading(t, a) {
  return `<div class="heading"><h2>${t}</h2><button data-action="go:${a}">Show all</button></div>`;
}
function render() {
  if (savingPower()) { needsRender=true; return; }
  if (location.hostname === "127.0.0.1" && !$("#switchHost")) {
    const link = document.createElement("a");
    link.id = "switchHost";
    link.href = "//localhost:" + location.port + location.pathname;
    link.textContent =
      "YouTube unavailable? Open Pulse on localhost. Saved libraries are separate.";
    $("header").after(link);
  }
  sidebar();
  let list,
    title = page,
    extra = "",
    index = +page.slice(1);
  if (page === "Home")
    extra =
      hero() +
      (state.recent.length
        ? heading("Recently played", "Recently Played") +
          '<div class="recents">' +
          state.recent
            .slice(0, 6)
            .map(
              (i) =>
                '<div><button data-track="' +
                i +
                '" data-action="recent:' +
                i +
                '">' +
                img(i) +
                "<div><b>" +
                esc(songs[i].title) +
                "</b><span>" +
                esc(songs[i].artist) +
                "</span></div></button>" +
                btn("add:" + i, "ellipsis", "Add to playlist") +
                "</div>",
            )
            .join("") +
          "</div>"
        : "") +
      heading("Mixes for you", "Mixes") +
      cards() +
      heading("Quick picks", "Trending") +
      rows(trends.slice(0, 6));
  else if (page === "Mixes") extra = cards();
  else if (page === "Library")
    extra =
      state.lists
        .map(
          ([n, l], j) =>
            `<button class="plist" data-action="go:p${j}">${playlistArt(l)}${esc(n)} · ${l.length}</button>`,
        )
        .join("") +
      '<div class="actions collection"><button class="outline" data-action="new">Create playlist</button><button class="outline" data-action="transfer">Import Spotify playlist</button></div><h2>Following</h2>' +
      state.follow
        .map(
          (i) =>
            `<button class="plist" data-action="go:f${i}">${img(i)}${songs[i].artist}</button>`,
        )
        .join("");
  else if (page === "Search") {
    const q = search.value.trim().toLowerCase();
    extra =
      "<p>Search your library or paste a YouTube, YouTube Music or direct audio URL.</p>";
    if (offlineMode) extra = "<p>Searching saved music only.</p>";
    if (!offlineMode && playlistId(search.value))
      extra +=
        '<button class="outline" data-action="importList">Import YouTube playlist</button>';
    if (!offlineMode && source())
      extra +=
        '<div class="actions"><button class="green" data-action="link">Play now</button><button class="outline" data-action="enqueue">Add to queue</button><button class="outline" data-action="saveLink">Save to playlist</button>' +
        (source().url || desktop
          ? btn("downloadLink", "download", "Download track", "downloadAction")
          : "") +
        "</div>";
    list = songs
      .flatMap((s, i) => (s.removed || (offlineMode && !s.offline) ? [] : [i]))

      .filter((i) =>
        [songs[i].title, songs[i].artist, songs[i].album]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );

    if (desktop && !offlineMode && !source() && !playlistId(search.value)) {
      extra =
        "<p>Type a song, artist, lyrics or mood and press Enter to search YouTube.</p>";
      if (q) {
        extra +=
          '<button class="green" data-action="onlineSearch">' +
          icon("search") +
          (searchState === "loading" ? "Searching…" : "Search YouTube") +
          "</button>";
        if (searchState === "done") {
          extra += "<h2>YouTube results</h2>";
          list = resultIds;
          if (!list.length) {
            extra += "<p>No matches. Try another title or artist.</p>";
            list = null;
          }
        } else {
          if (searchState === "error")
            extra += "<p>Couldn’t reach YouTube. Try searching again.</p>";
          if (list.length) extra += "<h2>In your library</h2>";
          else list = null;
        }
      }
    }
  } else if (page.startsWith("p")) [title, list] = state.lists[index];
  else if (page.startsWith("m")) {
    list = mixes[index];
    title = mixNames[index];
  } else if (page.startsWith("f")) {
    title = songs[index].artist;
    list = artistSongs(index);
  } else
    list = {
      "Liked Songs": state.liked,
      "Recently Played": state.recent,
      Offline: songs.flatMap((song, i) => (song.offline ? [i] : [])),
      Trending: trends,
      Queue: queue,
    }[page];
  if (page === "Search" && playlistCode(search.value)) {
    extra =
      '<button class="green" data-action="transfer">Import Spotify playlist</button>';
    list = null;
  }
  if (page.startsWith("p"))
    extra =
      '<button class="outline" data-action="go:Search">Find songs to add</button>';
  if ((page === "Liked Songs" || page.startsWith("p")) && list.length) {
    const count = list.filter((i) => songs[i].offline).length;
    extra =
      '<div class="actions collection">' +
      btn("batch", "download", "Download collection", "downloadAction") +
      (count
        ? '<button class="outline" data-action="playSaved">' +
          icon("play") +
          "Play offline</button>"
        : "") +
      extra +
      "</div><p>" +
      count +
      " of " +
      list.length +
      " available offline</p>";
  }
  if (page === "Offline")
    extra =
      '<button class="outline" data-action="import">Choose audio files</button><p>Imported songs stay on this device. Paste a downloadable audio link into Search to save it here. Saved music plays here without internet.</p>';
  if (offlineMode && page === "Offline")
    extra =
      '<button class="outline" data-action="import">Choose audio files</button><p>Offline mode is on. Only music saved on this device can play. Turn it off to stream or download.</p>';
  if (page === "Offline" && list.length) {
    const sort = localStorage.offlineSort || "Added";
    if (sort === "Title")
      list.sort((a, b) => songs[a].title.localeCompare(songs[b].title));
    if (sort === "Artist")
      list.sort((a, b) => songs[a].artist.localeCompare(songs[b].artist));
    if (sort === "Most played")
      list.sort((a, b) => (state.plays[b] || 0) - (state.plays[a] || 0));
    extra +=
      '<div class="actions savedTools"><button class="green" data-action="shuffleSaved">' +
      icon("shuffle") +
      ' Shuffle saved</button><label>Sort<select id="offlineSort">' +
      ["Added", "Title", "Artist", "Most played"]
        .map(
          (n) =>
            "<option " + (n === sort ? "selected" : "") + ">" + n + "</option>",
        )
        .join("") +
      "</select></label></div>";
  }
  $("article").innerHTML =
    (page === "Home" ? "" : "<h2>" + esc(title) + "</h2>") +
    extra +
    (list ? rows(list) : "");
  if (offlineMode) {
    for (const button of document.querySelectorAll(
      'article [data-action="batch"],article [data-action^="download:"]',
    ))
      button.remove();
    for (const row of document.querySelectorAll(".row [data-track]")) {
      if (!songs[+row.dataset.track].offline) {
        row.closest(".row").classList.add("unavailable");
        row.title = "Not saved offline";
      }
    }
  }
  if ($("#offlineSort"))
    $("#offlineSort").onchange = (e) => {
      localStorage.offlineSort = e.target.value;
      render();
    };
  titles.disconnect();
  document.querySelectorAll("[data-track]").forEach((el) => titles.observe(el));
  draw();
}
const artistSongs = (i) =>
  songs.flatMap((s, j) => (s.artist === songs[i].artist ? [j] : []));
function go(p, push = true) {
  closeStage();
  page = p;
  if (push) history.pushState(p, "", "#" + encodeURIComponent(p));
  $("main").scrollTop = 0;
  render();
  if (p === "Search") search.focus();
}
window.onpopstate = (e) => go(e.state || "Home", false);
$("#back").onclick = () => history.back();
$("#forward").onclick = () => history.forward();
search.oninput = () => {
  searchSeq++;
  searchState = "";
  for (const id of resultIds)
    if (id < 0 && !queue.includes(id)) delete songs[id];
  resultIds = [];
  if (page === "Search") render();
  else go("Search");
};
search.onclick = () => {
  if (page !== "Search") go("Search");
};

function playlistId(value) {
  try {
    const u = new URL(value.trim());
    if (!/^(?:(?:music|www|m)\.)?youtube\.com$|^youtu\.be$/.test(u.hostname))
      return;
    const id = u.searchParams.get("list");
    if (/^[a-zA-Z0-9_-]{2,150}$/.test(id || "")) return id;
  } catch {}
}
let importer, importTimeout;
dialog.addEventListener("close", () => {
  clearTimeout(importTimeout);
  importer?.destroy?.();
  importer = null;
});
function importPlaylist(id) {
  modal(
    '<h2>Import playlist</h2><form><input placeholder="Playlist name" required maxlength="60"><div id="previewList"></div><p>Loading public YouTube playlist…</p><button class="green" disabled>Save playlist</button></form>',
  );
  const form = $("dialog form");
  const note = form.querySelector("p");
  const fail = () =>
    (note.textContent =
      "Could not read this playlist. Check that it is public and allows embedded playback, or create a playlist with individual links.");
  const deadline = Date.now() + 16000;
  function check() {
    if (!form.isConnected || !dialog.open) return;
    const ids = importer?.getPlaylist?.()?.filter((v) => /^[\w-]{11}$/.test(v));
    if (ids?.length) {
      note.textContent = ids.length + " tracks available";
      form.querySelector("button").disabled = false;
      form.onsubmit = (e) => {
        e.preventDefault();
        const name = form.querySelector("input").value.trim();
        if (!name) return;
        const tracks = ids.map((v) =>
          storeTrack(source("https://youtu.be/" + v)),
        );
        state.lists.unshift([name, [...new Set(tracks)]]);
        save();
        dialog.close();
        go("p0");
      };
      return;
    }
    if (Date.now() > deadline) return fail();
    if (!importer && window.YT?.Player)
      importer = new YT.Player("previewList", {
        width: "100%",
        height: 205,
        events: {
          onReady: (e) =>
            e.target.cuePlaylist({ listType: "playlist", list: id }),
          onError: fail,
        },
      });
    importTimeout = setTimeout(check, 350);
  }
  if (!window.YT && !document.querySelector('script[src*="iframe_api"]')) {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  }
  check();
}
function source(value = search.value) {
  if (playlistCode(value)) return;
  try {
    const u = new URL(value.trim());

    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
      return;
    const host = u.hostname.replace(/^(www|music|m)\./, "");
    if (["youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) {
      const id =
        host === "youtu.be"
          ? u.pathname.slice(1)
          : u.searchParams.get("v") ||
            u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
      if (/^[\w-]{11}$/.test(id || ""))
        return {
          id,
          title: "YouTube • " + id,
          artist: "YouTube Music",
          album: "YouTube",
          cover: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
        };
      return;
    }
    return {
      url: u.href,
      title: decodeURIComponent(u.pathname.split("/").pop()) || "Live stream",
      artist: u.hostname,
      album: "Direct audio",
      cover: "assets/local.svg",
    };
  } catch {}
}
search.onkeydown = (e) => {
  if (e.key === "Enter" && !e.isComposing) {
    if (playlistCode(search.value)) return action("transfer");
    if (source()) action(e.shiftKey ? "enqueue" : "link");
    else keywordSearch();
  }
};
const notice = $("#notice");
let timer;
function message(text) {
  clearTimeout(timer);
  notice.textContent = text;
  notice.hidden = !text;
  if (text) timer = setTimeout(() => (notice.hidden = true), 7500);
}
function downloadButton(i) {
  if (offlineMode && !songs[i].offline) return "";
  return songs[i].offline
    ? btn("go:Offline", "check", "Saved offline · Open downloads", "downloadMain saved")
    : btn("download:" + i, "download", "Download for offline listening", "downloadMain");
}
function transport() {
  if (savingPower()) { needsRender=true; return; }
  document.body.style.setProperty(
    "--miniArt",
    "url(" + artwork(songs[current]) + ")",
  );
  let s = songs[current];
  $("footer").innerHTML =
    `<div class="now"><button class="expandCover" title="Now playing" data-action="expand">${img(current)}</button><div class="songLabel" data-action="expand"><b>${esc(s.title)}</b><span>${esc(s.artist)}</span></div><div class="compactDownload">${downloadButton(current)}</div>${like(current)}${btn("add:" + current, "list-music", "Add to playlist", "saveTrack")}</div><div class="center"><div class="controls">${btn("shuffle", "shuffle", "Shuffle", shuffle ? "on" : "")}${btn("prev", "skip-back", "Previous", "filled")}${btn("play", playing || retryTimer ? "pause" : "play", retryTimer ? "Pause retry" : playing ? "Pause" : "Play", "round filled")}${btn("next", "skip-forward", "Next", "filled")}${btn("repeat", "repeat-1", "Repeat track", repeat ? "on" : "")}</div><div class="seek"><small id="elapsed">0:00</small><input type="range" aria-label="Seek" id="position" value="0"><small id="total">${time(s.duration || 0)}</small></div></div><div class="right">${btn("tab:lyrics", "mic-2", "Lyrics")}${btn("tab:queue", "list-music", "Up next")}${downloadButton(current)}${btn("mute", volume ? "volume-2" : "volume-x", "Mute")}<input type="range" aria-label="Volume" id="volume" value="${volume}"></div>`;
  $("#volume").oninput = (e) => setVolume(+e.target.value);
  $("#position").oninput = (e) =>
    audioMode
      ? (audio.currentTime = +e.target.value)
      : player?.seekTo?.(+e.target.value, true);
  paintStage();
  draw();
  tick();
}
function tick() {
  if (sleepUntil > 0 && Date.now() >= sleepUntil) finishSleep();
  let localTrack = audioMode,
    d =
      (localTrack ? audio.duration : player?.getDuration?.()) ||
      songs[current].duration ||
      0,
    t = (localTrack ? audio.currentTime : player?.getCurrentTime?.()) || 0;
  displayClock(t);
  if (savingPower()) return;
  $("#elapsed").textContent = time(t);
  $("#total").textContent = Number.isFinite(d) ? time(d) : "LIVE";
  if (!Number.isFinite(d)) d = 0;
  let bar = $("#position");
  bar.disabled = !d;
  bar.max = d;
  bar.value = t;
  bar.style.setProperty("--fill", (100 * t) / (d || 1) + "%");
  $("#volume").style.setProperty("--fill", volume + "%");
}
function setVolume(v) {
  volume = v;
  localStorage.pulseVolume = v;
  audio.volume = v / 100;
  player?.setVolume?.(v);
  tick();
}
function remember() {
  const song = songs[current];
  if (song.id && song.album === "YouTube") {
    const data = player?.getVideoData?.();
    if (data?.video_id === song.id && data.title) {
      song.title = data.title;
      song.artist = data.author || song.artist;
    }
  }
  if (Number.isFinite(audio.duration) && song.url)
    song.duration = Math.floor(audio.duration);
  state.recent = [current, ...state.recent.filter((j) => j !== current)].slice(
    0,
    50,
  );
  save();
  render();
}
function status(v) {
  if (v && !playing) {
    if (!counted) {
      state.plays[current] = (state.plays[current] || 0) + 1;
      counted = true;
    }
    remember();
    scheduleNext();
    if ("mediaSession" in navigator)
      navigator.mediaSession.metadata = new MediaMetadata({
        title: songs[current].title,
        artist: songs[current].artist,
      });
  }
  if (playing !== v) {
    playing = v;
    room.publish();
    discord.update();
    transport();
  }
}
for (const device of [localPlayer, remotePlayer]) {
  device.onplaying = () => {
    if (device !== audio) return;
    if (audioMode) {
      clearTimeout(retryTimer); retryTimer = null; retryAttempt = retryPosition = 0; streamFailed = false;
      message("");
      status(true);
    }
  };
  device.onpause = () => {
    if (device === audio) status(false);
  };
  device.onended = () => {
    if (device === audio) step(1, true);
  };
}
let retryTimer, retryAttempt = 0, retryPosition = 0;
function quietRetry() {
  if (retryTimer || offlineMode || songs[current].offline) return;
  streamFailed = true;
  status(false);
  if (streamPaused) return;
  const request = playRequest;
  retryPosition = audio.currentTime || retryPosition;
  const wait = Math.min(60000, 2000 * 2 ** Math.min(5, retryAttempt++));
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (request !== playRequest || streamPaused) return;
    if (!navigator.onLine) return quietRetry();
    start(current, true, true);
  }, wait);
  transport();
}
let triedBuffer = false;
async function bufferTrack() {
  if (
    triedBuffer ||
    !desktop ||
    !audioMode ||
    !songs[current].id ||
    songs[current].offline ||
    objectURL
  )
    return;
  streams.delete(songs[current].id);
  triedBuffer = true;
  const request = playRequest,
    position = audio.currentTime || retryPosition || 0;
  resolvingStream = new AbortController();
  document.body.classList.add("resolving");
  try {
    const blob = await getAudio(songs[current].id);
    if (request !== playRequest) return;
    objectURL = URL.createObjectURL(blob);
    audio.src = objectURL;
    if (position) audio.currentTime = position;
    audio.volume = volume / 100;
    if (!streamPaused) playAudio();
  } catch (e) {
    if (request !== playRequest) return;
    quietRetry();
  } finally {
    if (request === playRequest) {
      resolvingStream = null;
      document.body.classList.remove("resolving");
    }
  }
}
remotePlayer.onerror = () => {
  if (audio !== remotePlayer || !audio.error || resolvingStream || streamPaused || !audioMode) return;
  if (desktop && songs[current].id && !objectURL && !triedBuffer) bufferTrack();
  else quietRetry();
};
function playAudio() {
  const request = playRequest;
  if (audio === localPlayer) prepareEQ(audio);
  audio.play().catch((err) => {
    if (request === playRequest && err.name !== "AbortError" && audioMode) {
      if (resolvingStream) return;
      if (
        desktop &&
        songs[current].id &&
        !songs[current].offline &&
        !objectURL &&
        !triedBuffer
      )
        return bufferTrack();
      if (!songs[current].offline) return quietRetry();
      status(false);
      message(
        "Unable to play this source. Try a direct MP3 or audio stream link.",
      );
    }
  });
}

const streams = new Map();
let warmTimer;
function resolveSong(id, signal) {
  const entry = streams.get(id);
  if (entry && entry.until > Date.now()) return entry.task;
  const task = streamAudio(id, signal);
  streams.set(id, { task, until: Date.now() + 240000 });
  if (streams.size > 8) streams.delete(streams.keys().next().value);
  task.catch(() => {
    if (streams.get(id)?.task === task) streams.delete(id);
  });
  return task;
}
function scheduleNext() {
  clearTimeout(warmTimer);
  if (savingPower() || !desktop || offlineMode) return;
  warmTimer = setTimeout(() => {
    if (savingPower() || !playing || shuffle || repeat || receiving || sleepUntil === -1) return;
    const next = songs[queue[queue.indexOf(current) + 1]];
    if (next?.id && !next.offline)
      resolveSong(next.id, new AbortController().signal).catch(() => {});
  }, 1500);
}
let resolvingStream = null,
  streamFailed = false,
  streamPaused = false;
let objectURL,
  playRequest = 0;
async function start(i, automatic = false, retry = false) {
  clearTimeout(retryTimer); retryTimer = null;
  if (!retry) { retryAttempt = 0; retryPosition = 0; }
  if (i < 0) i = keepTrack(i);
  if (offlineMode && !songs[i]?.offline)
    return message(
      "This track isn’t saved. Turn off offline mode to stream it.",
    );
  const request = ++playRequest;
  triedBuffer = false;
  resolvingStream?.abort();
  resolvingStream = null;
  streamFailed = false;
  streamPaused = false;
  document.body.classList.remove("resolving");

  if (!retry) counted = false;
  speed = 1;
  loopA = loopB = null;
  if (objectURL) {
    URL.revokeObjectURL(objectURL);
    objectURL = null;
  }

  message("");
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  player?.stopVideo?.();
  current = i;
  let s = songs[i];
  playing = false;
  discord.update();
  audioMode = !!(s.url || s.offline || (desktop && s.id));
  video.hidden = audioMode;
  if (
    !stage.hidden ||
    (!automatic &&
      localStorage.pulseExpand !== "no" &&
      !document.body.classList.contains("mini") &&
      innerWidth > 820)
  )
    openStage();
  audio = s.offline ? localPlayer : remotePlayer;
  if (s.offline) prepareEQ(audio);
  audio.playbackRate = 1;
  if (audioMode) {
    if (s.offline) {
      render();
      transport();
      try {
        const blob = await readAudio(audioKey(s));
        if (request !== playRequest) return;
        if (!blob) throw Error();
        objectURL = URL.createObjectURL(blob);
      } catch {
        message("Offline copy missing. Import or download the track again.");
        return;
      }
    }
    let stream;
    if (desktop && s.id && !s.offline) {
      resolvingStream = new AbortController();
      document.body.classList.add("resolving");
      render();
      transport();
      try {
        const info = await resolveSong(s.id, resolvingStream.signal);
        if (request !== playRequest) return;
        stream = info.url;
        if (s.title.startsWith("YouTube •") && info.title) {
          s.title = searchText(info.title);
          s.artist = searchText(info.channel || s.artist);
        }
        if (Number.isFinite(info.duration)) s.duration = info.duration;
      } catch (error) {
        if (request !== playRequest) return;
        return await bufferTrack();
      } finally {
        if (request === playRequest) {
          resolvingStream = null;
          document.body.classList.remove("resolving");
        }
      }
    }
    audio.src = stream || objectURL || s.url;
    if (retryPosition) audio.currentTime = retryPosition;
    audio.volume = volume / 100;
    if (!streamPaused) playAudio();
  } else {
    video.querySelector("a").href = "https://www.youtube.com/watch?v=" + s.id;
    if (ready) player.loadVideoById(s.id);
    else if (!player && window.YT?.Player) createPlayer();
    else if (!window.YT) {
      let script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () =>
        message(
          "YouTube could not load. Check your connection and press Play to retry.",
        );
      document.head.append(script);
    }
  }
  render();
  transport();
}
function createPlayer() {
  if (audioMode) return;
  player = new YT.Player("yt", {
    videoId: songs[current].id,
    playerVars: { autoplay: 1, playsinline: 1 },
    events: {
      onReady: () => {
        ready = true;
        setVolume(volume);
        if (!audioMode) player.loadVideoById(songs[current].id);
      },
      onAutoplayBlocked: () =>
        message("Press Play inside the YouTube player to start."),
      onError: () => {
        if (!video.hidden) {
          status(false);
          message(
            "YouTube could not play this track. Open it on YouTube or try another link.",
          );
        }
      },
      onStateChange: (e) => {
        if (audioMode) return;
        if (e.data === 1) message("");
        status(e.data === 1);
        if (e.data === 0) step(1, true);
      },
    },
  });
}
window.onYouTubeIframeAPIReady = () => {
  if (!video.hidden) createPlayer();
};
function step(dir, ended = false) {
  if (ended && sleepUntil === -1) return finishSleep();
  if (ended && receiving) return;
  if (offlineMode) {
    queue = queue.filter((i) => songs[i].offline);
    if (!queue.length) return message("No saved tracks in this queue.");
  }
  let j = queue.indexOf(current);
  start(
    ended && repeat
      ? current
      : queue[
          (j +
            (shuffle && queue.length > 1
              ? 1 + Math.floor(Math.random() * (queue.length - 1))
              : dir) +
            queue.length) %
            queue.length
        ],
    ended,
  );
}
// A press inside followed by a release outside is a drag, not dismissal.
let backdropPress = false;
function outsideDialog(e) {
  const r = dialog.getBoundingClientRect();
  return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
}
dialog.addEventListener("pointerdown", e => { backdropPress = e.button === 0 && outsideDialog(e); });
dialog.addEventListener("click", e => {
  if (backdropPress && outsideDialog(e)) dialog.close();
  backdropPress = false;
});
const jobs = document.createElement("div");
jobs.id = "backgroundJobs";
document.body.append(jobs);
let conversion = null, resumeDownload = null, downloadController = null;
function jobButton(id,label,open) {
  let button = jobs.querySelector("#"+id);
  if (!button) { button = document.createElement("button"); button.id=id; jobs.append(button); }
  button.textContent=label;
  button.onclick=open;
}
function showDownloads() {
  modal('<h2>Downloads</h2><div id="downloadReview"></div>');
  updateReview();
}
function toggleDownload() {
  if (resumeDownload) {
    const resume = resumeDownload;
    resumeDownload = null;
    resume();
  } else {
    let release;
    const wait = new Promise(resolve => {release=resolve});
    resumeDownload = Object.assign(release,{wait});
    if (downloadController) {downloadController.paused = true; downloadController.abort();}
  }
  updateReview();
}
function modal(html) {
  dialog.innerHTML = btn("close", "x", "Close") + html;
  dialog.showModal();
  draw();
}
function toggle(list, i) {
  let j = list.indexOf(i);
  if (j < 0) list.unshift(i);
  else list.splice(j, 1);
}
function storeTrack(track) {
  const existing = songs.findIndex((s) =>
    track.id ? s.id === track.id : s.url === track.url,
  );
  if (existing >= 0) return existing;
  state.links.push(track);
  return songs.push(track) - 1;
}

const failures = new Map();
let review = [],
  batchRunning = false;
function updateReview() {
  if (batchRunning) jobButton("downloadJob",resumeDownload ? "Downloads · Paused" : "Downloads",showDownloads);
  else $("#downloadJob")?.remove();
  const panel = $("#downloadReview");
  if (!panel) return;
  const count = review.filter((i) => songs[i].offline).length;
  panel.innerHTML =
    '<p role="status">' +
    count +
    " of " +
    review.length +
    ' saved on this device</p><progress value="' +
    count +
    '" max="' +
    review.length +
    '"></progress>' +
    (batchRunning ? '<button class="outline" data-action="pauseDownload">'+(resumeDownload ? "Resume downloads" : "Pause downloads")+'</button>' : "") +
    (!desktop && review.some((i) => songs[i].id && !songs[i].offline)
      ? "<p>YouTube streams online. Choose a matching audio file from your device to play that song offline.</p>"
      : "") +
    review
      .map((i) => {
        const song = songs[i];
        const label = song.offline
          ? "Saved"
          : downloading.has(i)
            ? (resumeDownload ? "Paused" : "Downloading…")
            : failures.get(i) ||
              (!desktop && !song.url ? "Audio file needed" : "Waiting");
        return (
          '<div class="downloadRow">' +
          img(i) +
          "<div><b>" +
          esc(song.title) +
          "</b><small>" +
          esc(label) +
          "</small></div>" +
          (song.offline
            ? icon("check")
            : downloading.has(i)
              ? ""
              : ((desktop || song.url) && failures.has(i)
                  ? btn("retryDownload:" + i, "download", "Retry download")
                  : "") +
                ((!desktop && !song.url) || failures.has(i)
                  ? '<button data-action="attach:' +
                    i +
                    '">Choose file</button>'
                  : "")) +
          "</div>"
        );
      })
      .join("");
  draw();
}
async function downloadList(list) {
  if (batchRunning) return showDownloads();
  review = [...new Set(list)];
  batchRunning = true;
  showDownloads();
  try {
    for (const i of review) {
      while (resumeDownload) await resumeDownload.wait;
      const song = songs[i];
      if (!song.offline && (desktop || song.url)) await download(i, true);
    }
  } finally {
    batchRunning = false;
    resumeDownload = null;
    updateReview();
    if (!dialog.open)
      message(
        review.filter((i) => songs[i].offline).length +
          " of " +
          review.length +
          " available offline",
      );
  }
}
function attach(i) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "audio/*";
  input.onchange = () => {
    if (input.files[0]) download(i, true, input.files[0]);
  };
  input.click();
}
function showDownloadProgress(i, busy) {
  document.querySelectorAll('[data-action="download:' + i + '"]').forEach(button => {
    button.disabled = busy;
    button.setAttribute("aria-busy", String(busy));
    button.title = busy ? "Downloading…" : "Download for offline listening";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = icon(busy ? "loader-circle" : "download");
  });
}
async function download(i, batch = false, localFile = null) {
  const song = songs[i];
  if (song.offline) return message("Already saved in Offline.");
  if (downloading.has(i)) return message("Download in progress…");
  downloading.add(i);
  draw();
  failures.delete(i);
  updateReview();
  if (!batch) message("Downloading " + song.title + "…");
  try {
    let file;
    if (localFile) file = await validateAudio(localFile);
    else while (!file) {
      while (resumeDownload) await resumeDownload.wait;
      const controller = downloadController = new AbortController();
      try {
        file = song.id ? await validateAudio(await getAudio(song.id,controller.signal)) : await downloadAudio(song.url,controller);
      } catch (error) {
        if (!controller.signal.aborted || !controller.paused) throw error;
      } finally { downloadController = null; }
    }
    while (resumeDownload) await resumeDownload.wait;
    await saveAudio(audioKey(song), file);
    if (song.id) state.copies[song.id] = true;
    song.offline = true;
    rememberArt(song);
    save();
    render();
    transport();
    if (!batch) message("Saved to Offline • " + song.title);
  } catch (error) {
    const detail =
      error.name === "TypeError"
        ? "Download blocked or unavailable. Try a local file."
        : error.message;
    failures.set(i, detail);
    if (!batch) message(detail);
  } finally {
    downloading.delete(i);
    showDownloadProgress(i, false);
    draw();
    updateReview();
  }
}

async function removeOffline(i) {
  const song = songs[i];
  if (
    !confirm(
      "Remove the offline copy of " +
        song.title +
        "? Your original file will not change.",
    )
  )
    return;
  try {
    await deleteAudio(audioKey(song));
    if (song.id) delete state.copies[song.id];
    song.offline = false;
    if (song.imported) {
      song.removed = true;
      for (const list of [
        state.liked,
        state.recent,
        ...state.lists.map((l) => l[1]),
        queue,
      ]) {
        const j = list.indexOf(i);
        if (j >= 0) list.splice(j, 1);
      }
      if (!queue.length) queue = [...trends];
      if (current === i) {
        ++playRequest;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        URL.revokeObjectURL(objectURL);
        objectURL = null;
        current = queue[0];
        audioMode = false;
        playing = false;
        transport();
      }
    }
    save();
    render();
    transport();
    message("Offline copy removed");
  } catch {
    message("Could not remove this copy.");
  }
}
function action(key) {
  let [a, arg] = key.split(":"),
    i = +arg,
    f = [0, 1, 3][slide];
  if (a === "transfer") {
    if (!desktop || offlineMode)
      return message("Use the Windows app in online mode to match songs.");
    if (conversion) {
      modal("");
      dialog.append(conversion);
      return;
    }
    return transfer({
      retain(root, label) {
        conversion = root;
        jobButton("conversionJob",label,()=>action("transfer"));
      },
      modal,
      searchText,
      initial: page === "Search" ? search.value : "",
      save(name, tracks, total) {
        const ids = [...new Set(tracks.map(storeTrack))];
        state.lists.unshift([name, ids]);
        save();
        const foreground = dialog.open && dialog.contains(conversion);
        conversion = null;
        $("#conversionJob")?.remove();
        if (foreground) { dialog.close(); go("p0"); } else render();
        message(
          ids.length +
            " of " +
            total +
            " tracks imported · " +
            (total - ids.length) +
            " unmatched or duplicate",
        );
      },
    });
  }
  if (a === "eq") return equalizer(modal);
  if (a === "discord") return discord.setup();
  if (a === "sleep") return sleepMenu();
  if (a === "sleepAt") {
    sleepUntil = i < 0 ? -1 : i ? Date.now() + i * 60000 : 0;
    dialog.close();
    message(
      i < 0
        ? "Playback stops after this song"
        : i
          ? "Sleep timer set for " + i + " minutes"
          : "Sleep timer off",
    );
    return;
  }
  if (a === "shuffleSaved") {
    queue = [...visible];
    if (queue.length) {
      shuffle = true;
      return start(queue[Math.floor(Math.random() * queue.length)]);
    }
    return;
  }
  if (a === "nextSong") {
    dialog.close();
    if (i === current) return message("Already playing");
    queue = queue.filter((j) => j !== i);
    queue.splice(queue.indexOf(current) + 1, 0, i);
    shuffle = false;
    transport();
    message("Playing next • " + songs[i].title);
    return;
  }
  if (a === "listen") {
    if (offlineMode)
      return message("Turn off offline mode to use Listen Along.");
    modal('<div id="roomPanel"></div>');
    paintRoom();
    return;
  }
  if (a === "hostRoom") return room.connect();
  if (a === "copyRoom")
    return navigator.clipboard
      .writeText(room.info.id)
      .then(() => ($("#roomPanel p").textContent = "Code copied"))
      .catch(
        () => ($("#roomPanel p").textContent = "Select the code to copy it."),
      );
  if (a === "leaveRoom") {
    room.stop();
    dialog.close();
    return;
  }
  if (stageAction(a, arg, i)) return;
  if (a === "onlineSearch") return keywordSearch();
  if (i < 0 && ["like", "add", "download"].includes(a)) i = keepTrack(i);
  if (a === "toggleOffline") {
    if (downloading.size || batchRunning)
      return message(
        "Wait for the current downloads to finish before switching modes.",
      );
    localStorage.pulseOffline = offlineMode ? "off" : "on";
    location.reload();
    return;
  }
  if (
    offlineMode &&
    [
      "download",
      "batch",
      "retryDownload",
      "downloadLink",
      "importList",
      "link",
      "enqueue",
    ].includes(a)
  )
    return message("Turn off offline mode to stream or download.");
  if (offlineMode && a === "play" && !songs[current]?.offline)
    return message("Select a saved track in Offline.");
  if (a === "removeOffline") return removeOffline(i);
  if (a === "playSaved") {
    queue = visible.filter((j) => songs[j].offline);
    if (queue.length) return start(queue[0]);
    return;
  }
  if (a === "pauseDownload") return toggleDownload();
  if (a === "batch") return downloadList(visible);
  if (a === "attach") return attach(i);
  if (a === "retryDownload") return downloadList(review.filter(j => !songs[j].offline));
  if (a === "download") return downloadList([i]);
  if (a === "downloadLink") {
    const track = source();
    if (track && (track.url || desktop)) {
      const j = storeTrack(track);
      save();
      return downloadList([j]);
    }
    return;
  }
  if (a === "importList") return importPlaylist(playlistId(search.value));
  if (a === "go") {
    if (document.body.classList.contains("mini")) stageAction("mini");
    return go(arg);
  }
  if (a === "slide") slide = i;
  if (a === "follow") toggle(state.follow, f);
  if (a === "artist") {
    queue = artistSongs(f);
    return start(f);
  }
  if (a === "recent") {
    queue = [...state.recent];
    return start(i);
  }
  if (a === "song") {
    const selected = visible[i];
    if (offlineMode && !songs[selected].offline)
      return message("This song is not saved offline.");
    queue = offlineMode
      ? visible.filter((j) => songs[j].offline)
      : [...visible];
    return start(selected);
  }
  if (a === "play") {
    if (retryTimer) return pausePulse();
    if (resolvingStream) {
      streamPaused = !streamPaused;
      return message(
        streamPaused ? "Will pause when ready" : "Will play when ready",
      );
    }
    if (streamFailed) return start(current);

    if (!playing && songs[current].offline && !objectURL) return start(current);
    if (audioMode)
      return playing
        ? audio.pause()
        : songs[current].offline && !objectURL
          ? start(current)
          : playAudio();
    if (!ready || video.hidden) return start(current);
    return playing ? player.pauseVideo() : player.playVideo();
  }
  if (a === "next" || a === "prev") return step(a === "next" ? 1 : -1);
  if (a === "repeat") repeat = !repeat;
  if (a === "shuffle") shuffle = !shuffle;
  if (a === "mute") {
    if (volume) localStorage.previousVolume = volume;
    setVolume(volume ? 0 : Number(localStorage.previousVolume || 75));
  }
  if (a === "import") return $("#files").click();

  if (["link", "enqueue", "saveLink"].includes(a)) {
    const track = source();
    if (!track) return;
    const j = storeTrack(track);
    save();
    if (a === "saveLink") return action("add:" + j);
    if (a === "enqueue") {
      scheduleNext();
      if (j === current) return message("This track is already selected.");
      queue = queue.filter((n) => n !== j);
      queue.splice(queue.indexOf(current) + 1, 0, j);
      message("Playing next • " + songs[j].title);
      return;
    }
    queue = [j];
    return start(j);
  }
  if (a === "stop") {
    closeStage();
    player?.stopVideo?.();
    video.hidden = true;
    status(false);
    return;
  }
  if (a === "close") return dialog.close();
  if (a === "new") {
    modal(
      '<h2>New playlist</h2><form><input required maxlength="60" placeholder="Playlist name"><textarea aria-label="Song links" placeholder="Paste song links, one per line (optional)"></textarea><p role="status"></p><button class="green">Create</button></form>',
    );
    $("form").onsubmit = (e) => {
      e.preventDefault();
      let n = $("form input").value.trim();
      if (n) {
        const links = $("form textarea").value.trim();
        const tracks = links
          ? links.split(/\s+/).map((value) => source(value))
          : [];
        if (tracks.some((t) => !t))
          return ($("form p").textContent =
            "Check the links. Use one YouTube track or direct audio URL per line.");
        const ids = tracks.map(storeTrack);
        if (Number.isInteger(i)) ids.unshift(i);
        state.lists.unshift([n, [...new Set(ids)]]);
        save();
        dialog.close();
        go("p0");
        message("Playlist created • " + n);
      }
    };
    return;
  }

  if (a === "like") toggle(state.liked, i);
  if (a === "add")
    return modal(
      '<h2>Song options</h2><button class="plist" data-action="nextSong:' +
        i +
        '">' +
        icon("skip-forward") +
        'Play next</button><p>Save to playlist</p><button class="plist" data-action="new:' +
        i +
        '">' +
        icon("plus") +
        "Create new playlist</button>" +
        state.lists
          .map(
            ([n, l], j) =>
              `<button class="plist" data-action="list:${j}:${i}">${icon(l.includes(i) ? "check" : "plus")}${esc(n)}</button>`,
          )
          .join(""),
    );
  if (a === "list") {
    const songIndex = +key.split(":")[2];
    toggle(state.lists[i][1], songIndex);
    message(
      (state.lists[i][1].includes(songIndex) ? "Added to " : "Removed from ") +
        state.lists[i][0],
    );
    dialog.close();
  }
  save();
  render();
  transport();
}
let playlistClick;
document.onclick = (e) => {
  clearTimeout(playlistClick);
  let b = e.target.closest("[data-action]");
  if (b && /^go:p\d+$/.test(b.dataset.action) && e.detail) {
    const key = b.dataset.action;
    if (e.detail === 1) {
      playlistClick = setTimeout(() => action(key), 350);
      return;
    }
    if (e.detail === 2) {
      const list = state.lists[Number(key.slice(4))][1];
      const playable = list.filter((i) => !offlineMode || songs[i].offline);
      action(key);
      if (!playable.length)
        return message(
          offlineMode
            ? "No saved tracks in this playlist."
            : "This playlist is empty.",
        );
      queue = playable;
      shuffle = false;
      repeat = false;
      return start(queue[0]);
    }
    return;
  }
  if (b) action(b.dataset.action);
};

$("#files").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  let count = 0;
  for (const file of files) {
    const url = "offline:" + crypto.randomUUID();
    try {
      await saveAudio(url, file);
      storeTrack({
        url,
        title: file.name,
        artist: "Local file",
        album: "Offline",
        cover: "assets/local.svg",
        offline: true,
        imported: true,
      });
      save();
      count++;
    } catch {
      break;
    }
  }
  go("Offline");
  message(
    count === files.length
      ? "Saved offline • " + count + " track(s)"
      : "Saved " + count + " of " + files.length + ". Check free storage.",
  );
};
if (!navigator.onLine || offlineMode) page = "Offline";
if (offlineMode) {
  queue = songs.flatMap((song, i) => (song.offline ? [i] : []));
  if (queue.length) current = queue[0];
}
window.addEventListener("offline", () =>
  message("You're offline. Open Offline to play saved music."),
);
document.body.classList.toggle("web", !desktop);
if (offlineMode) $('[data-action="lookup"]').hidden = true;
render();
transport();
async function populateArt() {
  const list = songs.filter((song, i) => i < 16 || song.offline);
  for (let i = 0; i < list.length; i += 4)
    await Promise.all(list.slice(i,i+4).map(rememberArt));
}
populateArt().then(() => {
  if (cachedArt.size) { render(); transport(); }
});
discord.update();

function updateTimers() {
  clearInterval(uiTimer);
  clearInterval(lyricTimer);
  uiTimer = setInterval(() => {
    if (playing || sleepUntil > 0) tick();
  }, savingPower() && loopB === null ? 1000 : 200);
  if (!background && playing && !stage.hidden && tab !== "queue")
    lyricTimer = setInterval(() => lyrics.tick(clockTime()),50);
}
window.pulseBackground = hidden => {
  if (hidden === background) return;
  background = hidden;
  document.body.classList.toggle("backgroundPlayer",savingPower());
  if (savingPower()) {
    clearTimeout(warmTimer);
    // Drop large lists while the user cannot see them. Keep audio and open forms alive.
    if ($("article").childElementCount > 100 || $("#upNext").childElementCount > 100) {
      $("article").replaceChildren();
      $("#upNext").replaceChildren();
      needsRender=true;
    }
  }
  if (!hidden) {
    if (needsRender) { needsRender=false; render(); transport(); }
    tick();
    if (playing) scheduleNext();
  }
  updateTimers();
};
document.addEventListener("visibilitychange",()=>window.pulseBackground(document.hidden));
updateTimers();
