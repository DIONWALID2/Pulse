// Invitations contain a private AES key and the host's public-key fingerprint.
// The public MQTT broker sees only an opaque topic and encrypted envelopes.
const relay = "wss://broker.emqx.io:8084/mqtt";
const { subtle } = crypto;
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const encode = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (text) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
const fingerprint = async (bytes) =>
  new Uint8Array(await subtle.digest("SHA-256", bytes)).slice(0, 16);
const signing = { name: "ECDSA", namedCurve: "P-256" };
const algorithm = { name: "ECDSA", hash: "SHA-256" };
const bytes = new TextEncoder(),
  text = new TextDecoder();
async function prepare(code) {
  const pair = code
    ? null
    : await subtle.generateKey(signing, true, ["sign", "verify"]);
  const pub = pair
    ? new Uint8Array(await subtle.exportKey("raw", pair.publicKey))
    : null;
  const raw = code
    ? decode(code)
    : new Uint8Array([...random(16), ...(await fingerprint(pub))]);
  if (raw.length !== 32 || (code && encode(raw) !== code))
    throw Error("Invalid code");
  const topic = "pulse/v2/" + encode(await fingerprint(raw));
  const key = await subtle.importKey(
    "raw",
    raw.slice(0, 16),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  let verifier;
  return {
    topic,
    code: encode(raw),
    async seal(data) {
      const iv = random(12);
      const body = bytes.encode(JSON.stringify(data));
      const buffer = pair
        ? new Uint8Array([
            ...pub,
            ...new Uint8Array(
              await subtle.sign(algorithm, pair.privateKey, body),
            ),
            ...body,
          ])
        : body;
      return new Uint8Array([
        ...iv,
        ...new Uint8Array(
          await subtle.encrypt({ name: "AES-GCM", iv }, key, buffer),
        ),
      ]);
    },
    async open(packet) {
      if (packet.length < 29 || packet.length > 1024) return;
      const data = new Uint8Array(
        await subtle.decrypt(
          { name: "AES-GCM", iv: packet.slice(0, 12) },
          key,
          packet.slice(12),
        ),
      );
      if (pair) return JSON.parse(text.decode(data));
      const pk = data.slice(0, 65);
      if (!verifier) {
        if (encode(await fingerprint(pk)) !== encode(raw.slice(16))) return;
        verifier = await subtle.importKey("raw", pk, signing, false, [
          "verify",
        ]);
      }
      const body = data.slice(129);
      if (await subtle.verify(algorithm, verifier, data.slice(65, 129), body))
        return JSON.parse(text.decode(body));
    },
  };
}
export function rooms({ snapshot, follow, changed, now = Date.now }) {
  let current = null,
    status = "";
  function update(note) {
    status = note;
    changed();
  }
  async function send(session, extra = {}) {
    if (!session?.client?.connected || !session.channel) return;
    const payload = session.host ? snapshot() : { guest: session.guest };
    const data = await session.channel.seal({
      ...payload,
      ...extra,
      sent: session.now(),
      seq: ++session.seq,
    });
    if (session.client.connected)
      session.client.publish(
        session.channel.topic + (session.host ? "/play" : "/join"),
        data,
        { qos: 0, retain: false },
      );
  }
  function stop(note = "") {
    const s = current;
    current = null;
    if (s) {
      clearInterval(s.timer);
      clearTimeout(s.wait);
      if (!s.host && s.id) follow(null);
      if (s.client?.connected && s.id)
        send(s, { bye: true })
          .catch(() => {})
          .finally(() => s.client.end());
      else s.client?.end(true);
    }
    update(note);
  }
  function publish() {
    if (current?.host && current.id)
      send(current).catch(() => stop("Could not send the playback update."));
  }
  async function connect(code = "") {
    stop();
    const s = (current = {
      host: !code,
      guest: encode(random(12)),
      seq: 0,
      lastSeq: 0,
      guests: new Map(),
      id: "",
      lastSeen: performance.now(), now, offset: 0,
    });
    update("Connecting to the relay…");
    const fail = () => {
      if (s === current)
        stop("Relay unavailable or room closed. Check the code and try again.");
    };
    const retry = () => {
      if (s !== current) return;
      clearInterval(s.timer);
      if (!s.wait) s.wait = setTimeout(fail, 45000);
      update("Reconnecting to the relay?");
    };
    s.wait = setTimeout(fail, 45000);
    try {
      const [{ default: mqtt }, channel] = await Promise.all([
        import("mqtt"),
        prepare(code),
      ]);
      if (current !== s) return;
      s.channel = channel;
      const client = (s.client = mqtt.connect(relay, {
        clientId: "pulse" + encode(random(12)),
        clean: true,
        resubscribe: false, reconnectPeriod: 2500,
        connectTimeout: 10000,
        keepalive: 20,
        protocolVersion: 4,
      }));
      client.on("error", retry);
      client.on("close", retry);
      client.on("connect", () => {
        if (current !== s) return;
        client.subscribe(
          channel.topic + (s.host ? "/join" : "/play"),
          (err, grants) => {
            if (err || grants?.some((g) => g.qos === 128)) return fail();
            if (current !== s) return;
            if (s.host) {
              s.id = channel.code;
              clearTimeout(s.wait);
              s.wait = null;
              update("Hosting");
            } else update("Waiting for the host…");
            send(s).catch(fail);
            s.timer = setInterval(
              () => {
                if (current !== s) return;
                if (!s.host && performance.now() - s.lastSeen > 15000 && !s.wait) {
                  update("Waiting for the host to reconnect?");
                  s.wait = setTimeout(fail, 30000);
                }
                for (const [guest, seen] of s.guests)
                  if (Date.now() - seen > 20000) {
                    s.guests.delete(guest);
                    changed();
                  }
                send(s).catch(fail);
              },
              s.host ? 1800 : 4000,
            );
          },
        );
      });
      client.on("message", async (topic, payload, packet) => {
        if (
          s !== current ||
          packet.retain ||
          topic !== channel.topic + (s.host ? "/join" : "/play")
        )
          return;
        try {
          const data = await channel.open(payload);
          if (
            !data ||
            s !== current ||
            !Number.isFinite(data.sent)
          )
            return;
          if (s.host) {
            if (
              typeof data.guest !== "string" ||
              !/^[-_a-zA-Z0-9]{16}$/.test(data.guest)
            )
              return;
            const count = s.guests.size;
            if (data.bye) s.guests.delete(data.guest);
            else if (count < 100 || s.guests.has(data.guest))
              s.guests.set(data.guest, Date.now());
            if (count !== s.guests.size) changed();
            // Sign a reply bound to the guest's fresh session and request time.
            if (!data.bye && s.guests.has(data.guest))
              send(s, { reply: data.guest, echo: data.sent }).catch(retry);
            return;
          }
          if (
            data.type !== "pulse" ||
            !Number.isSafeInteger(data.seq) ||
            data.seq <= s.lastSeq
          )
            return;
          const received = now();
          if (data.reply === s.guest && Number.isFinite(data.echo)) {
            const roundTrip = received - data.echo;
            if (roundTrip >= 0 && roundTrip < 10000)
              s.offset = received - roundTrip / 2 - data.sent;
          }
          if (Math.abs(received - data.sent - s.offset) > 30000) return;
          if (data.bye) return stop("The host ended the session.");
          if (
            data.id !== null &&
            (typeof data.id !== "string" ||
              !/^[-_a-zA-Z0-9]{11}$/.test(data.id))
          )
            return;
          if (
            !Number.isFinite(data.at) ||
            data.at < 0 ||
            data.at > 86400 ||
            typeof data.playing !== "boolean"
          )
            return;
          clearTimeout(s.wait);
          s.id = code;
          s.wait = null;
          s.lastSeen = performance.now();
          s.lastSeq = data.seq;
          const next = data.id
            ? "Listening along"
            : "Waiting for a YouTube track";
          if (status !== next) update(next);
          if (data.playing)
            data.at += Math.max(
              0,
              Math.min(1, (received - data.sent - s.offset) / 1000),
            );
          follow(data.id ? data : null);
        } catch {
          /* Ignore unrelated or unauthenticated broker messages. */
        }
      });
    } catch {
      fail();
    }
  }
  return {
    connect,
    stop,
    publish,
    get info() {
      return {
        host: !!current?.host,
        id: current?.id || "",
        count: current?.guests.size || 0,
        status,
        active: !!current,
      };
    },
  };
}
