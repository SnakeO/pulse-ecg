export const labels = {
  normal_appearing: "Normal-looking pattern",
  potentially_abnormal: "Potentially abnormal",
  inconclusive: "Inconclusive",
};

const fields = {
  assessment:
    "Choose normal_appearing, potentially_abnormal or inconclusive. Describe only the supplied evidence. Reserve normal_appearing for clear waveform images throughout the recording with interpretable timing, usable quality, no concerns and no material uncertainty. Use potentially_abnormal only for a specific supported pattern worth clinical review. Use inconclusive for poor signal, ambiguity or missing information. Timing statistics alone cannot establish normality.",
  concerns: [
    {
      title: "Name one specific observation in a few words",
      evidence:
        "In one short sentence cite the relevant data or visible feature and explain what makes it worth checking, including plausible artifact if relevant.",
    },
  ],
  headline:
    "In up to 14 words, explain the assessment with a concrete observation or the main reason for uncertainty. Label simulated data.",
  quality:
    "One of usable, limited, unclear. Judge only whether signal evidence supports timing estimates. Use unclear if insufficient or no rate. This is never a health or risk rating.",
  qualityNote:
    "One short sentence about signal evidence and its limits. Low high-count percentages alone do not prove a clean signal.",
  observations:
    "Describe estimated rate and spacing of detected beats in up to two short sentences. Use only supplied numbers. Say when unreliable or unavailable.",
  significance:
    "In up to two sentences explain possible health significance, benign explanations and important uncertainty. Never label a heart healthy, normal or safe.",
  nextStep:
    "One practical next step, including when to seek clinical review if relevant.",
  question: "One concrete question to ask a clinician about this recording.",
};
const levels = ["usable", "limited", "unclear"];
const specialFields = {
  assessment: { type: "string", enum: Object.keys(labels) },
  quality: { type: "string", enum: levels },
  concerns: {
    type: "array",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["title", "evidence"],
      properties: { title: { type: "string" }, evidence: { type: "string" } },
    },
  },
};
const schema = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(fields),
  properties: Object.fromEntries(
    Object.keys(fields).map((k) => [k, specialFields[k] ?? { type: "string" }]),
  ),
};
export const instructions = [
  "Give a health analysis in under 180 words. Return only one JSON object matching the following field guide. Use plain English strings with no Markdown. Replace each description with your response.",
  "Consider unusual rate, beat spacing and, only if shown, repeatable waveform features. Include up to three distinct evidence-backed concerns in order of importance. Use an empty array if none can be substantiated. A potentially_abnormal assessment requires at least one concern. Do not invent concerns, apply a resting range without context, diagnose a disease or count technical limitations as health concerns. Explain limitations in qualityNote. Tailor nextStep to any concern or uncertainty.",
  JSON.stringify(fields),
].join("\n");

export function reportFormat(provider) {
  switch (provider) {
    case "OpenAI":
      return {
        response_format: {
          type: "json_schema",
          json_schema: { name: "ecg_review", strict: true, schema },
        },
      };
    case "Anthropic":
      return { output_config: { format: { type: "json_schema", schema } } };
    case "Gemini":
      return {
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: schema,
        },
      };
    case "DeepSeek":
      return { response_format: { type: "json_object" } };
    default:
      throw Error("Unknown provider.");
  }
}

// These are conservative display limits for this experimental viewer.
export function reviewLimit(info, hasStrip) {
  if (!hasStrip)
    return "Only timing statistics were available. The ECG waveform could not be assessed.";
  if (info.earlyStop || info.durationSeconds < 30)
    return "The recording ended early or covers less than 30 seconds.";
  if (!info.estimatedBPM || !info.detectedIntervalsMs?.length)
    return "Too few reliable beats were detected to assess the pattern.";
  if (info.percentOver20000CountsByChannel?.some((n) => n > 0))
    return "High sensor counts may obscure parts of the recording.";
  return "";
}

export function parseReview(input, info, hasStrip = false) {
  const invalid = Error(
    "The model returned an incomplete or invalid review. Try again or choose a model with JSON support.",
  );
  let data;
  try {
    data = JSON.parse(
      input.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"),
    );
  } catch {
    throw invalid;
  }
  if (
    !data ||
    !levels.includes(data.quality) ||
    typeof data.assessment !== "string" ||
    !Object.hasOwn(labels, data.assessment) ||
    !Array.isArray(data.concerns) ||
    data.concerns.length > 3
  )
    throw invalid;
  function clean(s, max = 1200) {
    if (typeof s !== "string" || !s.trim() || s.length > max) throw invalid;
    return s.trim();
  }
  const report = {};
  for (const key of schema.required) {
    if (key !== "concerns") report[key] = clean(data[key]);
  }
  report.concerns = data.concerns.map((item) => ({
    title: clean(item?.title, 150),
    evidence: clean(item?.evidence, 600),
  }));
  if (info.estimatedBPM == null) report.quality = "unclear";
  const flagged = report.concerns.length > 0;
  const limit =
    reviewLimit(info, hasStrip) ||
    (report.quality !== "usable"
      ? "Signal quality limits interpretation."
      : "");
  if (report.assessment === "potentially_abnormal" && !flagged) throw invalid;
  if (
    report.quality === "unclear" ||
    (report.assessment === "normal_appearing" && (limit || flagged))
  ) {
    report.assessment = "inconclusive";
    report.headline = limit || "The observations need further review.";
  }
  if (limit && report.headline !== limit) report.limit = limit;
  report.scope =
    (info.sample ? "Demo · " : "") +
    (hasStrip ? "Full ECG and timing" : "Timing only");
  report.concernSummary = flagged
    ? ""
    : report.assessment === "normal_appearing"
      ? "No specific concerns flagged in this recording. An ECG can miss problems."
      : "There isn’t enough evidence to rule concerns in or out.";
  const text = [
    report.scope + " · " + labels[report.assessment],
    report.headline,
    report.limit,
    flagged
      ? "Concerns to discuss\n" +
        report.concerns
          .map((c) => "- " + c.title + " — " + c.evidence)
          .join("\n")
      : report.concernSummary,
    "Timing signal (" + report.quality + "). " + report.qualityNote,
    report.observations,
    report.significance,
    report.nextStep,
    report.question,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { report, text };
}
