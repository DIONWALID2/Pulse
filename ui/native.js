const bridge =
  location.origin === "https://pulse.localhost" && window.pulseBridge;
export const desktop = !!bridge;
let pending = Promise.resolve();
export function getAudio(id, signal) {
  const run = () =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new DOMException("Paused", "AbortError"));
      const pause = () => bridge.postMessage("pauseDownload");
      signal?.addEventListener("abort", pause, { once: true });
      const parts = [];
      function finish(error, type) {
        signal?.removeEventListener("abort", pause);
        clearTimeout(timeout);
        bridge.removeEventListener("message", receive);
        if (error)
          reject(
            new Error(
              "YouTube audio unavailable. Check the connection or retry later.",
            ),
          );
        else
          resolve(
            new Blob(parts, {
              type: type === "m4a" ? "audio/mp4" : "audio/webm",
            }),
          );
      }
      function receive({ data }) {
        if (typeof data !== "string" || !data.startsWith(id + ":")) return;
        const payload = data.slice(id.length + 1);
        if (payload.startsWith("data:")) {
          const bytes = atob(payload.slice(5));
          const block = new Uint8Array(bytes.length);
          for (let i = 0; i < bytes.length; i++) block[i] = bytes.charCodeAt(i);
          parts.push(block);
        } else finish(payload === "error", payload);
      }
      const timeout = setTimeout(() => finish(true), 200000);
      bridge.addEventListener("message", receive);
      bridge.postMessage(id);
    });
  const task = pending.then(run, run);
  pending = task.then(
    () => {},
    () => {},
  );
  return task;
}

let streamSerial = 0;
export function streamAudio(id, signal) {
  return new Promise((resolve, reject) => {
    const serial = ++streamSerial;
    const prefix = "stream:" + serial + ":";
    function cleanup() {
      clearTimeout(timeout);
      bridge.removeEventListener("message", receive);
      signal.removeEventListener("abort", abort);
    }
    function abort() {
      cleanup();
      reject(new DOMException("Cancelled", "AbortError"));
    }
    function fail() {
      cleanup();
      reject(
        new Error("Audio-only playback unavailable. Press Play to retry."),
      );
    }
    function receive({ data }) {
      if (typeof data !== "string" || !data.startsWith(prefix)) return;
      try {
        const record = JSON.parse(data.slice(prefix.length));
        const url = new URL(record.url);
        if (
          url.protocol !== "https:" ||
          !url.hostname.endsWith(".googlevideo.com")
        )
          return fail();
        cleanup();
        resolve(record);
      } catch {
        fail();
      }
    }
    const timeout = setTimeout(fail, 30000);
    signal.addEventListener("abort", abort, { once: true });
    bridge.addEventListener("message", receive);
    bridge.postMessage("stream:" + serial + ":" + id);
  });
}
