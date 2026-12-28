const applicationID = "1587048136730218518";
export function presence({ desktop, offlineMode, modal, now, invitation, onJoin, clearInvite }) {
  const bridge = desktop && window.pulseBridge;
  const labels = {
    off: "Sharing is off",
    connecting: "Connecting to Discord…",
    disconnected: "Discord unavailable. Open the desktop app and retry.",
    rejected: "Discord rejected the activity. Try turning off room invites.",
    nojoin: "Discord invites unavailable. Use a private room code.",
    ready: "Connected · waiting for YouTube playback",
    sharing: "Discord accepted this track. Profile visibility depends on Discord.",
  };
  let status = "off",
    previous = "",
    lastSent = 0;
  function display(value) {
    status = value;
    const node = document.querySelector("#rpcStatus");
    if (node)
      node.textContent = offlineMode
        ? "Disabled in offline mode"
        : labels[value];
    document.body.classList.toggle("discordLive", value === "sharing");
  }
  function update(force = false) {
    if (!bridge || offlineMode || localStorage.sharePresence !== "yes") return;
    const { song, playing, at } = now();
    const show = playing && song.id && !song.imported && !song.url;
    const invite = show && invitation();
    const key = show ? JSON.stringify(invite) + song.id + song.title + song.artist : "idle";
    if (!force && key === previous) return;
    previous = key;
    lastSent = Date.now();
    const trim = (t) =>
      String(t || "")
        .slice(0, 125)
        .replace(/[\uD800-\uDBFF]$/, "")
        .trim();
    const data = { app: applicationID };
    if (show && localStorage.rpcCompat === "yes") data.compat = true;
    if (show) {
      if (invite) Object.assign(data, invite);
      if (localStorage.discordArt === "yes") data.video = song.id;
      data.title = trim(song.title) || "YouTube Music";
      data.artist = trim(song.artist) || "YouTube";
      data.start = Math.floor(
        Date.now() / 1000 - (Number.isFinite(at) ? at : 0),
      );
    }
    display("connecting");
    bridge.postMessage("discord:" + JSON.stringify(data));
  }
  if (bridge) {
    bridge.addEventListener("message", ({ data }) => {
      if (typeof data === "string" && /^join:[A-Za-z0-9_-]{43}$/.test(data) &&
          !offlineMode && localStorage.sharePresence === "yes") onJoin(data.slice(5));
      if (typeof data === "string" && data.startsWith("discord:"))
        display(data.slice(8));
    });
    setInterval(() => {
      if ((status === "disconnected" && Date.now() - lastSent > 30000) ||
          (status === "sharing" && Date.now() - lastSent > 120000))
        update(true);
    }, 10000);
    window.addEventListener("pagehide", () =>
      bridge.postMessage("discord:off"),
    );
  }
  function setup() {
    modal(
      '<h2>Discord activity</h2><p>Show the YouTube title, artist and elapsed time while listening. Pausing clears the activity. Local files and direct URLs stay private. Enable sharing to receive Discord join requests. To invite others, start a Listen Along room and turn on Discord invites for that room.</p><p id="rpcStatus" role="status"></p><p>Keep Discord desktop open and allow activity sharing in Discord settings.</p><form id="rpcForm"><label class="pref"><input id="discordArt" type="checkbox">Show YouTube artwork on Discord</label><label class="pref"><input id="rpcCompat" type="checkbox">Show as Playing Pulse instead of Listening</label><p>Try this if friends cannot see your song. Check Activity Privacy and Registered Games in Discord. Offline mode and local files stay private.</p><div class="actions"><button class="green">Enable</button><button type="button" class="outline" id="disableRpc">Turn off</button></div></form><p>Pulse uses a shared application ID. You control sharing on this device.</p>',
    );
    const form = document.querySelector("#rpcForm");
    const art = document.querySelector("#discordArt");
    const compat = document.querySelector("#rpcCompat");
    compat.checked = localStorage.rpcCompat === "yes";
    compat.onchange = () => {
      localStorage.rpcCompat = compat.checked ? "yes" : "no";
      update(true);
    };
    form.querySelector(".green").textContent = localStorage.sharePresence === "yes" ? "Refresh activity" : "Enable";
    art.checked = localStorage.discordArt === "yes";
    art.onchange = () => {
      localStorage.discordArt = art.checked ? "yes" : "no";
      update(true);
    };
    form.querySelector(".green").disabled = offlineMode || !bridge;
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!bridge || offlineMode) return;

      localStorage.sharePresence = "yes";
      form.querySelector(".green").textContent = "Refresh activity";
      update(true);
    };
    document.querySelector("#disableRpc").onclick = () => {
      localStorage.sharePresence = "no";
      form.querySelector(".green").textContent = "Enable";
      clearInvite();
      previous = "";
      if (bridge) bridge.postMessage("discord:off");
      display("off");
    };
    display(status);
    if (!bridge)
      document.querySelector("#rpcStatus").textContent =
        "Available in Pulse for Windows.";
  }
  return { setup, update };
}
