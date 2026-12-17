import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.on("requestfailed", (r) => console.log(r.url(), r.failure()));
page.on("response", (r) =>
  console.log(r.status(), r.url(), r.fromServiceWorker()),
);
await page.goto("http://localhost:4317");
await page.waitForFunction(() => !!navigator.serviceWorker.controller);
console.log(
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    return (await cache.keys()).map((r) => r.url);
  }),
);
await page.context().setOffline(true);
await page.reload();
await page.waitForTimeout(500);
console.log(
  await page.title(),
  (await page.locator("body").innerText()).slice(0, 150),
);
await browser.close();
