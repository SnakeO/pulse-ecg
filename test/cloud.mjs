import { report } from "./report-fixture.js";
import { chromium } from "playwright";
import { csvFor, synthetic } from "../src/signal.js";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
const base = process.env.PULSE_URL || "http://127.0.0.1:8796";
const deviceId = randomBytes(24).toString("hex");
const deviceName = "K6LMax QA" + randomBytes(8).toString("hex");
const id = createHash("sha256")
  .update("pulse/web-bluetooth/v1:" + deviceId)
  .digest("hex");
console.log("Synthetic account digest", id);
const pass = randomBytes(18).toString("hex");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const errors = [];
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 100));
  });
  const sent = [];
  p.on("request", (r) => {
    if (r.url().endsWith("/api/vault")) sent.push(r.postData());
  });
  p.on("response", (r) => {
    if (r.url().endsWith("/api/vault"))
      console.log(r.request().postDataJSON().action, r.status());
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const hit = (name) => button(name).click();
  await p.addInitScript(
    ({ deviceId, deviceName, report }) => {
      const nativeFetch = window.fetch;
      window.fetch = async (url, init) => {
        if (url === "/api/vault") return nativeFetch(url, init);
        if (url === "https://api.openai.com/v1/chat/completions")
          return Response.json({
            choices: [
              {
                message: {
                  content:
                    JSON.parse(init.body).messages.length > 1
                      ? "Private mock follow-up"
                      : JSON.stringify({
                          ...report,
                          headline: "Private mock review",
                        }),
                },
              },
            ],
          });
        throw Error("Unexpected request in test");
      };
      window.picker = "ok";
      window.deviceId = deviceId;
      const values = {
        0x2a29: "AliveCor",
        0x2a24: "AC-019",
        0x2a26: "3.0.1",
        0x2a27: "19SC03.04",
      };
      const gatt = {
        connected: false,
        disconnect() {
          gatt.connected = false;
        },
        async connect() {
          gatt.connected = true;
          return gatt;
        },
        async getPrimaryService(service) {
          if (window.picker === "incompatible")
            throw Error("Missing recording service");
          return {
            async getCharacteristic(id) {
              if (typeof id === "string")
                return {
                  properties: { indicate: true, write: true, notify: true },
                  async startNotifications() {},
                };
              if (id === 0x2a25) throw Error("Blocked");
              return {
                async readValue() {
                  return new DataView(
                    (id === 0x2a19
                      ? Uint8Array.of(92)
                      : new TextEncoder().encode(values[id])
                    ).buffer,
                  );
                },
              };
            },
          };
        },
      };
      Object.defineProperty(navigator, "bluetooth", {
        value: {
          requestDevice: async () => {
            if (window.picker === "cancel")
              throw new DOMException("Cancelled", "NotFoundError");
            return { id: window.deviceId, name: deviceName, gatt };
          },
        },
      });
    },
    { deviceId, deviceName, report },
  );
  const pair = async () => {
    await hit("Pair Kardia");
    await hit("Choose Kardia");
    await see("92%");
    await see("AC-019");
    await hit("Close");
  };
  const account = async (claim = false, password = pass) => {
    await p
      .locator(".device")
      .getByRole("button", { name: "Cloud account" })
      .click();
    if (claim) await hit("Claim device");
    assert.equal(await p.locator("input[name=serial]").count(), 0);
    await p.locator("input[name=password]").fill(password);
    if (claim) await p.locator("input[name=confirm]").fill(password);
    await hit(claim ? "Claim and open" : "Unlock account");
  };
  const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
  await p.goto(base);
  for (const w of [1440, 390, 320]) {
    await p.setViewportSize({ width: w, height: w > 500 ? 920 : 840 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/profile" + w + ".png", fullPage: true });
    assert.equal(await p.evaluate(() => document.body.scrollWidth), w);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await hit("60s");
  assert.equal(await button("60s").getAttribute("aria-pressed"), "true");
  assert.equal(await button("Cloud account").count(), 0);
  await hit("Profiles · Me");
  assert.equal(await button("Cloud account").count(), 0);
  await hit("Close");
  await hit("Pair Kardia");
  await p.evaluate(() => (window.picker = "cancel"));
  await hit("Choose Kardia");
  await see("No device selected");
  await p.evaluate(() => (window.picker = "incompatible"));
  await hit("Choose Kardia");
  await see("Missing recording service");
  await hit("Close");
  assert.equal(await button("Cloud account").count(), 0);
  assert.equal(sent.length, 0);
  await p.evaluate(() => (window.picker = "ok"));
  await pair();
  await account(true);
  await see("Encrypted cloud");
  await hit("Profiles · Me");
  await hit("Add profile");
  await p.getByLabel("New profile name").fill("Synthetic Partner");
  await hit("Create profile");
  await button("Profiles · Synthetic Partner").waitFor();
  await p.locator("input[type=file]").setInputFiles({
    name: "samples.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csvFor(synthetic())),
  });
  await p.locator(".date").waitFor();
  await p.locator(".deviceAction:enabled").waitFor();
  await hit("Analyze recording");
  await p.locator("#provider-key").fill("dummy-test-only");
  await hit("Preview request");
  await hit("Send to OpenAI");
  await see("Private mock review");
  await p.getByLabel("Ask a follow-up").fill("Private mock question");
  await hit("Send to OpenAI");
  await see("Private mock follow-up");
  await hit("Close");

  await hit("Profiles · Synthetic Partner");
  await hit("Me");
  await hit("History");
  await see("No saved recordings");
  assert.equal(await button("Open saved chat").count(), 0);
  await hit("Profiles · Me");
  await hit("Lock account");
  await p.waitForURL(base + "/");
  await p.waitForFunction(() => !document.querySelector("dialog"));
  await p.locator("h1").filter({ hasText: "ECG monitor" }).waitFor();
  await account(true);
  await see("already been claimed");
  await hit("Close");
  await account(false, pass + "x");
  await see("Check the paired recorder");
  await hit("Close");
  await p.reload();
  await button("Pair Kardia").waitFor();
  assert.equal(await button("Cloud account").count(), 0);
  await p.evaluate(
    () => (window.deviceId = "other-browser-" + window.deviceId),
  );
  await pair();
  await account();
  await see("Encrypted cloud");
  await hit("Profiles · Me");
  await hit("Synthetic Partner");
  await hit("History");
  await see("Imported");
  await hit("Open saved chat");
  await see("Private mock question");
  await see("Private mock follow-up");
  await see("Set up AI to continue");
  await hit("Close");
  await hit("History");
  await p.locator(".item button").first().click();
  await see("64");
  await hit("History");
  await hit("Delete recording");
  await p
    .locator("dialog")
    .getByRole("button", { name: "Delete recording" })
    .click();
  await see("No saved recordings");
  assert.deepEqual(errors, []);
  assert.ok(sent.length > 6);
  for (const payload of sent) {
    assert.ok(
      !payload.includes(deviceId) &&
        !payload.includes(deviceName) &&
        !payload.includes(pass) &&
        !payload.includes("Private mock") &&
        !payload.includes("dummy-test-only") &&
        !payload.includes("Synthetic Partner"),
    );
  }
  console.log(
    "Claim, multi-profile save, lock, duplicate, bad password, unlock, restore and deletion passed",
  );
} finally {
  await browser.close();
}
