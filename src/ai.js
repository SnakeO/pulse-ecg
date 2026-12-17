import {
  instructions,
  parseReview,
  reportFormat,
  reviewLimit,
} from "./report.js";
import { hz, names, processLeads, lengthOf, stats } from "./signal.js";
import { contextFor, latestReview } from "./conversation.js";
import { rangeFor } from "./renderer.js";
// Offline catalog, verified 2026-12-17. The first ID is the default for new settings.
export const providers = {
  OpenAI: {
    models: ["gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra", "gpt-5.4-mini"],
    url: "https://api.openai.com/v1/chat/completions",
  },
  Gemini: {
    models: ["gemini-4-hydrogen", "gemini-4-neon", "gemini-4-carbon"],
    url: "https://generativelanguage.googleapis.com/v1beta/models/",
  },
  Anthropic: {
    models: [
      "claude-sonnet-5-5",
      "claude-opus-5-5",
      "claude-haiku-5-5",
      "claude-fable-5-2",
      "claude-sonnet-4-6",
    ],
    url: "https://api.anthropic.com/v1/messages",
  },
  DeepSeek: {
    models: ["deepseek-flash", "deepseek-v4-pro"],
    url: "https://api.deepseek.com/chat/completions",
  },
};
// DeepSeek Flash accepts inline PNGs. Keep Pro and unknown DeepSeek IDs
// statistics-only until image support is confirmed for those models.
export function supportsStrip({ provider, model }) {
  return (
    provider !== "DeepSeek" ||
    [
      "deepseek-flash",
      "deepseek-v4-flash",
      "deepseek-v4-flash-vision-exp",
    ].includes(model)
  );
}
// Half-open sample ranges keep the last partial strip without repeating a beat.
export function stripRanges(samples, offset = null) {
  const size = hz * 6;
  if (offset != null) {
    const start = Math.max(
      0,
      Math.min(Math.round(offset * hz), samples - size),
    );
    return [{ start, end: Math.min(samples, start + size) }];
  }
  return Array.from({ length: Math.ceil(samples / size) }, (_, i) => ({
    start: i * size,
    end: Math.min(samples, (i + 1) * size),
  }));
}

// Filter once across the whole recording and keep scale and paper speed fixed.
export function waveform(rec, offset = null) {
  const ranges = stripRanges(rec.raw[0].length, offset);
  const cache = [];

  const leads = processLeads(rec.raw),
    scale = rangeFor(leads);
  const canvas = document.createElement("canvas");
  canvas.width = 1800;
  canvas.height = 1000;
  const ctx = canvas.getContext("2d");
  function image(index) {
    if (cache[index]) return cache[index];
    const { start, end } = ranges[index];
    const span = 6;
    const seconds = (end - start) / hz;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1800, 1000);
    ctx.font = "22px sans-serif";
    ctx.fillStyle = "#243043";
    ctx.fillText(
      "Pulse   /   " +
        (index + 1) +
        " of " +
        ranges.length +
        "    •    " +
        (start / hz).toFixed(3) +
        " – " +
        (end / hz).toFixed(3) +
        " s    •    300 Hz    •    Baseline removed    •    Uncalibrated counts    •    ±" +
        Math.round(scale * 1.25) +
        " per row",
      28,
      38,
    );
    for (let j = 0; j < 6; j++) {
      const y = 130 + j * 150;
      ctx.fillStyle = "#243043";
      ctx.fillText(names[j], 12, y + 6);
      ctx.save();
      ctx.beginPath();
      ctx.rect(72, y - 74, 1710, 148);
      ctx.clip();
      for (let k = 0; k <= seconds * 10; k++) {
        ctx.fillStyle = k % 10 ? "#f9ebed" : "#efc4c7";
        ctx.fillRect(72 + (k * 171) / span, y - 74, 1.5, 148);
      }
      ctx.fillStyle = "#efc4c7";
      ctx.fillRect(72, y, (1710 * seconds) / span, 1);
      ctx.beginPath();
      for (let i = 0; i < end - start; i++)
        ctx.lineTo(
          72 + (i * 1710) / (span * hz),
          y - (58 * leads[j][start + i]) / scale,
        );
      if (end - start === 1) ctx.lineTo(73, y - (58 * leads[j][start]) / scale);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#b42237";
      ctx.stroke();
      ctx.restore();
    }
    const url = canvas.toDataURL("image/png");
    if (!url.startsWith("data:image/png;"))
      throw Error("Could not prepare the full waveform.");
    cache[index] = url;
    return url;
  }
  return { ranges, image };
}

export function strip(rec, offset) {
  return waveform(rec, offset).image(0);
}

async function encodeStrips(series, signal) {
  if (!series) return [];
  const pictures = [];
  for (let i = 0; i < series.ranges.length; i++) {
    if (i % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
    pictures.push(series.image(i));
  }
  return pictures;
}

export function summary(rec) {
  const { bpm, rails, intervals } = stats(rec.raw);
  return {
    sample: rec.source === "Sample",
    durationSeconds: +lengthOf(rec).toFixed(3),
    sampleRate: hz,
    earlyStop: !!rec.partial,
    estimatedBPM: bpm,
    percentOver20000CountsByChannel: rails,
    detectedIntervalsMs: intervals,
  };
}
function healthContext(info, count, legacy = false) {
  return [
    "You are an educational heart-health assistant reviewing one experimental home ECG. Use clear, calm, concise language. Separate observations from possible explanations. Avoid jargon, diagnoses, risk scores, medication changes, treatment decisions and false reassurance. Never rule out an emergency or heart condition from this recording.",
    "If the latest message reports current chest pain, severe trouble breathing, fainting or other emergency symptoms, lead with calling local emergency services immediately. Do not suggest waiting for a reply, collecting another reading, or driving. Otherwise avoid alarmism.",
    "Consider symptoms, activity at the time, age and relevant history only if provided. Do not assume the reading was taken at rest or that symptoms were absent. Ask for missing context if it would change the interpretation. Do not infer health changes across dates from a single recording.",
    "Rate and intervals are estimates from an unvalidated lead I peak detector. It omits some clipped segments and intervals outside 300–2000 ms. High counts may reflect poor contact. Variation can result from noise or missed beats. Do not present these intervals as clinical HRV, ECG conduction measurements or a confirmed rhythm. When quality is poor, say what cannot reliably be assessed.",
    count
      ? (legacy
          ? "Only the original six-lead excerpt is shown. Limit visual observations to that excerpt."
          : "The entire recording is supplied as " +
            count +
            " consecutive six-lead PNG strips, each up to six seconds long. Review every strip in order, including the last partial strip. The headers show elapsed seconds. Cite the relevant time range and lead for visible concerns. Page boundaries and blank space beyond the labeled end are not pauses. If any parts are unreadable, explain the limitation.") +
        " Baseline removed, unverified polarity, uncalibrated amplitude and possible clipping. Only I and II are measured."
      : "Statistics only. Do not claim to see a waveform or make morphology statements.",
    info.sample
      ? "The recording is simulated. Label it as simulated and never infer the user's health from it. Respond to reported symptoms separately."
      : "",
    "Whole recording statistics: " + JSON.stringify(info),
  ].join("\n");
}
export async function analyze(settings, info, series, signal) {
  const pictures = await encodeStrips(series, signal);
  const limit = reviewLimit(info, pictures.length > 0);
  const prompt = [
    healthContext(info, pictures.length),
    instructions,
    limit &&
      "Use inconclusive unless you can identify a specific supported concern. " +
        limit,
  ]
    .filter(Boolean)
    .join("\n");
  const response = await requestModel(
    settings,
    prompt,
    pictures,
    signal,
    [],
    true,
  );
  return parseReview(response, info, pictures.length > 0);
}
export async function followUp(settings, record, messages, signal) {
  const review = latestReview(messages);
  // Legacy chats retain their original image scope until a new analysis is approved.
  const legacy = review.offset != null && !review.waveformPages;
  const series =
    supportsStrip(settings) && (review.waveformPages || legacy)
      ? waveform(record, legacy ? review.offset : null)
      : null;
  const pictures = await encodeStrips(series, signal);
  const prompt =
    healthContext(summary(record), pictures.length, legacy) +
    "\nContinue the conversation about this recording in ordinary plain text. Do not output JSON. Answer the latest question directly in under 180 words. The previous review and recent messages are context, not verified medical facts. Correct unsupported claims, including any earlier AI errors. Respect the limits of the current evidence.";
  return requestModel(settings, prompt, pictures, signal, contextFor(messages));
}

export async function testProvider(settings, signal) {
  // Use the same endpoint and input type as a review, with no recording data.
  const pictures = [];
  if (supportsStrip(settings)) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 64;
    const ctx = tile.getContext("2d");
    ctx.fillStyle = "#2068ec";
    ctx.fillRect(0, 0, tile.width, tile.height);
    pictures.push(tile.toDataURL("image/png"));
  }
  await requestModel(
    settings,
    "Connection test. Reply with only OK.",
    pictures,
    signal,
  );
}

async function requestModel(
  { provider, model, key },
  prompt,
  pictures,
  signal,
  turns = [],
  structured = false,
) {
  const config = providers[provider];
  const headers = { "Content-Type": "application/json" };
  let url = config.url,
    body;
  if (provider === "Gemini") {
    url += encodeURIComponent(model) + ":generateContent";
    headers["x-goog-api-key"] = key;
    body = {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            ...pictures.map((url) => ({
              inline_data: { mime_type: "image/png", data: url.split(",")[1] },
            })),
          ],
        },
        ...turns.map(({ role, content }) => ({
          role: role === "assistant" ? "model" : "user",
          parts: [{ text: content }],
        })),
      ],
    };
  } else if (provider === "Anthropic") {
    Object.assign(headers, {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    });
    body = {
      model,
      max_tokens: 1200,
      messages: [
        {
          role: "user",
          content: [
            ...pictures.map((url) => ({
              type: "image",
              source: {
                type: "base64",
                media_type: "image/png",
                data: url.split(",")[1],
              },
            })),
            { type: "text", text: prompt },
          ],
        },
        ...turns,
      ],
    };
  } else {
    headers.Authorization = "Bearer " + key;
    body = {
      model,
      messages: [
        {
          role: "user",
          content: pictures.length
            ? [
                { type: "text", text: prompt },
                ...pictures.map((url) => ({
                  type: "image_url",
                  image_url: { url },
                })),
              ]
            : prompt,
        },
        ...turns,
      ],
    };
    if (provider === "OpenAI") body.store = false;
  }
  if (structured) Object.assign(body, reportFormat(provider));
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
      credentials: "omit",
      redirect: "error",
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw Error(
      "Could not reach " +
        provider +
        ". Check your network or choose a provider that allows browser requests.",
    );
  }
  if (res.status === 413)
    throw Error(
      provider +
        " rejected the size of the recording. No partial review was saved.",
    );
  if (structured && [400, 422].includes(res.status))
    throw Error(
      provider +
        " rejected the review request. Check the model ID and support for structured JSON and the selected input format.",
    );
  if (!res.ok)
    throw Error(
      provider +
        " returned " +
        res.status +
        ". " +
        ({
          401: "Check your API key.",
          403: "Check your key and model permissions.",
          429: "Check your quota or try again later.",
        }[res.status] || "Check the model ID, key and input support."),
    );
  const out = await res.json().catch(() => null);
  if (!out) throw Error("The provider returned an unreadable response.");
  const text =
    out.choices?.[0]?.message?.content ||
    out.candidates?.[0]?.content?.parts
      ?.filter((p) => !p.thought)
      .map((p) => p.text)
      .join(" ") ||
    out.content
      ?.filter((p) => p.type === "text")
      .map((p) => p.text)
      .join(" ");
  if (typeof text !== "string" || !text.trim())
    throw Error("The provider returned no text. Check the model or try again.");
  return text.trim();
}
