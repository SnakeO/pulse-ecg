import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Play,
  Pause,
  Maximize,
  Minimize,
  Heart,
  SlidersHorizontal,
  ChevronDown,
  Download,
  Layers,
  Square,
  Timer,
  Activity,
} from "lucide-react";
import { hz, names, processLeads, stats, lengthOf } from "./signal.js";
import { mountRenderer, rangeFor } from "./renderer.js";

export const clock = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
export function IconButton({ name, children, ...props }) {
  return (
    <button title={name} aria-label={name} className="icon" {...props}>
      {children}
    </button>
  );
}
export function Segmented({ options, value, change }) {
  return (
    <div className="segment">
      {options.map(([id, label]) => (
        <button
          type="button"
          key={id}
          aria-pressed={id === value}
          onClick={() => change(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
const all = [0, 1, 2, 3, 4, 5];
export default function Graph({ record, live, stop, position, open, modal }) {
  const host = useRef(),
    engine = useRef(),
    draw = useRef(),
    lastTick = useRef(0);
  const [expanded, setExpanded] = useState(false),
    [menu, setMenu] = useState(""),
    [speed, setSpeed] = useState(1);
  const [lead, setLead] = useState(-1),
    [gain, setGain] = useState(1),
    [baseline, setBaseline] = useState(true);
  const [win, setWin] = useState(0),
    [width, setWidth] = useState(window.innerWidth);
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(live ? 0 : position.current);
  const total = live ? live.target : lengthOf(record);
  const indices = lead === -1 ? all : [lead];
  const span = Math.min(total, win || (width < 520 ? 3 : width < 760 ? 4 : 6));
  const info = useMemo(
    () => (live ? null : stats(record.raw)),
    [record.raw, live],
  );
  const trace = useMemo(() => {
    const leads = processLeads(record.raw, baseline);
    return { leads, scale: rangeFor(leads) };
  }, [record.raw, baseline]);
  const current = useRef({}),
    status = useRef();
  current.current = {
    span,
    indices,
    gain,
    trace,
    total,
    live,
    playing,
    speed,
    baseline,
  };
  draw.current = (render) => {
    const { span, indices, gain, trace, live, baseline } = current.current;
    let data = trace,
      limit = trace.leads[0].length,
      at = position.current;
    if (live) {
      if (!live.raw) return;
      const count = live.count;
      if (
        !live.frame ||
        live.frame.count !== count ||
        live.frame.baseline !== baseline
      ) {
        // Keep only a short working window on the GPU during capture.
        const start = Math.max(0, count - 14 * hz);
        const leads = processLeads(
          live.raw.map((a) => a.subarray(start, count)),
          baseline,
        );
        const range = rangeFor(leads.map((a) => a.subarray(-5 * hz)));
        const prior = live.frame;
        const scale =
          prior && prior.baseline === baseline && count > hz
            ? prior.scale + (range - prior.scale) * 0.08
            : range;
        live.frame = { leads, scale, count, baseline, start };
      }
      data = live.frame;
      const elapsed =
        (performance.now() - live.origin) / 1000 - 0.5 - (baseline ? 0.325 : 0);
      at = Math.max(0, Math.min(elapsed, count / hz - (baseline ? 0.325 : 0)));
      limit = Math.max(0, Math.floor(at * hz) - data.start);
      at -= data.start / hz;
    }
    const start = Math.max(0, at - span);
    render({ ...data, start, span, indices, gain, limit });
  };
  useLayoutEffect(() => {
    engine.current = mountRenderer(host.current, (r) => draw.current(r));
    const resize = new ResizeObserver(() => setWidth(host.current.clientWidth));
    resize.observe(host.current);
    return () => {
      engine.current.destroy();
      resize.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    draw.current(engine.current.render);
  }, [span, lead, gain, trace, live, baseline, time === total]);
  useEffect(() => {
    if (modal) {
      setPlaying(false);
      setMenu("");
    }
  }, [modal]);
  useEffect(() => {
    if (!live && !playing) return;
    let frame,
      prev = performance.now();
    function tick(now) {
      const state = current.current;
      if (!state.live) {
        position.current = Math.min(
          state.total,
          position.current + (Math.max(0, now - prev) * state.speed) / 1000,
        );
        if (position.current >= state.total) {
          setPlaying(false);
          setTime(state.total);
          return;
        }
      }
      prev = now;
      if (now - lastTick.current > 65) {
        lastTick.current = now;
        setTime(state.live ? state.live.count / hz : position.current);
        if (
          state.live?.raw &&
          (!status.current || now - status.current.t > 1000)
        ) {
          status.current = {
            ...stats(
              state.live.raw.map((a) => a.subarray(0, state.live.count)),
            ),
            t: now,
          };
        }
      }
      draw.current(engine.current.render);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [live, playing]);
  useEffect(() => {
    function outside(e) {
      if (!e.target.closest(".pop")) setMenu("");
    }
    function key(e) {
      if (e.key === "Escape" && !modal) {
        if (menu) setMenu("");
        else setExpanded(false);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [menu, modal]);
  const bpm = live ? status.current?.bpm : info.bpm;
  const toggle = (name) => setMenu(menu === name ? "" : name);
  function seek(v) {
    position.current = v;
    setTime(v);
    draw.current(engine.current.render);
  }
  function play() {
    if (position.current >= total) seek(0);
    setPlaying(!playing);
  }
  const warn = info?.rails.some((v) => v > 2);
  return (
    <section
      className={"card chart" + (expanded ? " enlarged" : "")}
      aria-label="ECG viewer"
    >
      <div className="toolbar">
        <button
          className="rate"
          title="Estimated heart rate and signal details"
          onClick={() => open("details")}
          disabled={!!live}
        >
          <Heart className="heart" fill="currentColor" />
          <strong>{bpm || "–"}</strong> bpm
        </button>
        <span className="sep" />
        <div className="pop">
          <button
            className="select"
            aria-expanded={menu === "leads"}
            onClick={() => toggle("leads")}
          >
            <Layers />
            {lead < 0 ? "6 leads" : names[lead]}
            <ChevronDown />
          </button>
          {menu === "leads" && (
            <div className="popup leads">
              {[-1, ...all].map((i) => (
                <button
                  key={i}
                  aria-pressed={lead === i}
                  onClick={() => {
                    setLead(i);
                    setMenu("");
                  }}
                >
                  {i === -1 ? "All 6 leads" : "Lead " + names[i]}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="duration">
          <Timer />
          {total.toFixed(total % 1 ? 1 : 0)} s
        </span>
        <div className="grow" />
        <div className="pop">
          <IconButton
            name="Display settings"
            aria-expanded={menu === "display"}
            onClick={() => toggle("display")}
          >
            <SlidersHorizontal />
          </IconButton>
          {menu === "display" && (
            <div className="popup display">
              <b>Time window</b>
              <Segmented
                options={[
                  [0, "Auto"],
                  [3, "3 s"],
                  [6, "6 s"],
                  [10, "10 s"],
                ]}
                value={win}
                change={setWin}
              />
              <b>Amplitude</b>
              <Segmented
                options={[
                  [0.5, "½×"],
                  [1, "1×"],
                  [1.5, "1.5×"],
                  [2, "2×"],
                ]}
                value={gain}
                change={setGain}
              />
              <label className="check">
                <input
                  type="checkbox"
                  checked={baseline}
                  onChange={(e) => setBaseline(e.target.checked)}
                />
                Remove baseline drift
              </label>
              <small>
                Relative scale in sensor counts. Display changes leave the raw
                data intact.
              </small>
            </div>
          )}
        </div>
        <IconButton
          name={expanded ? "Exit full view" : "Expand view"}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize /> : <Maximize />}
        </IconButton>
      </div>
      <div className="paper" style={{ "--unit-ratio": 1 / (span * 25) }}>
        <div className="labels">
          {indices.map((i) => (
            <span key={i}>{names[i]}</span>
          ))}
        </div>
        <div
          className="graph"
          role="img"
          aria-label={
            "ECG leads " +
            indices.map((i) => names[i]).join(", ") +
            ", " +
            span +
            " seconds"
          }
          ref={host}
        />
        {!!live?.countIn && (
          <div className="countIn" aria-hidden="true">
            <div className="countRing" key={live.countIn}>
              <svg viewBox="0 0 100 100" fill="none" strokeWidth="4">
                <circle cx="50" cy="50" r="46" stroke="#ffe2e5" />
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  pathLength="1"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeDasharray="1"
                />
              </svg>
              <strong>{live.countIn}</strong>
            </div>
            <b>Hold still</b>
            <span>Recording starts after the countdown</span>
          </div>
        )}
        {!live && time < span && (
          <div
            className="cursor"
            style={{
              left: `calc(var(--gutter) + (100% - var(--gutter)) * ${time / span})`,
            }}
          />
        )}
      </div>
      <div className="transport">
        {live ? (
          <>
            <button className="btn primary stop" onClick={stop}>
              <Square fill="currentColor" />
              Stop
            </button>
            <span className="liveText">
              {live.count ? "Recording" : live.stage}
            </span>
          </>
        ) : (
          <button
            className="play"
            aria-label={playing ? "Pause" : "Play"}
            onClick={play}
          >
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
        )}
        <span className="time">
          {clock(time)} <span>/ {clock(total)}</span>
        </span>
        <input
          aria-label="Playback position"
          type="range"
          min="0"
          max={total}
          step=".001"
          value={time}
          disabled={!!live}
          onChange={(e) => seek(+e.target.value)}
          style={{ "--progress": (100 * time) / total + "%" }}
        />
        {!live && (
          <>
            <button
              className="speed"
              title="Change playback speed"
              onClick={() => setSpeed(speed === 1 ? 2 : speed === 2 ? 0.5 : 1)}
            >
              {speed}×
            </button>
            <span className="sep" />
            <IconButton name="Export recording" onClick={() => open("export")}>
              <Download />
            </IconButton>
          </>
        )}
      </div>
      {warn && (
        <button className="warn" onClick={() => open("details")}>
          <Activity />
          High signal levels in part of this recording. View details
        </button>
      )}
    </section>
  );
}
