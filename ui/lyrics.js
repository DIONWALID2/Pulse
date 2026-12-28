import { readAudio, saveAudio } from "./offline.js";

const clean = (s) =>
  s
    .replace(
      /\s*[\[(](?:official|audio|music video|lyrics?|visualizer|4k|hd|explicit|feat\.|ft\.)[^\])]*[\])]/gi,
      "",
    )
    .replace(/\s+(?:ft\.?|feat\.?|featuring)\s+.*$/i, "")
    .trim();
const norm = (s) =>
  clean(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export function metadata(song) {
  const title = clean(
    song.title.replace(/\.(mp3|flac|m4a|wav|ogg|opus)$/i, ""),
  );
  const [artist, ...rest] = title.split(/\s+[-–—]\s+/);
  return rest.length
    ? { artist, title: rest.join(" - ") }
    : {
        artist: song.url
          ? ""
          : song.artist.replace(/ - Topic$/, "").replace(/VEVO$/i, ""),
        title,
      };
}
function seconds(m, s) {
  return Number(m) * 60 + Number(s);
}
export function parseLrc(raw) {
  let lines = [];
  const offset = Number(raw.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  for (const row of raw.split(/\r?\n/)) {
    const text = row.replace(/\[\d+:\d+(?:\.\d+)?\]/g, "").trim();
    if (!text) continue;
    const words = [...text.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)]
      .map(([, m, s, t]) => ({ at: seconds(m, s) - offset, text: t }))
      .filter((w) => w.text);
    for (const [, m, s] of row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) {
      lines.push({
        at: seconds(m, s) - offset,
        text: text.replace(/<\d+:\d+(?:\.\d+)?>/g, ""),
        words,
      });
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}
function addTiming(lines) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      next = lines[i + 1]?.at;
    if (!line.words.length) {
      const tokens = line.text.match(/\S+\s*/gu) || [];
      const weights = tokens.map((s) => Math.sqrt([...s.trim()].length + 1));
      const total = weights.reduce((a, b) => a + b, 0);
      const length = Math.min(
        next ? next - line.at : Infinity,
        Math.max(1, tokens.length * 0.52),
      );
      let cursor = line.at;
      line.estimated = true;
      line.words = tokens.map((text, j) => {
        const at = cursor;
        cursor += (length * weights[j]) / total;
        return { text, at, end: cursor };
      });
    }
    for (const [j, word] of line.words.entries()) {
      word.end ??=
        line.words[j + 1]?.at ?? Math.min(next ?? Infinity, word.at + 0.5);
    }
  }
  return lines;
}
async function wordSource(title, artist, duration) {
  if (!artist) return null;
  const params = new URLSearchParams({ title, artist });
  if (duration) params.set("duration", Math.round(duration));
  const res = await fetch(
    "https://lyricsplus.binimum.org/v2/lyrics/get?" + params,
    { signal: AbortSignal.timeout(7000) },
  );
  if (!res.ok) return null;
  const data = await res.json();
  if (data.type !== "Word" || !Array.isArray(data.lyrics)) return null;
  const timed = data.lyrics
    .filter((l) => Number.isFinite(l.time) && l.syllabus?.length)
    .map((l) => ({
      at: l.time / 1000,
      text: l.text,
      words: l.syllabus
        .filter(
          (w) =>
            Number.isFinite(w.time) && typeof w.text === "string" && w.text,
        )
        .map((w) => ({
          text: w.text,
          at: w.time / 1000,
          end: (w.time + Math.max(40, w.duration || 0)) / 1000,
        })),
    }))
    .filter((l) => l.words.length)
    .sort((a, b) => a.at - b.at);
  if (timed.length < 2 || (duration && timed.at(-1).at > duration + 12))
    return null;
  return { source: "LyricsPlus · Word sync", timed };
}
export function lyricPanel(host, seek, offline) {
  let lines = [],
    index = -1,
    token = 0,
    offset = 0,
    key,
    followUntil = 0;
  const content = host.querySelector(".verses"),
    label = host.querySelector(".source"),
    sync = host.querySelector(".sync");
  const shift = host.querySelector("output");
  const showOffset = () =>
    (shift.textContent = (offset > 0 ? "+" : "") + offset.toFixed(1) + " s");
  host.querySelectorAll("[data-shift]").forEach(
    (button) =>
      (button.onclick = () => {
        offset = Math.round((offset + Number(button.dataset.shift)) * 10) / 10;
        localStorage.setItem("offset:" + key, offset);
        showOffset();
      }),
  );
  content.addEventListener("wheel", () => (followUntil = Date.now() + 3500));
  content.addEventListener(
    "touchstart",
    () => (followUntil = Date.now() + 3500),
  );
  function show(data) {
    label.textContent = data.source;
    lines = addTiming(data.timed || parseLrc(data.text));
    if (lines.some((l) => l.estimated))
      label.textContent = data.source + " · Estimated words";
    label.title = label.textContent;
    index = -1;
    sync.hidden = !lines.length;
    content.replaceChildren();
    content.classList.toggle("timed", !!lines.length);
    if (!lines.length) {
      const p = document.createElement("p");
      p.textContent = data.text;
      p.dir = "auto";
      content.append(p);
    } else {
      const fragment = document.createDocumentFragment();
      lines.forEach((line) => {
        const b = document.createElement("button");
        b.dir = "auto";
        if (line.words.length) {
          for (const word of line.words) {
            const el = document.createElement("span");
            el.textContent = word.text;
            el.onclick = (e) => {
              e.stopPropagation();
              followUntil = 0;
              seek(Math.max(0, word.at - offset));
            };
            b.append(el);
          }
        } else b.textContent = line.text;
        b.onclick = () => {
          followUntil = 0;
          seek(Math.max(0, line.at - offset));
        };
        fragment.append(b);
      });
      content.append(fragment);
    }
    content.scrollTop = 0;
  }
  host.querySelector("input").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 1024 * 1024) {
      label.textContent = "Choose an LRC or text file under 1 MB";
      return;
    }
    const seq = ++token;
    const data = { source: file.name, text: await file.text() };
    if (seq !== token) return;
    show(data);
    await saveAudio(key, data);
  };
  async function load(song, force = false, query) {
    const seq = ++token;
    key = "lyrics:" + (song.id || song.url);
    offset = Number(localStorage.getItem("offset:" + key) || 0);
    followUntil = 0;
    showOffset();
    show({ source: "Lyrics", text: "Looking for lyrics…" });
    const cached = await readAudio(key).catch(() => null);
    if (seq !== token) return;
    if (cached && !force) {
      show(cached);
      if (offline || cached.timed || !cached.source.startsWith("LRCLIB"))
        return;
    }
    const { artist, title } = query || metadata(song);
    const empty = (msg) => {
      show(cached || { source: "Lyrics", text: msg });
      if (cached) label.textContent = "No new match · kept saved lyrics";
    };
    if (offline && cached) return show(cached);
    if (offline)
      return empty(
        "No saved lyrics yet. Import an LRC or text file to read along offline.",
      );
    if (!title || title.startsWith("YouTube •") || (!song.id && !force))
      return empty("Import lyrics or use Find lyrics to search by file name.");
    const richer = wordSource(title, artist, song.duration).catch(() => null);
    let upgraded = false;
    const upgrade = richer.then((data) => {
      if (!data || seq !== token) return;
      upgraded = true;
      show(data);
      saveAudio(key, data).catch(() => {});
    });
    if (cached && !force) return upgrade;
    try {
      const params = new URLSearchParams({ track_name: title });
      if (artist) params.set("artist_name", artist);
      const response = await fetch("https://lrclib.net/api/search?" + params, {
        signal: AbortSignal.timeout(10500),
      });
      if (!response.ok) throw Error();
      const results = await response.json();
      if (seq !== token || upgraded) return;
      const candidates = results.filter(
        (x) =>
          norm(x.trackName) === norm(title) &&
          (!artist || norm(x.artistName).includes(norm(artist))) &&
          (x.syncedLyrics || x.plainLyrics || x.instrumental),
      );
      const score = (x) =>
        (x.syncedLyrics ? 0 : 15) +
        (song.duration ? Math.abs(x.duration - song.duration) : 0);
      const match = candidates.sort((a, b) => score(a) - score(b))[0];
      if (!match)
        return empty(
          "No matching lyrics found. You can import an LRC or text file.",
        );
      const data = {
        source: "LRCLIB · " + (match.syncedLyrics ? "Synced" : "Plain text"),
        text: match.syncedLyrics || match.plainLyrics || "Instrumental",
      };
      show(data);
      await saveAudio(key, data).catch(() => {});
    } catch {
      if (seq === token && !upgraded)
        empty("Lyrics are unavailable right now. Try again or import a file.");
    }
  }
  let lastScroll = 0;
  function tick(t) {
    if (!lines.length || !host.offsetWidth) return;
    t += offset;
    const next = lines.findLastIndex((l) => l.at <= t);
    if (next !== index) {
      content.children[index]?.classList.remove("singing");
      index = next;
      content.children[index]?.classList.add("singing");
      lastScroll = -2;
    }
    const line = content.children[index];
    if (!line) return;
    if (followUntil < Date.now() && lastScroll !== index) {
      content.scrollTo({
        top:
          line.offsetTop - content.clientHeight * 0.42 + line.offsetHeight / 2,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      lastScroll = index;
    }
    lines[index].words.forEach((word, i) => {
      const el = line.children[i];
      const progress = Math.max(
        0,
        Math.min(1, (t - word.at) / Math.max(0.035, word.end - word.at)),
      );
      el.classList.toggle("sung", word.at <= t);
      el.classList.toggle("vocal", progress > 0 && progress < 1);
      const fill = Math.round(progress * 100) + "%";
      if (el.style.getPropertyValue("--word") !== fill)
        el.style.setProperty("--word", fill);
    });
  }
  let matchIndex = 0;
  function find(query, next = false) {
    const needle = query.trim().toLowerCase();
    const matches = [...content.children].filter((el) => {
      const match = !!needle && el.textContent.toLowerCase().includes(needle);
      el.classList.toggle("matched", match);
      return match;
    });
    matchIndex = next ? (matchIndex + 1) % Math.max(1, matches.length) : 0;
    if (matches.length) {
      followUntil = Date.now() + 7000;
      matches[matchIndex].scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    } else followUntil = 0;
    lastScroll = -2;
  }
  return {
    find,
    load,
    tick,
    currentLine: (t) => lines.findLast((l) => l.at <= t + offset)?.text,
  };
}
