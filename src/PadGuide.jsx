import React from "react";

function Contact() {
  return (
    <>
      <rect
        x="62"
        y="26"
        width="86"
        height="68"
        rx="8"
        fill="url(#electrode)"
        stroke="#85868a"
      />
      <rect
        x="58"
        y="22"
        width="94"
        height="76"
        rx="12"
        fill="#ff445014"
        stroke="#ed3547"
        strokeWidth="1.7"
        strokeDasharray="4 4"
      />
      <g
        stroke="#895e50"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          fill="#f8d1b7"
          d="M5 166L18 129Q21 118 31 118Q34 99 51 103L81 46C88 33 109 40 103 56L82 109L112 57C121 43 142 53 135 69L113 119C123 114 141 108 154 109C168 110 168 128 156 132L138 140Q129 144 119 158L104 178Z"
        />
        <path
          fill="#fff0df"
          d="M84 54L88 47Q93 42 99 49Q101 51 96 60Q87 60 84 54ZM115 65L119 58Q124 53 131 61Q132 65 127 71Q120 71 115 65Z"
        />
        <path
          fill="none"
          stroke="#b57962"
          strokeWidth="1.3"
          d="M51 103L41 124M31 118L25 133M113 119L103 136M75 76l9 4M106 87l9 4M147 125l11-4"
        />
      </g>
      <path
        fill="none"
        stroke="#ed3547"
        strokeWidth="2.7"
        strokeLinecap="round"
        d="M77 14l-5-6M105 12V4M133 14l5-6"
      />
    </>
  );
}
export default function PadGuide() {
  return (
    <svg
      className="padGuide"
      viewBox="0 0 380 152"
      role="img"
      aria-label="Two fingers from your left hand rest on the left silver pad and two from your right hand rest on the right pad. The logo faces you."
    >
      <defs>
        <linearGradient id="electrode" x2="0" y2="1">
          <stop stopColor="#ebeaec" />
          <stop offset=".48" stopColor="#c7c7cc" />
          <stop offset="1" stopColor="#8a8b90" />
        </linearGradient>
        <linearGradient id="shell" x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#e8e8ed" />
        </linearGradient>
      </defs>
      <rect x="56" y="27" width="268" height="78" rx="14" fill="#aeb1ba" />
      <rect
        x="56"
        y="21"
        width="268"
        height="78"
        rx="14"
        fill="url(#shell)"
        stroke="#a2a4ae"
      />
      <path
        d="M181 69l9-20 9 20"
        fill="none"
        stroke="#73747b"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <Contact />
      <g transform="translate(380 0) scale(-1 1)">
        <Contact />
      </g>
    </svg>
  );
}
export function PhoneStep() {
  return (
    <li>
      <b>Keep Bluetooth on here.</b> If you paired the Kardia with another
      phone, temporarily turn off Bluetooth on that phone and close its Kardia
      app.
    </li>
  );
}
