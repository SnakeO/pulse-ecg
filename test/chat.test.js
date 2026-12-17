import { test } from "node:test";
import assert from "node:assert/strict";
import {
  messagesOf,
  latestReview,
  contextFor,
  appendMessage,
  transcript,
} from "../src/conversation.js";
import { summary } from "../src/ai.js";
import { synthetic } from "../src/signal.js";
const legacy = {
  review: {
    provider: "Gemini",
    model: "test",
    text: "Original review",
    offset: 9,
  },
};
test("older reviews become the first message and persist when resumed", () => {
  const updated = appendMessage(legacy, { role: "user", text: "Follow-up" });
  assert.equal(latestReview(messagesOf(updated)).offset, 9);
  assert.deepEqual(contextFor(messagesOf(updated)), [
    { role: "assistant", content: "Original review" },
    { role: "user", content: "Follow-up" },
  ]);
  assert.match(transcript(updated), /Original review[\s\S]+Follow-up/);
  assert.equal(updated.review, undefined);
});
test("new analysis and bounded conversation context keep historical messages out of requests", () => {
  let rec = appendMessage(legacy, {
    role: "assistant",
    kind: "review",
    text: "New review",
  });
  for (let i = 0; i < 12; i++) {
    rec = appendMessage(rec, { role: "user", text: "question " + i });
    rec = appendMessage(rec, { role: "assistant", text: "answer " + i });
  }
  rec = appendMessage(rec, { role: "user", text: "latest question" });
  const turns = contextFor(rec.chat);
  assert.equal(turns.length, 14);
  assert.equal(turns[0].content, "New review");
  assert.equal(turns[1].content, "question 6");
  assert.equal(turns.at(-1).content, "latest question");
  assert.equal(rec.chat.length, 27);
});
test("saved demo chat stays marked as simulated", () => {
  assert.equal(summary({ ...synthetic(), id: "stored" }).sample, true);
});

import { parseReview } from "../src/report.js";
import { report } from "./report-fixture.js";

test("reports retain readable context, ignore extra data and mark missing timing as unclear", () => {
  const result = parseReview(
    "```json\n" +
      JSON.stringify({ ...report, unrequested: "ignored" }) +
      "\n```",
    summary(synthetic()),
    true,
  );
  for (const k in report) assert.deepEqual(result.report[k], report[k]);
  assert.equal(result.report.scope, "Demo · Full ECG and timing");
  assert.match(result.text, /Normal-looking pattern/);
  assert.ok(result.text.includes(report.question));
  assert.equal(
    parseReview(JSON.stringify(report), { estimatedBPM: null }).report.quality,
    "unclear",
  );
});
test("malformed health analysis never becomes a visual report", () => {
  for (const data of [
    "",
    "invalid",
    "{}",
    JSON.stringify({ ...report, assessment: "healthy" }),
    JSON.stringify({
      ...report,
      assessment: "potentially_abnormal",
      concerns: [],
    }),
    JSON.stringify({ ...report, concerns: [{}] }),
    JSON.stringify({ ...report, concerns: ["unverified"] }),
    JSON.stringify({ ...report, quality: "healthy" }),
    JSON.stringify({ ...report, observations: [] }),
    JSON.stringify({ ...report, headline: " " }),
  ]) {
    assert.throws(
      () => parseReview(data, { estimatedBPM: 60 }),
      /incomplete or invalid/,
    );
  }
});
test("a normal-looking label requires a usable, complete recording and a waveform", () => {
  const input = summary(synthetic());
  for (const [overrides, hasStrip, quality] of [
    [{}, false, "usable"],
    [{ durationSeconds: 15 }, true, "usable"],
    [{ earlyStop: true }, true, "usable"],
    [{ estimatedBPM: null }, true, "usable"],
    [{ percentOver20000CountsByChannel: [0, 8] }, true, "usable"],
    [{}, true, "limited"],
    [{}, true, "unclear"],
  ]) {
    const parsed = parseReview(
      JSON.stringify({ ...report, quality }),
      { ...input, ...overrides },
      hasStrip,
    );
    assert.equal(parsed.report.assessment, "inconclusive");
    assert.doesNotMatch(parsed.text, /Normal-looking pattern/);
  }
});
test("specific concerns survive in context, including when conflicting evidence is inconclusive", () => {
  const concerns = [
    { title: "Uneven spacing", evidence: "Test observation with uncertainty." },
  ];
  for (const assessment of [
    "potentially_abnormal",
    "normal_appearing",
    "inconclusive",
  ]) {
    const parsed = parseReview(
      JSON.stringify({ ...report, assessment, concerns }),
      summary(synthetic()),
      true,
    );
    assert.equal(
      parsed.report.assessment,
      assessment === "potentially_abnormal" ? assessment : "inconclusive",
    );
    assert.match(parsed.text, /Uneven spacing/);
    assert.match(parsed.text, /Test observation/);
  }
});

import { supportsStrip } from "../src/ai.js";
test("DeepSeek image support follows the model, including Flash aliases", () => {
  for (const model of [
    "deepseek-flash",
    "deepseek-v4-flash",
    "deepseek-v4-flash-vision-exp",
  ])
    assert.ok(supportsStrip({ provider: "DeepSeek", model }));
  for (const model of ["deepseek-v4-pro", "unknown"])
    assert.equal(supportsStrip({ provider: "DeepSeek", model }), false);
});
import { stripRanges } from "../src/ai.js";
test("waveform strips cover every sample exactly once including partial endings", () => {
  for (const n of [2, 1799, 1800, 1801, 9000, 18000, 36000, 36001, 180000]) {
    const ranges = stripRanges(n);
    assert.equal(ranges.length, Math.ceil(n / 1800));
    let position = 0;
    for (const { start, end } of ranges) {
      assert.equal(start, position);
      assert.equal(end, Math.min(start + 1800, n));
      position = end;
    }
    assert.equal(position, n);
  }
});
test("an original offset keeps one strip for legacy chat and PNG export", () => {
  assert.deepEqual(stripRanges(18000, 0), [{ start: 0, end: 1800 }]);
  assert.deepEqual(stripRanges(18000, 3.43), [{ start: 1029, end: 2829 }]);
  assert.deepEqual(stripRanges(18000, 58), [{ start: 16200, end: 18000 }]);
});
