// Kept separate from recordings, exports and cloud sync. The wrapping key
// stays in this browser. Same-origin code can still use it to decrypt.
const encoder = new TextEncoder();
async function access(mode, action) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("pulse-provider-keys", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("keys", { keyPath: "provider" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () =>
      reject(new Error("Storage unavailable"));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("keys", mode);
      tx.onabort = () => reject(tx.error);
      try {
        const request = action(tx.objectStore("keys"));
        tx.oncomplete = () => resolve(request?.result);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

function params(provider, iv) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode(provider) };
}
async function wrapKey(provider, value) {
  if (!value) return { provider };
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    params(provider, iv),
    key,
    encoder.encode(value),
  );
  return { provider, key, iv, data };
}

// Prepare the encrypted rows first so all edits commit in one transaction.
export async function saveKeyChanges(changes) {
  const rows = await Promise.all(
    changes.map(([provider, value]) => wrapKey(provider, value)),
  );
  await access("readwrite", (store) => {
    for (const row of rows) {
      if (row.key) store.put(row);
      else store.delete(row.provider);
    }
  });
}

export async function loadKeys(providers) {
  const keys = {};
  const rows = await access("readonly", (store) => store.getAll());
  for (const { provider, key, iv, data } of rows) {
    if (!Object.hasOwn(providers, provider)) continue;
    try {
      const result = await crypto.subtle.decrypt(
        params(provider, iv),
        key,
        data,
      );
      keys[provider] = new TextDecoder().decode(result);
    } catch {
      // One unreadable entry should not prevent other providers loading.
      keys[provider] = "";
    }
  }
  return keys;
}
