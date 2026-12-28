let connection;
async function files(mode, operation) {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("pulse-audio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("tracks");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await connection;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tracks", mode);
    const request = operation(tx.objectStore("tracks"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const readAudio = (key) => files("readonly", (store) => store.get(key));
export const saveAudio = (key, blob) =>
  files("readwrite", (store) => store.put(blob, key));
export const deleteAudio = (key) =>
  files("readwrite", (store) => store.delete(key));
export async function downloadAudio(url) {
  const control = new AbortController();
  const timeout = setTimeout(() => control.abort(), 120000);
  try {
    const response = await fetch(url, {
      signal: control.signal,
      credentials: "omit",
    });
    const limit = 250 * 1024 * 1024;
    if (!response.ok || !response.body)
      throw Error("This server does not allow downloads.");
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        control.abort();
        throw Error("Choose an audio file under 250 MB.");
      }
      chunks.push(value);
    }
    const blob = new Blob(chunks, {
      type: response.headers.get("content-type") || "audio/mpeg",
    });
    return validateAudio(blob);
  } finally {
    clearTimeout(timeout);
  }
}

export async function validateAudio(blob) {
  const preview = new Audio();
  const src = URL.createObjectURL(blob);
  try {
    await new Promise((resolve, reject) => {
      preview.onloadedmetadata = () =>
        Number.isFinite(preview.duration)
          ? resolve()
          : reject(Error("Live streams cannot be saved."));
      preview.onerror = () =>
        reject(Error("This link does not contain playable audio."));
      preview.src = src;
    });
  } finally {
    URL.revokeObjectURL(src);
  }
  return blob;
}
