// Run against a local preview. All screenshots use Pulse's generated signal.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { report } from "./report-fixture.js";
const folder = "docs/screenshots";
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const origin = "http://localhost:4317";
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.href === "https://api.openai.com/v1/chat/completions")
      return route.fulfill({
        json: { choices: [{ message: { content: JSON.stringify(report) } }] },
      });
    return route.abort();
  });
  const hit = (name) => page.getByRole("button", { name, exact: true }).click();
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForTimeout(350);
    await page.screenshot({
      path: folder + "/" + name + ".png",
      animations: "disabled",
    });
  };
  await page.clock.setFixedTime(new Date("2026-01-08T09:41:00Z"));
  await page.goto(origin);
  await page.locator(".graph canvas").waitFor();
  await shot("monitor");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("mobile");
  await hit("Pair Kardia");
  await shot("pairing");
  await hit("Close");
  await hit("Analyze recording");
  await page.locator("#provider-key").fill("demo-only");
  await hit("Preview request");
  await hit("Send to OpenAI");
  await page.locator(".impression").waitFor();
  await shot("mobile-review");
  await page.setViewportSize({ width: 1280, height: 960 });
  await shot("review");
} finally {
  await browser.close();
}
