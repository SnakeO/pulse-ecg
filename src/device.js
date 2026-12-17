// Same M2 mode and little-endian samples as the workspace Swift recorder.
import { hz } from "./signal.js";
const uuid = (n) => "ac06000" + n + "-328c-a28f-9846-5a8aa212661b";
export async function startMessage(name) {
  const enc = new TextEncoder();
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode("Triangle" + name)),
  );
  return enc.encode(
    "M2 K" +
      Array.from(hash.slice(0, 8), (v) => v.toString(16).padStart(2, "0")).join(
        "",
      ),
  );
}
export function decode(view, raw, offset, skip = 0) {
  if (!view.byteLength || view.byteLength % 4)
    throw Error("Unexpected packet size. Recording stopped.");
  for (
    let i = skip * 4;
    i < view.byteLength && offset < raw[0].length;
    i += 4, offset++
  ) {
    raw[0][offset] = view.getInt16(i, true);
    raw[1][offset] = view.getInt16(i + 2, true);
  }
  return offset;
}
const infoService = 0x180a,
  batteryService = 0x180f;
function chooseDevice() {
  if (!navigator.bluetooth || !isSecureContext)
    throw Error(
      "Pairing needs Web Bluetooth. Open Pulse in Chrome on a Mac or Android device.",
    );
  return navigator.bluetooth.requestDevice({
    filters: [
      { namePrefix: "K6LMax" },
      { namePrefix: "Kardia6L" },
      { services: [uuid(1)] },
    ],
    optionalServices: [uuid(1), infoService, batteryService],
  });
}
// These fields are optional. Web Bluetooth blocks the hardware serial (2A25).
async function readInfo(server) {
  const info = {};
  async function read(service, id, key) {
    try {
      const primary = await server.getPrimaryService(service);
      const ch = await primary.getCharacteristic(id);
      const value = await ch.readValue();
      if (key === "battery") {
        const level = value.getUint8(0);
        if (level <= 100) info.battery = level;
      } else
        info[key] = new TextDecoder()
          .decode(value)
          .replace(/\0/g, "")
          .trim()
          .slice(0, 48);
    } catch {
      /* Older units may omit optional metadata. */
    }
  }
  await read(infoService, 0x2a29, "manufacturer");
  await read(infoService, 0x2a24, "model");
  await read(infoService, 0x2a26, "firmware");
  await read(infoService, 0x2a27, "hardware");
  await read(batteryService, 0x2a19, "battery");
  return info;
}
async function getChannels(server) {
  const service = await server.getPrimaryService(uuid(1));
  const cmd = await service.getCharacteristic(uuid(2));
  const ecg = await service.getCharacteristic(uuid(3));
  if (
    !cmd.properties.indicate ||
    !cmd.properties.write ||
    !ecg.properties.notify
  )
    throw Error(
      "This recorder does not support the Kardia 6L recording protocol.",
    );
  return { cmd, ecg };
}
function validate(device, info) {
  if (
    !device.id ||
    !device.name ||
    !/^(K6LMax|Kardia6L)\s+\S+/i.test(device.name)
  )
    throw Error("Choose a named Kardia 6L or 6L Max in the Bluetooth picker.");
  if (info.manufacturer && !/alivecor/i.test(info.manufacturer))
    throw Error("The selected device did not identify as AliveCor.");
}
export async function pairDevice(onStage) {
  const device = await chooseDevice();
  validate(device, {});
  onStage("Checking recorder…");
  let expired = false,
    timer;
  async function verify() {
    const server = await device.gatt.connect();
    if (expired) {
      server.disconnect();
      throw Error("Connection timed out.");
    }
    const { cmd } = await getChannels(server);
    // Normal protected indication subscription, without a start command.
    await cmd.startNotifications();
    const info = await readInfo(server);
    if (!server.connected || expired)
      throw Error("Connection dropped. Hold the electrodes and try again.");
    validate(device, info);
    return { device, ...info };
  }
  try {
    return await Promise.race([
      verify(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(
            Error(
              "Connection timed out. Close other Kardia apps and try again.",
            ),
          );
        }, 22000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    device.gatt.disconnect();
  }
}
export function capture(
  seconds,
  { onStage, onData, onDone, paired, onPaired, onCountIn, connectedServer },
) {
  let device,
    cmd,
    ecg,
    timer,
    closed = false,
    started = false,
    offset = 0,
    remaining = 3 * hz,
    lastDigit,
    firstTime;
  const raw = [new Int16Array(hz * seconds), new Int16Array(hz * seconds)];
  const expire = (ms, msg) => {
    clearTimeout(timer);
    timer = setTimeout(() => finish(msg), ms);
  };
  function finish(message = "") {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    device?.removeEventListener("gattserverdisconnected", lost);
    cmd?.removeEventListener("characteristicvaluechanged", reply);
    ecg?.removeEventListener("characteristicvaluechanged", incoming);
    device?.gatt?.disconnect();
    onDone(
      offset
        ? {
            raw: raw.map((a) => a.slice(0, offset)),
            date: firstTime,
            source: "Kardia",
            partial: offset < hz * seconds,
          }
        : null,
      message,
    );
  }
  const lost = () => finish("Bluetooth disconnected.");
  const fail = (e) =>
    finish(
      e.name === "NotFoundError" && !device
        ? ""
        : e.message || "Bluetooth connection failed.",
    );
  function incoming(e) {
    if (closed) return;
    try {
      // Count the signal samples, independent of notification jitter and packet size.
      const view = e.target.value;
      const digit = Math.ceil(remaining / hz);
      if (digit && digit !== lastDigit) {
        lastDigit = digit;
        onCountIn?.(digit);
      }
      const skip = Math.min(remaining, view.byteLength / 4);
      const next = decode(view, raw, offset, skip);
      remaining -= skip;
      expire(4500, "The device stopped sending samples.");
      if (!next) return;
      if (!offset) firstTime = Date.now();
      offset = next;
      onData(raw, offset);
      if (offset === hz * seconds) finish();
    } catch (err) {
      fail(err);
    }
  }
  async function reply(e) {
    if (closed || started) return;
    if (!e.target.value?.byteLength || e.target.value.getUint8(0) !== 1)
      return finish("The device declined the recording request.");
    started = true;
    try {
      onStage("Waiting for samples…");
      ecg.addEventListener("characteristicvaluechanged", incoming);
      await ecg.startNotifications();
    } catch (err) {
      fail(err);
    }
  }
  async function begin() {
    onStage(paired ? "Reconnecting…" : "Select your Kardia…");
    device = paired?.device || (await chooseDevice());
    if (closed) return;
    validate(device, {});
    onStage("Connecting…");
    expire(
      20000,
      "Connection timed out. Close other Kardia apps and try again.",
    );
    device.addEventListener("gattserverdisconnected", lost);
    const server = connectedServer ?? (await device.gatt.connect());
    if (closed) {
      server.disconnect();
      return;
    }
    ({ cmd, ecg } = await getChannels(server));
    if (closed) return;
    cmd.addEventListener("characteristicvaluechanged", reply);
    await cmd.startNotifications();
    if (closed) return;
    const info = await readInfo(server);
    if (closed) return;
    validate(device, info);
    onPaired?.({ ...paired, device, ...info });
    const message = await startMessage(device.name);
    if (closed) return;
    onStage("Starting recording…");
    await cmd.writeValueWithResponse(message);
  }
  begin().catch(fail);
  return () => finish();
}
