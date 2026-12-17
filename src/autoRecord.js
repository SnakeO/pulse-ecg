// A wake-up is a proxy for contact. No finger sensor is exposed to the page.
// Never scan for other peripherals or open a picker from this listener.
const quietMs = 8000;
export function listenForWake(device, gate, { onReady, onStatus, onError }) {
  let closed = false,
    pending = false;
  let retry, quiet, watcher;
  const gatt = device.gatt;

  function cleanup() {
    if (closed) return;
    closed = true;
    clearTimeout(retry);
    clearTimeout(quiet);
    device.removeEventListener("advertisementreceived", advertised);
    watcher?.abort();
    if (pending) gatt.disconnect();
  }
  function ready(server) {
    if (closed) return;
    cleanup();
    onReady(server);
  }
  function resetQuietPeriod() {
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      if (closed) return;
      gate.release = false;
      onStatus("listening");
    }, quietMs);
  }
  function advertised(event) {
    if (closed || (event.device && event.device.id !== device.id)) return;
    if (gate.release) {
      resetQuietPeriod();
      return;
    }
    ready(null);
  }

  // Stable Chrome often exposes GATT but not watchAdvertisements. Let the
  // platform wait for this device, and reuse the connection when it wakes.
  async function connect() {
    if (closed) return;
    if (gate.release && !quiet) resetQuietPeriod();
    pending = true;
    let server;
    try {
      server = await gatt.connect();
    } catch (error) {
      pending = false;
      if (closed) return;
      if (
        [
          "SecurityError",
          "NotAllowedError",
          "NotFoundError",
          "NotSupportedError",
        ].includes(error.name)
      ) {
        cleanup();
        onError(
          "Auto-record couldn’t access the recorder. Check Bluetooth and pair again.",
        );
        return;
      }
      // A sleeping device can time out while the browser is connecting.
      retry = setTimeout(connect, 2000);
      return;
    }
    pending = false;
    if (closed) return;
    if (gate.release) {
      // Still awake after a capture. Do not issue another start command.
      clearTimeout(quiet);
      quiet = null;
      gatt.disconnect();
      retry = setTimeout(connect, 2500);
      return;
    }
    ready(server);
  }
  onStatus(gate.release ? "release" : "listening");
  if (typeof device.watchAdvertisements === "function") {
    watcher = new AbortController();
    device.addEventListener("advertisementreceived", advertised);
    Promise.resolve()
      .then(async () => {
        if (closed) return;
        await device.watchAdvertisements({ signal: watcher.signal });
        if (!closed && gate.release) resetQuietPeriod();
      })
      .catch(() => {
        if (closed) return;
        device.removeEventListener("advertisementreceived", advertised);
        watcher.abort();
        connect();
      });
  } else {
    connect();
  }
  return cleanup;
}
