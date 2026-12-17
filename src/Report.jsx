import React from "react";
import { labels } from "./report.js";
import {
  Heart,
  CircleHelp,
  CircleAlert,
  Activity,
  Timer,
  MessageCircleQuestion,
  ArrowRightCircle,
} from "lucide-react";

function Spacing({ intervals }) {
  if (intervals.length < 2)
    return (
      <div className="spacing">
        <span>Beat spacing</span>
        <strong>Too few intervals</strong>
      </div>
    );
  const min = Math.min(...intervals),
    max = Math.max(...intervals);
  const center = (max + min) / 2,
    span = Math.max(200, max - min);
  const points = intervals.map((ms, i) => [
    2 + (196 * i) / (intervals.length - 1),
    23 - ((ms - center) * 36) / span,
  ]);
  const label =
    intervals.length +
    " detected intervals in order, " +
    min +
    " to " +
    max +
    " milliseconds";
  return (
    <div className="spacing">
      <span>Beat spacing · {intervals.length} intervals</span>
      <strong>{min === max ? min : min + "–" + max} ms</strong>
      <svg
        viewBox="0 0 200 46"
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        <title>{label}</title>
        <path d="M0 23 H200" stroke="#d4c6ef" strokeDasharray="3 3" />
        <polyline
          points={points.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {points.length < 65 &&
          points.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.65" fill="currentColor">
              <title>
                Interval {i + 1} · {intervals[i]} ms
              </title>
            </circle>
          ))}
      </svg>
    </div>
  );
}

function Impression({ report: r }) {
  if (!r.assessment)
    return (
      <>
        <h3>{r.headline}</h3>
        <div className="legacyNotice">
          This review predates the concerns list. Choose <b>Analyze again</b> to
          request an assessment.
        </div>
      </>
    );
  const Icon =
    r.assessment === "normal_appearing"
      ? Activity
      : r.assessment === "potentially_abnormal"
        ? CircleAlert
        : CircleHelp;
  return (
    <section
      className={"impression " + r.assessment}
      aria-label="AI assessment"
    >
      <div className="assessmentTitle">
        <Icon aria-hidden="true" />
        <h3>
          {r.assessment === "normal_appearing" && r.scope?.includes("excerpt")
            ? "Normal-looking excerpt"
            : labels[r.assessment]}
        </h3>
        <span>{r.scope}</span>
      </div>
      <div className="assessmentReason">{r.headline}</div>
      {r.limit && <div className="assessmentLimit">{r.limit}</div>}
      <div className="concerns">
        <strong>
          {r.concerns.length ? "Concerns to discuss" : "Concerns"}
        </strong>
        {r.concerns.length ? (
          <ul>
            {r.concerns.map(({ title, evidence }, index) => (
              <li key={index}>
                <b>{title}</b> {evidence}
              </li>
            ))}
          </ul>
        ) : (
          <span>{r.concernSummary}</span>
        )}
      </div>
    </section>
  );
}
export default function Report({ report: r, metrics: { bpm, intervals } }) {
  const quality = { usable: "Usable", limited: "Limited", unclear: "Unclear" }[
    r.quality
  ];
  return (
    <div className="result report">
      <Impression report={r} />
      <div className="metrics">
        <div className="rateStat">
          <span>
            <Heart fill="currentColor" />
            Estimated rate
          </span>
          <strong>
            {bpm ?? "—"} {bpm && <em>bpm</em>}
          </strong>
          <span>{bpm ? "Lead I estimate" : "Insufficient data"}</span>
        </div>
        <Spacing intervals={intervals} />
        <div className={"quality " + r.quality}>
          <span>Signal for timing · AI</span>
          <strong>
            <i aria-hidden="true">
              <b />
              <b />
              <b />
            </i>
            {quality}
          </strong>
          <div>{r.qualityNote}</div>
        </div>
      </div>
      <div className="findings">
        <div>
          <strong>What stands out</strong>
          {r.observations}
        </div>
        <div>
          <strong>What it could mean</strong>
          {r.significance}
        </div>
      </div>
      <div className="reportAction">
        <ArrowRightCircle />
        <div>
          <strong>Next step</strong> {r.nextStep}
        </div>
      </div>
      <div className="reportAction">
        <MessageCircleQuestion />
        <div>
          <strong>Ask a clinician</strong> {r.question}
        </div>
      </div>
      <small>
        <Timer />
        This experimental AI review can miss problems. Only a clinician can
        diagnose a heart condition.
      </small>
    </div>
  );
}
