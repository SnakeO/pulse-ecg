export const hz = 300,
  names = ["I", "II", "III", "aVR", "aVL", "aVF"];
export const lengthOf = (rec) => rec.raw[0].length / hz;
export function synthetic() {
  const raw = [new Int16Array(9000), new Int16Array(9000)];
  let seed = 42;
  const noise = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  let next = 0.46,
    beat = 0;
  for (let i = 0; i < 9000; i++) {
    const t = i / hz;
    if (t > next + 0.52) {
      next += 0.934 + 0.026 * Math.sin(beat++ * 1.2);
    }
    const g = (x, w) => Math.exp(-(((t - next - x) / w) ** 2));
    const p = g(-0.178, 0.032),
      q = g(-0.027, 0.011),
      r = g(0, 0.012),
      s = g(0.031, 0.014),
      u = g(0.254, 0.067);
    const common = 1 + 0.035 * Math.sin(t * 2.3);
    raw[0][i] = Math.round(
      1000 *
        (0.084 * p - 0.078 * q + 0.82 * r - 0.17 * s + 0.165 * u) *
        common +
        24 * Math.sin(t * 3) +
        noise() * 20 +
        noise() * 10,
    );
    raw[1][i] = Math.round(
      1000 *
        (0.14 * p - 0.16 * q + 1.055 * g(0.004, 0.013) - 0.27 * s + 0.274 * u) *
        common +
        22 * Math.sin(t * 4) +
        noise() * 26,
    );
  }
  return { id: "demo", source: "Sample", raw };
}
export function parseCSV(csv) {
  const lines = csv
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim() && !x.startsWith("#"));
  const header = lines.shift()?.trim();
  if (!/^n,t_nominal_s,lead_I_raw,lead_II_raw(,.*)?$/.test(header))
    throw Error(
      "Choose samples.csv from the Swift recorder or a Pulse CSV export.",
    );
  if (lines.length < 2 || lines.length > hz * 600)
    throw Error("Choose a recording up to 10 minutes long.");
  const raw = [new Int16Array(lines.length), new Int16Array(lines.length)];
  lines.forEach((l, i) => {
    const [n, t, ...vals] = l.split(",");
    if (
      Number(n) !== i ||
      !t ||
      !Number.isFinite(+t) ||
      Math.abs(+t - i / hz) > 0.0001 ||
      vals.length < 2 ||
      vals
        .slice(0, 2)
        .some((v) => !/^[-+]?\d+$/.test(v) || +v < -32768 || +v > 32767)
    )
      throw Error(
        "Invalid or missing sample at index " +
          i +
          ". Expected two 300 Hz leads.",
      );
    raw[0][i] = +vals[0];
    raw[1][i] = +vals[1];
  });
  return raw;
}
export function csvFor({ raw: [x, y] }) {
  const rows = ["n,t_nominal_s,lead_I_raw,lead_II_raw,III,aVR,aVL,aVF"];
  for (let i = 0; i < x.length; i++) {
    const a = x[i],
      b = y[i];
    rows.push(
      [
        i,
        (i / hz).toFixed(5),
        a,
        b,
        b - a,
        -(a + b) / 2,
        a - b / 2,
        b - a / 2,
      ].join(","),
    );
  }
  return rows.join("\n");
}
// Subtract an approximately 0.65 s local mean for display only. During
// capture leave the most recent half-window pending until playback.
export function processLeads(raw, removeBaseline = true) {
  const len = raw[0].length;
  const leads = Array.from({ length: 6 }, () => new Float32Array(len));
  const sums = [0, 0],
    radius = 97;
  for (let i = -radius; i < len; i++) {
    for (let c = 0; c < 2; c++) {
      const data = raw[c];
      if (i + radius < len) sums[c] += data[i + radius];
      if (i > radius) sums[c] -= data[i - radius - 1];
      if (i >= 0)
        leads[c][i] =
          data[i] -
          (removeBaseline
            ? sums[c] /
              (Math.min(len, i + radius + 1) - Math.max(0, i - radius))
            : 0);
    }
    if (i < 0) continue;
    const a = leads[0][i],
      b = leads[1][i];
    leads[2][i] = b - a;
    leads[3][i] = -(a + b) / 2;
    leads[4][i] = a - b / 2;
    leads[5][i] = b - a / 2;
  }
  return leads;
}
const quantile = (sorted, p) =>
  sorted[Math.floor((sorted.length - 1) * p)] || 0;
export function stats(raw) {
  const n = raw[0].length;
  const rails = raw.map(
    (a) =>
      Math.round(
        (1000 * a.reduce((s, v) => s + (Math.abs(v) > 20000), 0)) / n,
      ) / 10,
  );
  // Experimental peak timing from the first measured channel. Use a local
  // threshold so initial electrode settling doesn't dominate the whole record.
  const peaks = [],
    intervals = [];
  const x = raw[0];
  for (let start = 0; start < n; start += hz * 5) {
    const end = Math.min(n, start + hz * 5);
    let energy = 0,
      clipped = 0;
    const e = [];
    for (let i = start; i < end; i++) {
      if (Math.abs(x[i]) > 20000) clipped++;
      const diff = (j) => Math.abs(x[j] - x[j - 4]);
      if (i >= 4) energy += diff(i);
      if (i >= 22) energy -= diff(i - 18);
      e.push(energy);
    }
    if (clipped > (end - start) * 0.08 || e.length < hz) continue;
    const sorted = e.slice().sort((a, b) => a - b);
    const top = quantile(sorted, 0.98);
    if (top < 40 || top < quantile(sorted, 0.5) * 3) continue;
    for (let j = 1; j < e.length - 1; j++) {
      if (e[j] < top * 0.62 || e[j] < e[j - 1] || e[j] <= e[j + 1]) continue;
      const last = peaks.at(-1);
      if (last && start + j - last.i < 0.29 * hz) {
        if (last.v < e[j]) peaks.pop();
        else continue;
      }
      peaks.push({ i: start + j, v: e[j] });
    }
  }
  for (let j = 1; j < peaks.length; j++) {
    const ms = Math.round((1000 * (peaks[j].i - peaks[j - 1].i)) / hz);
    if (ms >= 300 && ms <= 2000) intervals.push(ms);
  }
  const median = quantile(
    intervals.slice().sort((a, b) => a - b),
    0.5,
  );
  const bpm =
    intervals.length >= 4 && rails[0] < 50 ? Math.round(60000 / median) : null;
  return { bpm, rails, intervals };
}
