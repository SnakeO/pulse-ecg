import { report } from "./report-fixture.js";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1260, height: 920 } });
  p.setDefaultTimeout(8000);
  await p.addInitScript((report) => {
    window.fetch = async (url, init) => {
      const data = JSON.parse(init.body);
      return Response.json({
        choices: [
          {
            message: {
              content:
                data.messages.length === 1
                  ? JSON.stringify(report)
                  : "The spacing is the time between two detected beats. An estimate can change if the detector misses a beat.",
            },
          },
        ],
      });
    };
  }, report);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto("http://localhost:4317/");
  await click("Analyze recording");
  await p.locator("#provider-key").fill("test-only");
  await click("Preview request");
  await click("Send to OpenAI");
  await p.locator(".bubble").waitFor();
  await p.waitForTimeout(450);
  await p.locator("dialog").screenshot({ path: "/tmp/healthchat.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "/tmp/health-summary-mobile.png" });
  assert.ok(
    await p
      .locator(".report")
      .evaluate((el) => el.clientWidth >= el.scrollWidth),
  );
  await p.getByLabel("Ask a follow-up").fill("What does beat spacing mean?");
  await click("Send to OpenAI");
  await p.locator(".bubble").nth(2).waitFor();
  await p.waitForTimeout(450);
  await p.screenshot({ path: "/tmp/healthchat-mobile.png" });
  await p.reload();
  await click("History");
  await click("Open saved chat");
  await p.getByText("What does beat spacing mean?").waitFor();
  await click("Delete chat");
  await p.locator(".eraseConfirm button.primary").click();
  await click("History");
  assert.equal(
    await p.getByRole("button", { name: "Open saved chat" }).count(),
    0,
  );
  console.log("Saved simulated conversation, restored and deleted");
} finally {
  await browser.close();
}
