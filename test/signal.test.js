import test from "node:test";
import assert from "node:assert/strict";
import {
  stats,
  synthetic,
  parseCSV,
  csvFor,
  processLeads,
} from "../src/signal.js";
import { decode, startMessage } from "../src/device.js";

test("Kardia command and 16-bit samples match Swift test vectors", async () => {
  assert.equal(
    new TextDecoder().decode(await startMessage("Kardia6L")),
    "M2 Kd8a179a137775575",
  );
  const raw = [new Int16Array(2), new Int16Array(2)];
  assert.equal(
    decode(
      new DataView(Uint8Array.of(1, 0, 255, 255, 0, 128, 255, 127).buffer),
      raw,
      0,
    ),
    2,
  );
  assert.deepEqual(
    raw.map((a) => [...a]),
    [
      [1, -32768],
      [-1, 32767],
    ],
  );
  assert.throws(() => decode(new DataView(new ArrayBuffer(7)), raw, 0));
});
test("lead relationships and baseline subtraction", () => {
  const input = [new Int16Array(200).fill(2), new Int16Array(200).fill(5)];
  assert.deepEqual(
    processLeads(input, false).map((c) => c[1]),
    [2, 5, 3, -3.5, -0.5, 4],
  );
  for (const lead of processLeads(input)) assert.ok(lead.every((x) => x === 0));
});
test("CSV export preserves signed samples, rejects missing and malformed entries", () => {
  const rec = synthetic(),
    csv = csvFor(rec);
  assert.deepEqual(parseCSV(csv), rec.raw);
  assert.throws(() => parseCSV(csv.replace("0,0.00000", "1,0.00000")));
  assert.throws(() =>
    parseCSV("n,t_nominal_s,lead_I_raw,lead_II_raw\n0,0,2,3\n1,.00333,x,1"),
  );
});
test("rate estimator handles simulated and clipped data", () => {
  assert.equal(stats(synthetic().raw).bpm, 64);
  const flat = new Int16Array(3000).fill(26009);
  assert.deepEqual(stats([flat, flat]), {
    bpm: null,
    rails: [100, 100],
    intervals: [],
  });
});
test("a notification straddling the end of the countdown retains its tail", () => {
  const raw = [new Int16Array(2), new Int16Array(2)];
  const packet = new DataView(
    Uint8Array.of(255, 127, 255, 127, 1, 0, 2, 0, 3, 0, 4, 0).buffer,
  );
  assert.equal(decode(packet, raw, 0, 1), 2);
  assert.deepEqual(
    raw.map((a) => [...a]),
    [
      [1, 3],
      [2, 4],
    ],
  );
});
