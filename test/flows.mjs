import { report } from "./report-fixture.js";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { csvFor, synthetic } from "../src/signal.js";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const sent = [];
  await page.context().route(/.*/, (route) => {
    if (new URL(route.request().url()).origin === "http://localhost:4317")
      return route.continue();
    return route.abort();
  });
  await page.exposeFunction("inspectMock", (url, body) => {
    sent.push([url, JSON.parse(body)]);
  });
  await page.addInitScript((report) => {
    window.fetch = async (url, params) => {
      await window.inspectMock(url, params.body);
      if (window.testStatus)
        return new Response(null, { status: window.testStatus });
      const data = JSON.parse(params.body);
      const text =
        data.response_format || data.output_config || data.generationConfig
          ? JSON.stringify({
              ...report,
              headline: "Mock review",
              ...(data.generationConfig
                ? {
                    assessment: "potentially_abnormal",
                    concerns: [
                      {
                        title: "Uneven spacing",
                        evidence: "Some intervals vary. Motion may contribute.",
                      },
                    ],
                  }
                : {}),
            })
          : "Mock response";
      return Response.json({
        content: [{ text }],
        choices: [{ message: { content: text } }],
        candidates: [{ content: { parts: [{ text }] } }],
      });
    };
    const cmd = new EventTarget(),
      ecg = new EventTarget(),
      device = new EventTarget();
    device.name = "K6LMax Example";
    device.id = "temporary-bluetooth-id";
    cmd.properties = { indicate: true, write: true };
    ecg.properties = { notify: true };
    device.gatt = {
      connect: async () => ({
        getPrimaryService: async () => ({
          getCharacteristic: async (id) =>
            id.startsWith("ac060002") ? cmd : ecg,
        }),
      }),
      disconnect() {
        window.disconnected = true;
      },
    };
    cmd.startNotifications = async () => {};
    cmd.writeValueWithResponse = async (data) => {
      if (data.length !== 20) throw Error("Invalid M2");
      cmd.value = new DataView(Uint8Array.of(1).buffer);
      cmd.dispatchEvent(new Event("characteristicvaluechanged"));
    };
    ecg.startNotifications = async () => {
      ecg.value = new DataView(new ArrayBuffer(36));
      let index = 0;
      window.deliver = (n) => {
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < 9; j++, index++) {
            ecg.value.setInt16(j * 4, index, true);
            ecg.value.setInt16(j * 4 + 2, -index, true);
          }
          ecg.dispatchEvent(new Event("characteristicvaluechanged"));
        }
      };
      window.deliver(1);
    };
    Object.defineProperty(navigator, "bluetooth", {
      value: {
        requestDevice: async () => {
          window.picks = (window.picks || 0) + 1;
          return device;
        },
      },
    });
  }, report);
  await page.goto("http://localhost:4317");
  const hit = (name) => page.getByRole("button", { name, exact: true }).click();
  const see = (s) => page.getByText(s, { exact: true }).first().waitFor();
  await hit("Play");
  await page.waitForTimeout(250);
  await hit("Pause");
  await hit("6 leads");
  await hit("Lead II");
  await hit("II");
  await hit("All 6 leads");
  await hit("Expand view");
  await hit("Display settings");
  await hit("10 s");
  await hit("Display settings");
  await hit("Exit full view");
  await hit("Export recording");
  const downloading = page.waitForEvent("download");
  await hit("All six leads · CSV");
  assert.ok((await downloading).suggestedFilename().endsWith("csv"));
  await hit("Close");
  console.log("Playback, display controls, export passed");
  await page.locator("input[type=file]").setInputFiles({
    name: "samples.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      csvFor({
        raw: synthetic().raw.map((ch) => Int16Array.from([...ch, ...ch])),
      }),
    ),
  });
  await page.locator(".date").waitFor();
  await page.reload();
  await hit("History");
  await page.locator(".item").first().locator("button").first().click();
  assert.equal(sent.length, 0);
  const providerPicker = page.getByRole("combobox", { name: "AI provider" });
  const modelPicker = page.getByRole("combobox", { name: "Model ID" });
  const custom = page.getByRole("textbox", { name: "Custom model ID" });
  await hit("Settings");
  const testButton = page.getByRole("button", { name: "Test", exact: true });
  assert.ok(await testButton.isDisabled());
  await modelPicker.selectOption({ label: "Other" });
  assert.ok(
    await page.getByRole("button", { name: "Save settings" }).isDisabled(),
  );
  await custom.fill("my-model-123");
  await page.locator("#provider-key").fill("dummy-test-key");
  await page.evaluate(() => (window.testStatus = 401));
  await hit("Test");
  await see("OpenAI returned 401. Check your API key.");
  assert.ok(JSON.stringify(sent.at(-1)).includes("my-model-123"));
  await page.evaluate(() => (window.testStatus = 0));
  await page.locator("#provider-key").fill("");
  assert.ok(!(await page.locator("#test-result").innerText()).includes("401"));
  sent.length = 0;
  await modelPicker.selectOption("gpt-6.3-astra");
  assert.equal(await custom.count(), 0);
  await modelPicker.selectOption({ label: "Other" });
  await providerPicker.selectOption("DeepSeek");
  assert.equal(await modelPicker.inputValue(), "deepseek-flash");
  await providerPicker.selectOption("OpenAI");
  assert.equal(await custom.inputValue(), "my-model-123");
  await hit("Save settings");
  await page.reload();
  await hit("Settings");
  assert.equal(await custom.inputValue(), "my-model-123");
  await hit("Close");
  await hit("History");
  await page.locator(".item").first().locator("button").first().click();
  const imagesOf = (body) => {
    const parts = body.contents?.[0].parts ?? body.messages[0].content;
    return Array.isArray(parts)
      ? parts
          .map(
            (part) =>
              part.image_url?.url?.split(",")[1] ??
              part.inline_data?.data ??
              part.source?.data,
          )
          .filter(Boolean)
      : [];
  };
  const models = {
    OpenAI: "gpt-6.3-astra",
    Gemini: "gemini-4-neon",
    Anthropic: "claude-opus-5-5",
    DeepSeek: "deepseek-v4-pro",
  };
  for (const [provider, model] of [
    ...Object.entries(models),
    ["DeepSeek", "deepseek-flash"],
  ]) {
    const withImage = model !== "deepseek-v4-pro";
    await hit("Settings");
    await providerPicker.selectOption(provider);
    await modelPicker.selectOption(model);
    await page.locator("input[type=password]").fill("key-for-tests");
    await hit("Test");
    await see(provider + " responded successfully.");
    const probe = JSON.stringify(sent.pop());
    assert.ok(probe.includes(model));
    assert.ok(probe.includes("Connection test."));
    assert.equal(probe.includes("iVBORw0KGgo"), withImage);
    assert.ok(
      !/ECG|intervals|estimatedBPM|key-for-tests/i.test(
        probe.replace(/iVBOR[\w+/=]+/g, ""),
      ),
    );
    await hit("Save settings");
    const before = sent.length;
    if (before === 0) await hit("Analyze recording");
    else {
      await hit("Open chat");
      await hit("Analyze again");
    }
    await see("Review before sending");
    assert.equal(
      await page.locator("dialog .strip").count(),
      Number(withImage),
    );
    let first, last;
    if (withImage) {
      await see("full 60 s ECG");
      await see("Strip 1 of 10");
      first = (await page.locator("dialog .strip").getAttribute("src")).split(
        ",",
      )[1];
      await hit("Next strip");
      await see("6–12 s");
      await page.getByRole("slider", { name: "Preview strip" }).press("End");
      await see("54–60 s");
      await see("Strip 10 of 10");
      last = (await page.locator("dialog .strip").getAttribute("src")).split(
        ",",
      )[1];
      if (provider === "DeepSeek")
        await page
          .locator("dialog")
          .screenshot({ path: "/tmp/pulse-full-request.png" });
    }
    assert.equal(sent.length, before);
    await hit("Send to " + provider);
    await page
      .locator("dialog .result")
      .last()
      .waitFor()
      .catch(async (e) => {
        console.log(
          provider,
          errors,
          sent.length,
          await page.locator("dialog").innerText(),
        );
        throw e;
      });
    assert.equal(sent.length, before + 1);
    const payload = JSON.stringify(sent.at(-1));
    assert.ok(payload.includes(model));
    assert.equal(payload.includes("key-for-tests"), false);
    assert.equal(payload.includes("iVBORw0KGgo"), withImage);
    assert.equal(payload.includes("detectedIntervalsMs"), true);
    assert.ok(payload.includes("health analysis"));
    assert.equal(await page.locator(".report").count(), before / 2 + 1);
    const banner = page.locator(".impression").last();
    const expected = !withImage
      ? "Inconclusive"
      : provider === "Gemini"
        ? "Potentially abnormal"
        : "Normal-looking pattern";
    assert.equal(await banner.locator("h3").innerText(), expected);
    assert.ok(
      (await banner.locator(".concerns").innerText()).includes("Concerns"),
    );
    if (provider === "Gemini")
      assert.match(await banner.innerText(), /Uneven spacing/);
    const requestBody = sent.at(-1)[1];
    const images = imagesOf(requestBody);
    assert.equal(images.length, withImage ? 10 : 0);
    assert.equal(new Set(images).size, images.length);
    if (withImage) {
      assert.ok(images[0] === first && images.at(-1) === last);
      assert.match(
        await page.locator(".chatScope").innerText(),
        /full ECG .*10 images/,
      );
    }
    assert.equal(
      requestBody.generationConfig?.responseMimeType ||
        requestBody.output_config?.format?.type ||
        requestBody.response_format?.type,
      {
        Gemini: "application/json",
        Anthropic: "json_schema",
        OpenAI: "json_schema",
        DeepSeek: "json_object",
      }[provider],
    );
    if (model === "deepseek-flash") {
      const image = requestBody.messages[0].content[1];
      assert.equal(image.type, "image_url");
      assert.match(
        image.image_url.url.slice(0, 30),
        /^data:image\/png;base64,/,
      );
    }
    const q = "How should I interpret this estimate with " + model + "?";
    await page.getByLabel("Ask a follow-up").fill(q);
    await hit("Send to " + provider);
    await page
      .locator(".bubble")
      .nth(3 * (before / 2) + 2)
      .waitFor();
    const request = sent.at(-1)[1];
    assert.equal(
      request.output_config ||
        request.response_format ||
        request.generationConfig,
      undefined,
    );
    assert.ok(JSON.stringify(imagesOf(request)) === JSON.stringify(images));
    const turns = request.messages || request.contents;
    assert.equal(turns.length, 3);
    assert.equal(turns[1].role, provider === "Gemini" ? "model" : "assistant");
    assert.ok(JSON.stringify(turns[1]).includes(expected));
    if (provider === "Gemini")
      assert.ok(JSON.stringify(turns[1]).includes("Uneven spacing"));
    assert.ok(JSON.stringify(turns[2]).includes(q));
    assert.equal(JSON.stringify(request).includes("iVBORw0KGgo"), withImage);
    await hit("Close");
  }
  await page.reload();
  await hit("History");
  await hit("Open saved chat");
  await see("How should I interpret this estimate with deepseek-flash?");
  assert.equal(await page.locator(".bubble").count(), 15);
  assert.match(
    await page.locator(".potentially_abnormal").innerText(),
    /Uneven spacing/,
  );
  await hit("Set up AI to continue");
  assert.equal(await page.locator("input[type=password]").inputValue(), "");
  await page.locator("#provider-key").fill("key-for-tests");
  await hit("Return to chat");
  await page
    .getByLabel("Ask a follow-up")
    .fill("What should I ask my clinician?");
  await page.evaluate(() => (window.testStatus = 429));
  await hit("Send to DeepSeek");
  await see("Retry with DeepSeek");
  assert.equal(sent.at(-1)[1].messages.length, 5);
  assert.equal(imagesOf(sent.at(-1)[1]).length, 10);
  await page.evaluate(() => (window.testStatus = 0));
  await hit("Retry with DeepSeek");
  await page.locator(".bubble").nth(16).waitFor();
  assert.equal(
    await page
      .getByText("What should I ask my clinician?", { exact: true })
      .count(),
    1,
  );
  await hit("Close");
  await page.reload();
  await hit("Settings");
  assert.equal(await page.locator("input[type=password]").inputValue(), "");
  assert.ok(
    !JSON.stringify(await page.evaluate(() => localStorage)).includes(
      "key-for-tests",
    ),
  );
  const remember = page.getByRole("checkbox", {
    name: "Remember API key in this browser",
  });
  const keyField = page.locator("#provider-key");
  assert.equal(await remember.isChecked(), false);
  async function saveAndReload() {
    await hit("Save settings");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.reload();
    await hit("Settings");
  }
  async function checkKey(name, expected) {
    await providerPicker.selectOption(name);
    assert.equal(await remember.isChecked(), !!expected);
    assert.equal(await keyField.inputValue(), expected);
  }
  await keyField.fill("dummy-remember-deepseek");
  await remember.check();
  await checkKey("OpenAI", "");
  await keyField.fill("dummy-remember-openai");
  await remember.check();
  await checkKey("Gemini", "");
  await keyField.fill("dummy-remember-unchecked");
  await checkKey("DeepSeek", "dummy-remember-deepseek");
  await see("Keys to save · DeepSeek, OpenAI");
  await saveAndReload();
  assert.equal(await providerPicker.inputValue(), "DeepSeek");
  assert.ok(
    !JSON.stringify(await page.evaluate(() => localStorage)).includes(
      "dummy-remember",
    ),
  );
  await checkKey("Gemini", "");
  await checkKey("DeepSeek", "dummy-remember-deepseek");
  await checkKey("OpenAI", "dummy-remember-openai");
  await remember.uncheck();
  await checkKey("DeepSeek", "dummy-remember-deepseek");
  await keyField.fill("dummy-remember-updated");
  await see("Keys to forget · OpenAI");
  await saveAndReload();
  await checkKey("OpenAI", "");
  await checkKey("DeepSeek", "dummy-remember-updated");
  await remember.uncheck();
  await hit("Close");
  await hit("Settings");
  await checkKey("DeepSeek", "dummy-remember-updated");
  await remember.uncheck();
  await saveAndReload();
  await checkKey("DeepSeek", "");
  console.log(
    "One save across providers, opt-in, replacement, cancellation and separate removal passed",
  );
  await hit("Close");
  await hit("History");
  await hit("Delete recording");
  await page
    .locator("dialog")
    .getByRole("button", { name: "Delete recording" })
    .click();
  await see("No saved recordings yet");
  console.log(
    "Import, persistence, deletion, provider previews and mock reviews passed",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await hit("Record ECG");
  await hit("Connect and record");
  await see("Starting in 3…");
  await page.waitForTimeout(450);
  await page.screenshot({ path: "/tmp/pulse-count-in.png" });
  await hit("Stop");
  await hit("Record ECG");
  await hit("Connect and record");
  await see("Starting in 3…");
  await page.evaluate(() => window.deliver(34));
  await see("Starting in 2…");
  await page.evaluate(() => window.deliver(33));
  await see("Starting in 1…");
  await page.evaluate(() => window.deliver(32));
  assert.equal(await page.locator(".countIn").count(), 1);
  await page.evaluate(() => window.deliver(1));
  await see("Recording");
  await page.evaluate(() => window.deliver(998));
  assert.equal(await page.locator(".countIn").count(), 0);
  await see("Recording");
  await page.evaluate(() => window.deliver(1));
  await see("Recording complete");
  assert.ok(await page.evaluate(() => window.disconnected));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Analyze recording" })
    .click();
  await see("Set up AI analysis");
  await hit("Close");
  await hit("Record ECG");
  await hit("Connect and record");
  await see("Starting in 3…");
  await page.evaluate(() => window.deliver(179));
  await see("Recording");
  await hit("Stop");
  assert.equal(await page.evaluate(() => window.picks), 1);
  await hit("History");
  await page.getByText(/Partial/).waitFor();
  assert.equal(await page.locator(".item").count(), 3);
  const saved = await page.evaluate(async () => {
    const rows = await new Promise((resolve) => {
      const db = indexedDB.open("pulse-recordings");
      db.onsuccess = () => {
        const req = db.result.transaction("ecg").objectStore("ecg").getAll();
        req.onsuccess = () => resolve(req.result);
      };
    });
    return rows
      .filter((r) => r.source === "Kardia")
      .map((r) => r.raw.map((a) => [a.length, a[0], a.at(-1)]))
      .sort((a, b) => a[0][0] - b[0][0]);
  });
  assert.deepEqual(saved, [
    [
      [720, 900, 1619],
      [720, -900, -1619],
    ],
    [
      [9000, 900, 9899],
      [9000, -900, -9899],
    ],
  ]);
  console.log("No countdown samples in saved full or partial records");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await hit("History");
  await page.getByText(/Partial/).waitFor();
  console.log("Offline reload with local history passed");
  assert.deepEqual(errors, []);
  console.log(
    "Mobile Bluetooth mock, automatic completion, partial stop passed",
  );
} finally {
  await browser.close();
}
