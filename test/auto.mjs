import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
async function verify(mode, width) {
  const p = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 940 },
    serviceWorkers: "block",
  });
  try {
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript((mode) => {
      const device = new EventTarget(),
        cmd = new EventTarget(),
        ecg = new EventTarget();
      let pending;
      device.id = "paired-test-id";
      device.name = "K6LMax Example";
      window.attempts = window.starts = window.picks = 0;
      window.awake = true;
      window.send = (n) => {
        for (let i = 0; i < n; i++)
          ecg.dispatchEvent(new Event("characteristicvaluechanged"));
      };
      cmd.properties = { indicate: true, write: true };
      cmd.startNotifications = async () => {};
      cmd.writeValueWithResponse = async () => {
        window.starts++;
        cmd.value = new DataView(Uint8Array.of(1).buffer);
        cmd.dispatchEvent(new Event("characteristicvaluechanged"));
      };
      ecg.properties = { notify: true };
      ecg.startNotifications = async () => {
        ecg.value = new DataView(new ArrayBuffer(36));
        window.send(1);
      };
      const gatt = (device.gatt = {
        connected: false,
        async connect() {
          window.attempts++;
          if (!window.awake)
            await new Promise(
              (resolve, reject) => (pending = { resolve, reject }),
            );
          this.connected = true;
          return this;
        },
        disconnect() {
          if (pending)
            pending.reject(new DOMException("stopped", "AbortError"));
          pending = undefined;
          this.connected = false;
        },
        async getPrimaryService(id) {
          if (typeof id === "number") throw Error("optional");
          return {
            getCharacteristic: async (id) =>
              id.startsWith("ac060002") ? cmd : ecg,
          };
        },
      });
      if (mode !== "gatt")
        device.watchAdvertisements = async ({ signal }) => {
          if (mode === "reject") throw new Error("Unsupported");
          window.watching = true;
          signal.addEventListener("abort", () => (window.watching = false));
        };
      window.touch = () => {
        window.awake = true;
        pending?.resolve();
        pending = undefined;
        device.dispatchEvent(new Event("advertisementreceived"));
      };
      Object.defineProperty(navigator, "bluetooth", {
        value: {
          requestDevice: async () => {
            window.picks++;
            return device;
          },
        },
      });
      window.hide = (hidden) => {
        Object.defineProperty(document, "hidden", {
          value: hidden,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      };
    }, mode);
    await p.goto(process.env.PULSE_URL || "http://localhost:4317/");
    const hit = (name) => p.getByRole("button", { name, exact: true }).click();
    const toggle = p.getByRole("switch", { name: "Auto-record" });
    const see = (name) => p.getByText(name, { exact: true }).first().waitFor();
    const listen = () => p.getByText(/Listening · Hold/).waitFor();
    assert.equal(await toggle.isChecked(), false);
    await toggle.click();
    await see("Set up auto-record");
    await hit("Choose Kardia");
    if (mode === "ads")
      await p.evaluate(() => {
        window.touch();
        window.touch();
      });
    await see("Starting in 3…");
    assert.equal(await p.evaluate(() => window.starts), 1);
    assert.equal(await p.evaluate(() => window.attempts), 2);
    await toggle.click();
    await hit("History");
    await see("No saved recordings yet");
    await hit("Monitor");
    await p.evaluate(() => (window.awake = false));
    await toggle.click();
    await listen();
    await hit("Settings");
    await p.evaluate(() => window.touch());
    assert.equal(await p.evaluate(() => window.starts), 1);
    await p.evaluate(() => (window.awake = false));
    await hit("Close");
    await listen();
    await p.evaluate(() => window.hide(true));
    await p.evaluate(() => window.touch());
    assert.equal(await p.evaluate(() => window.starts), 1);
    await p.evaluate(() => {
      window.awake = false;
      window.hide(false);
    });
    await listen();
    await hit("60s");
    await p.waitForTimeout(200);
    await p.screenshot({ path: "/tmp/pulse-armed-" + mode + ".png" });
    assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
    await p.evaluate(() => window.touch());
    await see("Starting in 3…");
    await p.evaluate(() => window.send(34));
    await see("Starting in 2…");
    await p.evaluate(() => window.send(33));
    await see("Starting in 1…");
    await p.evaluate(() => window.send(1032));
    await see("Recording");
    await p.evaluate(() => window.send(1000));
    await see("Recording complete");
    await p.getByText(/18,000 sample pairs/).waitFor();
    await hit("View recording");
    await see("Lift your fingers and wait for Listening.");
    await p.evaluate(() => window.touch());
    assert.equal(await p.evaluate(() => window.starts), 2);
    assert.equal(await p.evaluate(() => window.picks), 1);
    await p.evaluate(() => (window.awake = false));
    await p.getByText(/Listening · Hold/).waitFor({ timeout: 15000 });
    await p.evaluate(() => window.touch());
    await see("Starting in 3…");
    await hit("Stop");
    await toggle.click();
    assert.equal(await toggle.isChecked(), false);
    await p.evaluate(() => window.touch());
    assert.equal(await p.evaluate(() => window.starts), 3);
    await p.evaluate(() => (window.awake = false));
    await toggle.click();
    await listen();
    await p.reload();
    await hit("Pair Kardia");
    await hit("Choose Kardia");
    await see("Device details");
    await p.evaluate(() => (window.awake = false));
    await hit("Close");
    await listen();
    assert.equal(await toggle.isChecked(), true);
    await hit("History");
    await p.evaluate(() => window.touch());
    assert.equal(await p.evaluate(() => window.starts), 0);
    await p.evaluate(() => (window.awake = false));
    await hit("Monitor");
    await listen();
    await toggle.click();
    await p.evaluate(() => window.touch());
    assert.equal(await p.evaluate(() => window.starts), 0);
    assert.deepEqual(errors, []);
    console.log(
      mode,
      "auto-pair, countdown, cancel, full 60s, pause, release and fresh wake passed",
    );
  } finally {
    await p.close();
  }
}
try {
  await Promise.all([
    verify("gatt", 1440),
    verify("ads", 390),
    verify("reject", 320),
  ]);
} finally {
  await browser.close();
}
