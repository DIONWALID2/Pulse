import Papa from "papaparse";
export const playlistCode = (value) =>
  value
    .trim()
    .match(
      /^(?:https:\/\/open\.spotify\.com\/(?:intl-[^/]+\/)?(?:embed\/)?playlist\/|spotify:playlist:)([a-zA-Z0-9]{22})(?:[?#].*)?$/,
    )?.[1];
let counter = 500000000;
function request(command, prefix) {
  const bridge = window.pulseBridge;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish("error"), 32000);
    function finish(value) {
      clearTimeout(timer);
      bridge.removeEventListener("message", receive);
      if (value === "error") reject(Error("Request failed"));
      else resolve(value);
    }
    function receive({ data }) {
      if (typeof data === "string" && data.startsWith(prefix))
        finish(data.slice(prefix.length));
    }
    bridge.addEventListener("message", receive);
    bridge.postMessage(command);
  });
}
const norm = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function score(track, v) {
  const full = norm(v.title + " " + v.channel),
    title = norm(track.title.split(/\s+[(\[]/)[0]),
    artist = norm(track.artist.split(/[,;]/)[0]);
  const delta = Math.abs(v.duration - track.duration);
  const alt = [
    "live",
    "cover",
    "remix",
    "slowed",
    "instrumental",
    "karaoke",
    "sped up",
  ].some(
    (k) =>
      (" " + full + " ").includes(" " + k + " ") &&
      !norm(track.title).includes(k),
  );
  return (
    (title && full.includes(title) ? 5 : 0) +
    (artist && full.includes(artist) ? 4 : 0) +
    (track.duration && v.duration
      ? delta <= 6
        ? 2
        : delta > 25
          ? -3
          : 0
      : 0) +
    (full.includes("official audio") || norm(v.channel).endsWith("topic")
      ? 1
      : 0) -
    (alt ? 6 : 0)
  );
}
export function transfer({ modal, initial, save, searchText, retain }) {
  modal(
    '<div id="transfer"><h2>Import Spotify playlist</h2><p>Paste a public playlist link. For private playlists or missing tracks, use a CSV export with track and artist columns.</p><label class="pref"><input id="autoConvert" type="checkbox" checked>Automatically match and save YouTube tracks</label><input id="playlistURL" placeholder="https://open.spotify.com/playlist/…" aria-label="Playlist URL"><div class="actions"><button class="outline" id="readList">Load playlist</button><label class="outline">Open CSV<input type="file" hidden accept=".csv"></label></div><p id="resultNote" role="status"></p><section hidden><input maxlength="100" aria-label="Playlist name" id="transferName"><div class="actions"><button class="green" id="matchList">Match on YouTube</button><button class="outline" id="keepList" disabled>Save selected</button></div><div id="matches"></div></section></div>',
  );
  const root = document.querySelector("#transfer"),
    $ = (s) => root.querySelector(s),
    note = $("#resultNote"),
    name = $("#transferName"),
    box = $("#matches"),
    match = $("#matchList"),
    keep = $("#keepList");
  let tracks = [],
    running = false,
    version = 0;
  const valid = (v) =>
    v === version;
  const count = () => {
    const n = tracks.filter((t) => t.choice).length;
    keep.disabled = !n;
    keep.textContent = "Save selected (" + n + ")";
  };
  function reset() {
    retain(root,"Playlist import");
    version++;
    running = false;
    tracks = [];
    box.replaceChildren();
    $("section").hidden = true;
    note.textContent = "Loading…";
    match.textContent = "Match on YouTube";
    count();
    return version;
  }
  function show(list, title, fromLink) {
    tracks = list.filter((t) => t.title && t.artist);
    if (!tracks.length) throw Error();
    name.value = title;
    $("section").hidden = false;
    note.textContent =
      tracks.length +
      " tracks loaded. " +
      (fromLink ? "Spotify may show only part of the playlist. " : "") +
      "Matching sends song names and artists to YouTube.";
    for (const t of tracks) {
      const row = document.createElement("div");
      row.innerHTML =
        '<b></b><select aria-label="YouTube match"><option>Waiting</option></select>';
      row.firstChild.textContent = t.title + " · " + t.artist;
      const el = (t.select = row.lastChild);
      el.disabled = true;
      el.onchange = () => {
        t.choice = t.optionsList[el.value];
        count();
      };
      box.append(row);
    }
    if ($("#autoConvert").checked) match.click();
  }
  $("#readList").onclick = async () => {
    const id = playlistCode($("#playlistURL").value);
    if (!id) {
      note.textContent = "Paste a full Spotify playlist link.";
      return;
    }
    const v = reset();
    try {
      const raw = await request("playlist:" + id, "playlist:" + id + ":");
      if (!valid(v)) return;
      const entity = JSON.parse(raw).props.pageProps.state.data.entity;
      show(
        entity.trackList.map((t) => ({
          title: t.title,
          artist: t.subtitle,
          duration: t.duration / 1000,
        })),
        entity.title,
        true,
      );
    } catch {
      if (valid(v))
        note.textContent =
          "Could not load this public playlist. Try a CSV export.";
    }
  };
  $("input[type=file]").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const v = reset();
    try {
      const parsed = Papa.parse(await file.text(), {
        header: true,
        skipEmptyLines: true,
        transformHeader: (n) => norm(n),
      });
      if (valid(v))
        show(
          parsed.data.map((t) => ({
            title: t["track name"] || t.title || t.track || t.name,
            artist:
              t["artist name s"] ||
              t["artist name"] ||
              t.artist ||
              t.artists ||
              t["artist names"],
            duration: Number(t["duration ms"]) / 1000,
          })),
          file.name.replace(/\.csv$/i, ""),
          false,
        );
    } catch {
      note.textContent = "Check the CSV for Track Name and Artist columns.";
    }
  };
  match.onclick = async () => {
    if (running) {
      version++;
      running = false;
      match.textContent = "Resume";
      retain(root,"Conversion · Paused");
      note.textContent = "Matching paused.";
      return;
    }
    const v = ++version;
    running = true;
    retain(root,"Converting playlist");
    match.textContent = "Pause conversion";
    const auto = $("#autoConvert").checked;
    for (const [j, t] of tracks.entries()) {
      if (t.optionsList?.length) continue;
      note.textContent =
        "Matching " +
        (j + 1) +
        " of " +
        tracks.length +
        " · Finding the best YouTube matches…";
      const n = ++counter;
      try {
        const raw = await request(
          "search:" +
            n +
            ":" +
            (t.title + " " + t.artist)
              .replace(/[\x00-\x1f]/g, " ")
              .slice(0, 190),
          "results:" + n + ":",
        );
        if (!valid(v)) return;
        const found = [];
        for (const line of raw.split(/\r?\n/)) {
          if (!line.startsWith("{")) continue;
          const item = JSON.parse(line);
          if (!/^[\w-]{11}$/.test(item.id) || !item.title) continue;
          item.title = searchText(item.title);
          item.channel = searchText(item.channel || "YouTube");
          item.score = score(t, item);
          found.push(item);
        }
        const options = (t.optionsList = found
          .sort((a, b) => b.score - a.score)
          .slice(0, 5));
        const el = t.select;
        el.replaceChildren(
          new Option(
            options.length ? "Skip · review alternatives" : "No result",
            "",
          ),
        );
        options.forEach((o, k) =>
          el.add(new Option(o.title + " · " + o.channel, String(k))),
        );
        el.disabled = !options.length;
        if (options[0]?.score >= (auto ? 6 : 9)) {
          el.value = "0";
          t.choice = options[0];
        }
        count();
      } catch {
        if (!valid(v)) return;
        t.select.replaceChildren(new Option("Search failed"));
      }
    }
    running = false;
    retain(root,"Review playlist");
    match.textContent = "Retry missing";
    if (auto && $("#autoConvert").checked && tracks.some((t) => t.choice)) {
      keep.click();
      return;
    }
    note.textContent =
      "Review the matches. Uncertain results are skipped unless you select one.";
  };
  keep.onclick = () => {
    if (!name.value.trim()) {
      name.focus();
      return;
    }
    version++;
    save(
      name.value.trim(),
      tracks
        .filter((t) => t.choice)
        .map(({ choice: v }) => ({
          id: v.id,
          title: v.title,
          artist: v.channel,
          album: "YouTube",
          duration: Number(v.duration) || 0,
          cover: "https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg",
        })),
      tracks.length,
    );
  };
  if (initial) {
    $("#playlistURL").value = initial;
    $("#readList").click();
  }
}
