import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage();
page.on("pageerror", console.error);
page.on("console", (m) => console.log(m.type(), m.text().slice(0, 200)));
await page.goto("http://localhost:4317");
for (const [width, height] of [
  [1440, 940],
  [390, 844],
  [1024, 768],
  [320, 660],
  [2560, 1080],
]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(300);
  console.log(
    width,
    await page.evaluate(() => [
      document.body.scrollWidth,
      !!document.querySelector("canvas")?.getContext("webgl2"),
    ]),
  );
  await page.screenshot({
    path: "/tmp/pulse" + width + ".png",
    fullPage: true,
  });
}
await browser.close();
