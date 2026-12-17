let db;
export async function store(method, record) {
  if (!db)
    db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("pulse-recordings", 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore("ecg", { keyPath: "id" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "ecg",
      method === "getAll" ? "readonly" : "readwrite",
    );
    const table = tx.objectStore("ecg");
    const request =
      method === "getAll" ? table.getAll() : table[method](record);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
