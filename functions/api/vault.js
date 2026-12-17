// Only opaque IDs, password verifiers and authenticated ciphertext reach D1.
const hex = /^[0-9a-f]{64}$/;
const itemId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validBlob = (v, size) =>
  typeof v === "string" &&
  v.length >= 40 &&
  v.length <= size &&
  /^[A-Za-z0-9+/]+={0,2}$/.test(v);
const reply = (status, data = {}) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
async function handle(request, db) {
  if (request.method !== "POST") return reply(405);
  const origin = request.headers.get("Origin");
  if (
    origin !== new URL(request.url).origin ||
    request.headers.get("Content-Type") !== "application/json"
  )
    return reply(403);
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 1500800) return reply(413);
  let data;
  try {
    data = await request.json();
  } catch {
    return reply(400);
  }
  if (!data || typeof data.id !== "string" || !hex.test(data.id))
    return reply(400);
  const { id, action, salt, blob, item, revision } = data;
  const query = (sql, ...args) => db.prepare(sql).bind(...args);
  const minute = Math.floor(Date.now() / 60000);
  async function limited() {
    const bucket = await digest(
      minute + "|" + (request.headers.get("CF-Connecting-IP") || "local"),
    );
    const hit = await query(
      "INSERT INTO limits_by_minute(bucket,minute,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits",
      bucket,
      minute,
    ).first();
    if (hit.hits === 1)
      await query(
        "DELETE FROM limits_by_minute WHERE minute<?",
        minute - 2,
      ).run();
    return hit.hits > 20;
  }
  // A second browser can locate the same encrypted account using the
  // password-derived lookup. This never grants access by itself.
  const lookup =
    typeof data.lookup === "string" && hex.test(data.lookup)
      ? await digest("pulse/lookup:" + data.lookup)
      : null;
  if (action === "salt") {
    if (await limited()) return reply(429);
    if (!lookup) return reply(400);
    const row =
      (await query("SELECT id,salt FROM accounts WHERE id=?", id).first()) ??
      (await query(
        "SELECT id,salt FROM accounts WHERE lookup=?",
        lookup,
      ).first());
    return row ? reply(200, row) : reply(401);
  }
  const proof = request.headers
    .get("Authorization")
    ?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!proof) return reply(401);
  const verifier = await digest(id + ":" + proof);
  if (action === "claim") {
    if (
      !lookup ||
      typeof salt !== "string" ||
      !hex.test(salt) ||
      !validBlob(blob, 24000)
    )
      return reply(400);
    if (await limited()) return reply(429);
    const result = await query(
      "INSERT INTO accounts(id,lookup,verifier,salt,profiles) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
      id,
      lookup,
      verifier,
      salt,
      blob,
    ).run();
    return reply(result.meta.changes === 1 ? 201 : 409);
  }
  const account = await query(
    "SELECT revision FROM accounts WHERE id=? AND verifier=?",
    id,
    verifier,
  ).first();
  if (!account) return reply((await limited()) ? 429 : 401);
  if (action === "open") {
    const [profile, items] = await db.batch([
      query("SELECT profiles,revision FROM accounts WHERE id=?", id),
      query("SELECT id,revision FROM recordings WHERE account=?", id),
    ]);
    return reply(200, { ...profile.results[0], items: items.results });
  }
  if (!Number.isSafeInteger(revision) || revision < 0) return reply(400);
  const updated = async (stmt) => {
    const result = await stmt.run();
    return reply(result.meta.changes === 1 ? 200 : 409);
  };
  if (action === "profiles" && validBlob(blob, 24000)) {
    return updated(
      query(
        "UPDATE accounts SET profiles=?, revision=revision+1 WHERE id=? AND revision=?",
        blob,
        id,
        revision,
      ),
    );
  }
  if (typeof item !== "string" || !itemId.test(item)) return reply(400);
  if (action === "get") {
    const row = await query(
      "SELECT ciphertext FROM recordings WHERE account=? AND id=? AND revision=?",
      id,
      item,
      revision,
    ).first();
    return row ? reply(200, row) : reply(409);
  }
  if (action === "drop")
    return updated(
      query(
        "DELETE FROM recordings WHERE account=? AND id=? AND revision=?",
        id,
        item,
        revision,
      ),
    );
  if (action === "put" && validBlob(blob, 1500000)) {
    if (revision === 0) {
      const result = await query(
        "INSERT INTO recordings(account,id,ciphertext) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM recordings WHERE account=?) < 500 ON CONFLICT(account,id) DO NOTHING",
        id,
        item,
        blob,
        id,
      ).run();
      return reply(result.meta.changes === 1 ? 201 : 409);
    }
    return updated(
      query(
        "UPDATE recordings SET ciphertext=?,revision=revision+1 WHERE account=? AND id=? AND revision=?",
        blob,
        id,
        item,
        revision,
      ),
    );
  }
  return reply(400);
}
export async function onRequest({ request, env }) {
  try {
    return await handle(request, env.DB);
  } catch {
    return reply(503);
  }
}
