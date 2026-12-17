const enc = new TextEncoder();
const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
function b64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out);
}
const bytes = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
export const firstProfile = () => ({ id: "main", name: "Me" });
export async function openAccount({ paired, password, claim, name }) {
  const device = paired?.device;
  if (!device?.id || !device.name) throw Error("Pair your Kardia first.");
  if (password.length < 12 || password.length > 256 || !password.trim())
    throw Error("Use a password of 12 to 256 characters.");
  let id = hex(
    await crypto.subtle.digest(
      "SHA-256",
      enc.encode("pulse/web-bluetooth/v1:" + device.id),
    ),
  );
  let token;
  async function api(action, fields = {}) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    let res;
    try {
      res = await fetch("/api/vault", {
        method: "POST",
        headers,
        body: JSON.stringify({ id, action, ...fields }),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw Error(
        "Unable to reach cloud storage. Check your connection and retry.",
      );
    }
    if (!res.ok)
      throw Error(
        {
          401: "Check the paired recorder and password. For a new account choose Claim device.",
          409:
            action === "claim"
              ? "This recorder has already been claimed. Use Unlock instead."
              : "This account changed elsewhere or reached the recording limit. Export unsaved data before reopening.",
          413: "Recording too large for cloud storage.",
          429: "Too many attempts. Wait a minute before trying again.",
        }[res.status] ||
          "Cloud storage unavailable. Use the hosted Pulse app and try again.",
      );
    return res.json();
  }

  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  // BluetoothDevice.id is scoped to the browser. The advertised name isn't
  // unique. Use a slow, password-bound lookup to find an existing account on
  // another browser. Always authenticate with the original random salt below.
  const lookup = hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: 600000,
        salt: enc.encode(
          "pulse/paired-name/v1:" + device.name.trim().toUpperCase(),
        ),
      },
      base,
      256,
    ),
  );
  let salt;
  if (claim) salt = hex(random(32));
  else ({ id, salt } = await api("salt", { lookup }));
  // The authentication token and encryption key use independent halves.
  const material = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: 600000,
        salt: enc.encode("pulse/v1:" + id + ":" + salt),
      },
      base,
      512,
    ),
  );
  token = hex(material.subarray(0, 32));
  const key = await crypto.subtle.importKey(
    "raw",
    material.subarray(32),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  material.fill(0);
  const params = (label, revision, iv) => ({
    name: "AES-GCM",
    iv,
    additionalData: enc.encode([id, label, revision].join(":")),
  });
  async function seal(label, version, data) {
    const iv = random(12);
    const encrypted = new Uint8Array(
      await crypto.subtle.encrypt(
        params(label, version, iv),
        key,
        enc.encode(JSON.stringify(data)),
      ),
    );
    const result = new Uint8Array(iv.length + encrypted.length);
    result.set(iv);
    result.set(encrypted, iv.length);
    return b64(result);
  }
  async function unseal(label, version, blob) {
    const data = bytes(blob);
    const plain = await crypto.subtle.decrypt(
      params(label, version, data.slice(0, 12)),
      key,
      data.slice(12),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  }
  if (claim) {
    const profile = firstProfile();
    profile.name = name.trim() || profile.name;
    await api("claim", {
      lookup,
      salt,
      blob: await seal("profiles", 1, [profile]),
    });
  }
  let revisions = new Map(),
    profileRev;
  async function load() {
    const { items, profiles, revision } = await api("open");
    const people = await unseal("profiles", revision, profiles);
    const records = [];
    const pending = [...items];
    async function worker() {
      while (pending.length) {
        const row = pending.pop();
        const { ciphertext } = await api("get", {
          item: row.id,
          revision: row.revision,
        });
        const rec = await unseal(row.id, row.revision, ciphertext);
        rec.raw = rec.raw.map((value) => new Int16Array(bytes(value).buffer));
        records.push({ ...rec, id: row.id });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(4, items.length) }, worker),
    );
    revisions = new Map(items.map((row) => [row.id, row.revision]));
    profileRev = revision;
    return { people, records: records.sort((a, b) => b.date - a.date) };
  }
  async function put(rec) {
    const item = rec.id,
      revision = revisions.get(item) || 0;
    const data = {
      ...rec,
      raw: rec.raw.map((a) =>
        b64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)),
      ),
    };
    const blob = await seal(item, revision + 1, data);
    await api("put", { item, revision, blob });
    revisions.set(item, revision + 1);
  }
  async function drop(item) {
    if (!revisions.has(item)) return;
    await api("drop", { item, revision: revisions.get(item) });
    revisions.delete(item);
  }
  async function profiles(people) {
    await api("profiles", {
      revision: profileRev,
      blob: await seal("profiles", profileRev + 1, people),
    });
    profileRev++;
  }
  return { load, put, drop, profiles, deviceName: device.name };
}
