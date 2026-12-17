import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { loadKeys, saveKeyChanges } from "./remember.js";
import { createRoot } from "react-dom/client";
import {
  Activity,
  MessageCircle,
  Cloud,
  UserRound,
  ChevronDown,
  History,
  Settings,
  Upload,
  Bluetooth,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  X,
  CircleDot,
  ShieldCheck,
  Trash2,
  Download,
  Info,
  LockKeyhole,
  HeartPulse,
  ArrowUpRight,
  Eye,
  EyeOff,
  LoaderCircle,
  FileSpreadsheet,
  Image,
  Check,
} from "lucide-react";
import "@fontsource-variable/inter/wght.css";
import Graph, { IconButton, Segmented, clock } from "./Graph.jsx";
import { hz, parseCSV, synthetic, lengthOf, csvFor, stats } from "./signal.js";
import { store } from "./storage.js";
import { listenForWake } from "./autoRecord.js";
import { capture, pairDevice } from "./device.js";
import {
  analyze,
  providers,
  summary,
  strip,
  supportsStrip,
  waveform,
  testProvider,
} from "./ai.js";
import { Profiles, Connect } from "./Account.jsx";
import { firstProfile } from "./vault.js";
import PadGuide, { PhoneStep } from "./PadGuide.jsx";
import Chat from "./Chat.jsx";
import { appendMessage, messagesOf, transcript } from "./conversation.js";
import "./style.css";
const sample = synthetic();
const formatDate = (ts) =>
  new Date(ts).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
function readPrefs(keys) {
  try {
    const { provider, model } = JSON.parse(
      localStorage.getItem("pulse-settings"),
    );
    if (Object.hasOwn(providers, provider) && typeof model === "string")
      return { provider, model, key: keys[provider] || "" };
  } catch {}
  return { provider: "OpenAI", model: providers.OpenAI.models[0], key: "" };
}
function Modal({ title, close, children }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <div className="row">
          <h2 id="title">{title}</h2>
          <IconButton name="Close" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Preferences({
  initial,
  savedKeys,
  busy,
  save,
  review,
  account,
  manage,
  paired,
  resume,
}) {
  const [provider, setProvider] = useState(initial.provider);
  const [show, toggle] = useState(false);
  const [drafts, setDrafts] = useState(() => {
    const isPreset = providers[initial.provider].models.includes(initial.model);
    return {
      [initial.provider]: {
        preset: isPreset ? initial.model : "",
        custom: isPreset ? "" : initial.model,
        key: initial.key,
        remember: !!savedKeys[initial.provider],
      },
    };
  });
  const { models } = providers[provider];
  const draft = drafts[provider] ?? {
    preset: models[0],
    custom: "",
    key: savedKeys[provider] || "",
    remember: !!savedKeys[provider],
  };
  const [error, setError] = useState("");
  const { preset, custom, key } = draft;
  const model = preset || custom.trim();
  // Each provider has its own opt-in, including edits made before switching.
  const keyChanges = Object.entries(drafts)
    .map(([name, entry]) => [name, entry.remember ? entry.key.trim() : ""])
    .filter(([name, value]) => value !== (savedKeys[name] || ""));
  const toSave = keyChanges.filter(([, value]) => value).map(([name]) => name);
  const toForget = keyChanges
    .filter(([, value]) => !value)
    .map(([name]) => name);
  const incomplete = Object.entries(drafts).find(
    ([, entry]) => entry.remember && !entry.key.trim(),
  );
  const [test, setTest] = useState(null);
  const activeTest = useRef(null);
  function resetTest() {
    setError("");
    activeTest.current?.abort();
    activeTest.current = null;
    setTest(null);
  }
  useEffect(() => () => activeTest.current?.abort(), []);
  async function runTest() {
    if (activeTest.current || !model || !key.trim()) return;
    const ctrl = new AbortController();
    activeTest.current = ctrl;
    setTest({ state: "pending", text: "Waiting for " + provider + "…" });
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      await testProvider({ provider, model, key: key.trim() }, ctrl.signal);
      if (activeTest.current === ctrl)
        setTest({
          state: "success",
          text: provider + " responded successfully.",
        });
    } catch (err) {
      if (activeTest.current === ctrl)
        setTest({
          state: "error",
          text: ctrl.signal.aborted
            ? "Test timed out. Try again."
            : err.message,
        });
    } finally {
      clearTimeout(timer);
      if (activeTest.current === ctrl) activeTest.current = null;
    }
  }
  function change(fields) {
    resetTest();
    setDrafts((prev) => ({ ...prev, [provider]: { ...draft, ...fields } }));
  }
  return (
    <form
      inert={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (incomplete) {
          resetTest();
          toggle(false);
          setProvider(incomplete[0]);
          setError(
            "Enter your " +
              incomplete[0] +
              " key or uncheck Remember before saving.",
          );
          return;
        }
        try {
          await save({ provider, model, key: key.trim() }, keyChanges);
        } catch {
          setError(
            "Couldn’t update saved keys. No changes were saved. Check browser storage permissions and try again.",
          );
        }
      }}
    >
      {!review && (
        <button type="button" className="row config" onClick={manage}>
          {paired ? <Cloud /> : <UserRound />}
          {account
            ? "Manage profiles and lock account"
            : paired
              ? "Profiles and cloud storage"
              : "Profiles and pairing"}
          <ChevronRight />
        </button>
      )}
      <p>
        Choose a provider for analysis and follow-up questions. You’ll see
        what’s shared before you send.
      </p>
      <label>
        AI provider
        <select
          value={provider}
          onChange={(e) => {
            resetTest();
            setProvider(e.target.value);
            toggle(false);
          }}
        >
          {Object.keys(providers).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Model ID
        <select
          value={preset}
          onChange={(e) => change({ preset: e.target.value })}
        >
          {models.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
          <option value="">Other</option>
        </select>
      </label>
      {!preset && (
        <label>
          Custom model ID
          <input
            required
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={150}
            placeholder="Enter the exact model ID"
            value={custom}
            onChange={(e) => change({ custom: e.target.value })}
          />
        </label>
      )}
      <small>
        {provider === "DeepSeek"
          ? supportsStrip({ provider, model })
            ? "Flash can review the full six-lead waveform and timing statistics."
            : "Statistics only. Choose deepseek-flash for waveform review."
          : "Choose a model with image input for waveform review."}
      </small>
      <label htmlFor="provider-key">API key</label>
      <div className="keyRow">
        <div className="field">
          <input
            id="provider-key"
            required={review}
            type={show ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder={"Enter your " + provider + " key"}
            value={key}
            onChange={(e) => change({ key: e.target.value })}
          />
          <IconButton
            type="button"
            name={show ? "Hide key" : "Show key"}
            onClick={() => toggle(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </IconButton>
        </div>
        <button
          type="button"
          aria-label="Test"
          className="btn plain"
          disabled={!key.trim() || !model || test?.state === "pending"}
          onClick={runTest}
          aria-describedby="test-result"
        >
          {test?.state === "pending" ? (
            <LoaderCircle className="spin" />
          ) : (
            "Test"
          )}
        </button>
      </div>
      <small
        id="test-result"
        role="status"
        className={"testResult " + (test?.state || "")}
      >
        {test?.state === "success" && <Check />}
        {test?.text ||
          "Test sends a small request without ECG data. API charges may apply."}
      </small>
      <label className="rememberKey">
        <input
          type="checkbox"
          checked={draft.remember}
          aria-describedby="remember-hint"
          onChange={(e) => {
            const remember = e.target.checked;
            setError("");
            setDrafts((prev) => ({
              ...prev,
              [provider]: { ...draft, remember },
            }));
          }}
        />
        Remember API key in this browser
      </label>
      <small id="remember-hint">
        {draft.remember
          ? `Remembering a key applies only to ${provider}. Anyone using this browser profile can use the key, even when Pulse is locked.`
          : Object.hasOwn(savedKeys, provider)
            ? `Saving removes the stored ${provider} key. Reload to clear it from this tab.`
            : "The key clears on reload. Use a restricted key on a trusted device."}
      </small>
      {keyChanges.some(([name]) => name !== provider) && (
        <small className="keyChanges">
          {toSave.length > 0 && <span>Keys to save · {toSave.join(", ")}</span>}
          {toForget.length > 0 && (
            <span>Keys to forget · {toForget.join(", ")}</span>
          )}
        </small>
      )}
      {error && (
        <small className="testResult error" role="alert">
          {error}
        </small>
      )}
      <div className="notice">
        <LockKeyhole />
        {account
          ? "Recordings and reviews are encrypted in your cloud account."
          : "Recordings and reviews are stored in this browser."}{" "}
        Only requests you send go to the provider. It may retain them and bill
        your account.
      </div>
      <button
        disabled={
          busy || !model.trim() || ((review || draft.remember) && !key.trim())
        }
        className="btn dark full"
      >
        {resume
          ? "Return to chat"
          : review
            ? "Preview request"
            : "Save settings"}
      </button>
    </form>
  );
}
function WaveformPreview({ series }) {
  const [index, select] = useState(0);
  const { start, end } = series.ranges[index];
  const total = series.ranges.length;
  const time = (n) => Number((n / hz).toFixed(3));
  const range = time(start) + "–" + time(end) + " s";
  let url;
  try {
    url = series.image(index);
  } catch {
    return (
      <p role="alert">Couldn’t render the waveform. Try reloading the page.</p>
    );
  }
  return (
    <section className="waveformPreview" aria-label="Full waveform preview">
      <div className="row">
        <IconButton
          name="Previous strip"
          disabled={!index}
          onClick={() => select(index - 1)}
        >
          <ChevronLeft />
        </IconButton>
        <div aria-live="polite">
          <strong>{range}</strong>
          <span>
            Strip {index + 1} of {total}
          </span>
        </div>
        <IconButton
          name="Next strip"
          disabled={index === total - 1}
          onClick={() => select(index + 1)}
        >
          <ChevronRight />
        </IconButton>
      </div>
      <img
        className="strip"
        src={url}
        alt={"Six leads from " + time(start) + " to " + time(end) + " seconds"}
      />
      {total > 1 && (
        <input
          type="range"
          min={1}
          max={total}
          value={index + 1}
          aria-label="Preview strip"
          aria-valuetext={range}
          onChange={(e) => select(Number(e.target.value) - 1)}
        />
      )}
    </section>
  );
}
function Review({ record, settings, configure, done, close }) {
  const { provider, model } = settings;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const controller = useRef();
  useEffect(() => () => controller.current?.abort(), []);
  const series = useMemo(
    () => (supportsStrip({ provider, model }) ? waveform(record) : null),
    [provider, model, record],
  );
  const pages = series?.ranges.length || 0;
  const info = useMemo(() => summary(record), [record]);
  async function send() {
    setBusy(true);
    setError("");
    const ctrl = (controller.current = new AbortController());
    const timer = setTimeout(() => ctrl.abort("timeout"), 180000);
    try {
      const result = await analyze(settings, info, series, ctrl.signal);
      if (!ctrl.signal.aborted)
        done({ ...result, provider, model, waveformPages: pages });
    } catch (e) {
      if (ctrl.signal.reason === "timeout")
        setError("Request timed out. Please try again.");
      else if (!ctrl.signal.aborted) setError(e.message);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  return (
    <>
      <button disabled={busy} className="row config" onClick={configure}>
        <Settings />
        {provider} · {model}
        <ChevronRight />
      </button>
      <p>
        {record.source === "Sample" ? "This is a simulated recording. " : ""}
        {pages ? (
          <>
            Send the <b>full {info.durationSeconds} s ECG</b> ({pages} six-lead{" "}
            {pages === 1 ? "image" : "images"}) and timing statistics to{" "}
            {provider}?
          </>
        ) : (
          <>
            Send timing and signal statistics for the whole recording to{" "}
            {provider}? No waveform will be sent.
          </>
        )}
      </p>
      {series && <WaveformPreview series={series} />}
      <details>
        <summary>Preview statistics</summary>
        <pre>{JSON.stringify(info, null, 2)}</pre>
      </details>
      <p className="fine">
        No device ID, recording date or chat history is included. Pulse saves
        the review with this ECG. The provider may retain health data and charge
        for {pages ? "all images" : "the request"}. AI can make mistakes. Never
        rely on it for urgent decisions.
      </p>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="btn dark full" onClick={send}>
        {busy ? (
          <>
            <LoaderCircle className="spin" />
            Reviewing…
          </>
        ) : (
          <>
            <Sparkles />
            Send to {provider}
          </>
        )}
      </button>
      {busy && (
        <button className="btn full" onClick={close}>
          Stop waiting
        </button>
      )}
    </>
  );
}
function Guide({
  begin,
  seconds,
  setSeconds,
  importFile,
  person,
  account,
  paired,
}) {
  const supported = !!navigator.bluetooth && isSecureContext;
  return (
    <>
      <PadGuide />
      {supported ? (
        <>
          <div className="notice">
            <UserRound />
            Recording for {person.name} ·{" "}
            {account ? "Cloud account" : "This browser"}
          </div>
          <ol className="pairSteps">
            <PhoneStep />
            <li>
              <b>Hold both silver pads.</b> Sit down, face the logo toward you
              and rest two fingers from each hand on its pad. For six leads,
              touch the bottom electrode to your bare left knee or inner left
              ankle.
            </li>
            <li>
              {paired
                ? "Pulse will reconnect to " + paired.device.name + "."
                : "Choose your device in the Bluetooth picker."}{" "}
              Hold still through the 3-second countdown and keep the tab open
              until recording ends. The countdown samples are discarded.
            </li>
          </ol>
          <p className="fine">
            Pairing here may require re-pairing with your phone. This
            experimental reader can’t diagnose conditions or detect emergencies.
          </p>
          <Segmented
            options={[
              [30, "30 sec"],
              [60, "60 sec"],
              [120, "2 min"],
            ]}
            value={seconds}
            change={setSeconds}
          />
          <button className="btn primary full" onClick={() => begin()}>
            <Bluetooth />
            Connect and record
          </button>
        </>
      ) : (
        <>
          <h3>Bluetooth is unavailable here</h3>
          <p>
            Use Chrome on a Mac or Android over HTTPS or localhost. On iPhone or
            iPad, import a CSV to replay and review a recording.
          </p>
          <button className="btn dark full" onClick={importFile}>
            <Upload />
            Import CSV
          </button>
        </>
      )}
    </>
  );
}
function Waves() {
  return (
    <svg
      className="waves"
      preserveAspectRatio="none"
      viewBox="0 0 360 98"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ink">
          <stop stopColor="#f070a6" />
          <stop offset=".4" stopColor="#b877f6" />
          <stop offset=".75" stopColor="#7762fa" />
          <stop offset="1" stopColor="#85b7ff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 32 }, (_, i) => (
        <path
          key={i}
          fill="none"
          stroke="url(#ink)"
          strokeOpacity={0.38 + i * 0.009}
          strokeWidth=".85"
          d={`M-4 ${38 + i * 0.96} C64 ${-12 + i * 2.12} 84 ${126 - i * 2.94} 159 ${55 - i * 0.63} S253 ${-9 + i * 4.1} 296 ${35 + i * 0.93} Q332 ${68 - i * 0.78} 364 ${29 + i * 0.81}`}
        />
      ))}
    </svg>
  );
}
function Pairing({ paired, account, forget, setBusy, done, arm }) {
  const [stage, setStage] = useState(""),
    [error, setError] = useState("");
  async function start() {
    setBusy(true);
    setStage("Select your Kardia…");
    setError("");
    try {
      done(await pairDevice(setStage));
    } catch (err) {
      setError(
        err.name === "NotFoundError"
          ? "No device selected. Wake the recorder and try again."
          : err.message,
      );
    } finally {
      setStage("");
      setBusy(false);
    }
  }
  return (
    <>
      {paired ? (
        <img
          className="guideArt"
          src="./device.svg"
          alt="KardiaMobile 6L Max"
        />
      ) : (
        <PadGuide />
      )}
      {paired ? (
        <>
          <h3>{paired.device.name}</h3>
          <dl>
            {[
              ["Manufacturer", paired.manufacturer],
              ["Model", paired.model],
              ["Hardware", paired.hardware],
              ["Firmware", paired.firmware],
              ["Battery", paired.battery != null ? paired.battery + "%" : null],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div className="row" key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          <p className="fine">
            Turn on Auto-record in Monitor to start a countdown when this Kardia
            wakes. The browser keeps the hardware serial private.
          </p>
          <button className="btn dark full" onClick={() => done(paired, true)}>
            <Cloud />
            {account ? "Manage profiles" : "Cloud account"}
          </button>
          {!account && (
            <button className="btn plain full" onClick={forget}>
              Clear pairing in Pulse
            </button>
          )}
        </>
      ) : navigator.bluetooth && isSecureContext ? (
        <>
          <ol className="pairSteps">
            <PhoneStep />
            <li>
              <b>Wake the recorder.</b> Place two fingers from your left hand on
              the left pad and two from your right hand on the right pad. Press
              lightly and keep holding.
            </li>
            <li>
              <b>Choose Kardia.</b> Select the name starting with{" "}
              <strong>K6LMax</strong> or <strong>Kardia6L</strong> in the
              Bluetooth picker. Approve pairing if asked. Hold until the device
              details appear.
            </li>
          </ol>
          <p className="fine">
            {arm
              ? "Keep holding after pairing. Pulse will listen for your Kardia and start the three-second countdown. You can turn off Auto-record on Monitor."
              : "Pairing alone doesn’t record. If you enabled Auto-record for this recorder, it resumes when you return to Monitor."}
          </p>
          {error && <p role="alert">{error}</p>}
          <button className="btn dark full" disabled={!!stage} onClick={start}>
            {stage ? <LoaderCircle className="spin" /> : <Bluetooth />}
            {stage || "Choose Kardia"}
          </button>
        </>
      ) : (
        <p>
          Bluetooth pairing is unavailable here. Use Chrome on a Mac or Android
          device. You can still import and review local CSV files.
        </p>
      )}
    </>
  );
}
function AutoRecord({
  enabled,
  paired,
  status,
  live,
  person,
  change,
  disabled,
}) {
  const listening = enabled && !live && status === "listening";
  return (
    <div className={"autoRecord" + (enabled ? " enabled" : "")}>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Auto-record"
        aria-describedby="auto-status"
        disabled={disabled}
        onClick={change}
      >
        <span className="autoSwitch" aria-hidden="true" />
        Auto-record
      </button>
      <span id="auto-status" role="status">
        {live ? (
          live.count ? (
            "Recording for " + person
          ) : (
            "Hold still · " + person
          )
        ) : !enabled ? (
          paired ? (
            "Start a countdown when your Kardia wakes."
          ) : (
            "Pair to start hands-free."
          )
        ) : status === "release" ? (
          "Lift your fingers and wait for Listening."
        ) : listening ? (
          <>
            <i />
            Listening · Hold both pads · {person}
          </>
        ) : (
          "Paused · Return to Monitor to resume."
        )}
      </span>
    </div>
  );
}
function Side({ live, open, record, startReview, paired, blocked, account }) {
  const thread = messagesOf(record);
  return (
    <aside className={record.id !== "demo" && !live ? "recorded" : ""}>
      <section className="card device">
        <div className="row">
          <h3>Device</h3>
          <span className={"state" + (live || paired ? " online" : "")}>
            <i />
            {live
              ? live.count || live.countIn
                ? "Connected"
                : "Connecting"
              : paired
                ? "Paired"
                : "Not paired"}
          </span>
        </div>
        <img src="./device.svg" alt="" className="product" />
        <h4>{paired?.device.name || "KardiaMobile 6L Max"}</h4>
        <button
          className="guide"
          disabled={!!live || blocked}
          onClick={() => open("pair")}
        >
          {paired
            ? paired.battery != null
              ? "Battery " + paired.battery + "% · Details"
              : "Device details"
            : "How to pair"}
          <ChevronRight />
        </button>
        <button
          className="btn plain full deviceAction"
          disabled={!!live || blocked}
          onClick={() => open(account ? "profiles" : paired ? "cloud" : "pair")}
        >
          {paired ? <Cloud /> : <Bluetooth />}
          {account
            ? "Manage profiles"
            : paired
              ? "Cloud account"
              : "Pair Kardia"}
        </button>
      </section>
      <section className="card ai">
        <h3>
          <Sparkles />
          {thread.length ? "Health chat" : "Health analysis"}
        </h3>
        {thread.length > 0 && !live ? (
          <p className="snippet">{thread.at(-1).text}</p>
        ) : (
          <p>
            Explore your heart rate, beat timing and what they may mean for your
            health.
          </p>
        )}
        <Waves />
        <button className="btn dark" disabled={!!live} onClick={startReview}>
          {thread.length ? "Open chat" : "Analyze recording"}
          <ArrowUpRight />
        </button>
      </section>
    </aside>
  );
}
function HistoryList({ records, select, remove, chat }) {
  return (
    <section className="card list">
      {!records.length && (
        <div className="empty">
          <HeartPulse />
          <h3>No saved recordings yet</h3>
          <p>Record a new ECG or import a CSV for this profile.</p>
        </div>
      )}
      {[...records, sample].map((rec) => (
        <div className="item" key={rec.id}>
          <button onClick={() => select(rec)}>
            <Activity />
            <div>
              <b>{rec.date ? formatDate(rec.date) : "Sample recording"}</b>
              <small>
                {rec.source === "Import"
                  ? "Imported"
                  : rec.source === "Sample"
                    ? "Simulated data"
                    : "KardiaMobile"}{" "}
                · {clock(lengthOf(rec))} {rec.partial ? " · Partial" : ""}{" "}
                {messagesOf(rec).length
                  ? " · " +
                    messagesOf(rec).length +
                    " AI chat " +
                    (messagesOf(rec).length === 1 ? "message" : "messages")
                  : ""}
              </small>
            </div>
            <ChevronRight />
          </button>
          {messagesOf(rec).length > 0 && (
            <button
              className="historyChat"
              aria-label="Open saved chat"
              title="Open saved chat"
              onClick={() => chat(rec)}
            >
              <MessageCircle />
              <span>Chat</span>
            </button>
          )}
          {rec.id !== "demo" && (
            <IconButton name="Delete recording" onClick={() => remove(rec)}>
              <Trash2 />
            </IconButton>
          )}
        </div>
      ))}
    </section>
  );
}
function download(url, name) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "pulse-" + name;
  link.click();
  if (url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function Details({ record }) {
  const { bpm, rails, intervals } = stats(record.raw);
  return (
    <>
      <p>
        {record.source === "Sample"
          ? "Simulated recording"
          : formatDate(record.date)}{" "}
        · {lengthOf(record).toFixed(2)} seconds{" "}
        {record.partial ? " · Partial capture" : ""}
      </p>
      <dl>
        {[
          ["Estimated heart rate", bpm ? bpm + " bpm" : "Unavailable"],
          ["Detected intervals", intervals.length],
          ["Sample pairs", record.raw[0].length.toLocaleString()],
          ["Sample rate", "300 Hz"],
          ["High counts · I / II", rails.join("% / ") + "%"],
        ].map(([k, v]) => (
          <div className="row" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="fine">
        High counts exceed ±20,000 and may indicate poor contact. The
        experimental rate estimate uses median peak spacing in lead I. Noise and
        missed peaks can distort it.
      </p>
      <p className="fine">
        I and II are measured. The other leads are calculated. Scale and
        polarity are unverified. The display can clip peaks. Export CSV for the
        original samples.
      </p>
    </>
  );
}
function localProfiles() {
  try {
    const saved = JSON.parse(localStorage.getItem("pulse-profiles"));
    if (Array.isArray(saved) && saved.length) return saved;
  } catch {}
  return [firstProfile()];
}
function App({ initialKeys }) {
  const [savedKeys, setSavedKeys] = useState(initialKeys);
  const [paired, setPaired] = useState(null);
  const [auto, setAuto] = useState(false),
    [listener, setListener] = useState("paused");
  const gate = useRef({ release: false });
  function setAutoMode(enabled, device = paired?.device) {
    gate.current.release = false;
    setAuto(enabled);
    if (device) {
      try {
        const key = "pulse-auto-record:" + device.id;
        if (enabled) localStorage.setItem(key, "on");
        else localStorage.removeItem(key);
      } catch {
        /* Session-only preference if storage is unavailable. */
      }
    }
  }
  function rememberPair(info, arm = false) {
    if (!paired || paired.device.id !== info.device.id) {
      let enabled = arm;
      try {
        enabled ||=
          localStorage.getItem("pulse-auto-record:" + info.device.id) === "on";
      } catch {}
      setAutoMode(enabled, info.device);
    }
    setPaired(info);
  }
  const [account, setAccount] = useState(null),
    [people, setPeople] = useState(localProfiles),
    [current, setCurrent] = useState("main");
  const [saving, setSaving] = useState(false),
    [failed, setFailed] = useState(null),
    [busy, setBusy] = useState(false);
  const person = people.find((p) => p.id === current) || people[0];
  const blocked = saving || !!failed || busy;

  const [record, setRecord] = useState(sample),
    [records, setRecords] = useState([]),
    [history, setHistory] = useState(false);
  const [settings, setSettings] = useState(() => readPrefs(initialKeys)),
    [seconds, setSeconds] = useState(30);
  const [modal, open] = useState(""),
    [live, setLive] = useState(null),
    [stage, setStage] = useState(""),
    [message, notify] = useState(""),
    [deleting, remove] = useState(null);
  const position = useRef(9.43),
    offset = useRef(0),
    file = useRef(),
    stop = useRef(),
    wake = useRef();
  const close = () => {
    if (!busy) open("");
  };
  function switchTo(id) {
    setCurrent(id);
    position.current = 9.43;
    setRecord(sample);
    remove(null);
    notify("");
    open("");
  }
  function loadCloud(vault, data, id = "main") {
    setAccount(vault);
    setPeople(data.people);
    setRecords(data.records);
    switchTo(id);
  }
  async function updateProfiles(next, id) {
    if (account) await account.profiles(next);
    else localStorage.setItem("pulse-profiles", JSON.stringify(next));
    setPeople(next);
    switchTo(id);
  }
  async function persist(rec) {
    setSaving(true);
    try {
      if (account) await account.put(rec);
      else await store("put", rec);
      setFailed(null);
      return true;
    } catch (err) {
      setFailed({
        rec,
        error: account ? err.message : "Browser storage is unavailable.",
      });
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    if (account) return;
    let ignore = false;
    store("getAll")
      .then((rows) => {
        if (!ignore) setRecords(rows.sort((a, b) => b.date - a.date));
      })
      .catch(() =>
        notify(
          "Local history is unavailable. Export your recordings before closing.",
        ),
      );
    return () => {
      ignore = true;
    };
  }, [account]);
  useEffect(() => {
    if (!live && !blocked) return;
    const leave = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [live, blocked]);
  function save(rec) {
    setRecord(rec);
    if (rec.id === "demo") return;
    setRecords((prev) =>
      [rec, ...prev.filter((r) => r.id !== rec.id)].sort(
        (a, b) => b.date - a.date,
      ),
    );
    return persist(rec);
  }
  function select(rec) {
    position.current = rec.id === "demo" ? 9.43 : lengthOf(rec);
    setRecord(rec);
    setHistory(false);
    close();
    notify("");
    window.scrollTo(0, 0);
  }
  function add(rec) {
    const item = { ...rec, profile: person.id, id: crypto.randomUUID() };
    select(item);
    save(item);
  }
  async function importData(e) {
    const input = e.target.files[0];
    e.target.value = "";
    if (!input) return;
    setBusy(true);
    try {
      if (input.size > 14000000)
        throw Error("File too large. Choose a CSV up to 14 MB.");
      const raw = parseCSV(await input.text());
      add({ source: "Import", date: Date.now(), raw });
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }
  const importFile = () => {
    close();
    file.current.click();
  };
  const onWake = useRef();
  useLayoutEffect(() => {
    onWake.current = (server) => begin(server, true);
  });
  const armed = auto && paired && !live && !history && !modal && !blocked;
  useLayoutEffect(() => {
    if (!armed) return;
    let cancel;
    function listen() {
      if (document.hidden) {
        cancel?.();
        cancel = null;
        setListener("paused");
        return;
      }
      if (cancel) return;
      cancel = listenForWake(paired.device, gate.current, {
        onStatus: setListener,
        onError: (message) => {
          setAutoMode(false, paired.device);
          notify(message);
        },
        onReady: (server) => {
          if (document.hidden) {
            server?.disconnect();
            return;
          }
          onWake.current(server);
        },
      });
    }
    document.addEventListener("visibilitychange", listen);
    listen();
    return () => {
      document.removeEventListener("visibilitychange", listen);
      cancel?.();
    };
  }, [armed, paired?.device]);
  useEffect(() => {
    if (!live?.automatic) return;
    function pause() {
      if (document.hidden && !live.count) stop.current?.();
    }
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, [live]);
  function begin(connectedServer = null, automatic = false) {
    close();
    setHistory(false);
    notify("");
    const session = {
      target: seconds,
      count: 0,
      stage: "Connecting",
      automatic,
    };
    setLive(session);
    window.scrollTo(0, 0);
    let ended = false;
    navigator.wakeLock
      ?.request("screen")
      .then((lock) => {
        if (ended) lock.release();
        else wake.current = lock;
      })
      .catch(() => {});
    stop.current = capture(seconds, {
      paired,
      connectedServer,
      onPaired: (info) => rememberPair(info),
      onStage: (s) => {
        session.stage = s;
        setStage(s);
      },
      onCountIn: (digit) => {
        session.countIn = digit;
        session.stage = "Hold still";
        setStage("Starting in " + digit + "…");
      },
      onData: (raw, count) => {
        if (!session.count) {
          session.countIn = 0;
          session.origin = performance.now();
          setStage("Recording");
        }
        session.raw = raw;
        session.count = count;
      },
      onDone: (rec, msg) => {
        ended = true;
        gate.current.release = true;
        wake.current?.release();
        wake.current = null;
        setLive(null);
        setStage("");
        if (rec) {
          add(rec);
          if (!rec.partial) open("complete");
        }
        if (msg) notify(msg + (rec ? " Partial recording kept." : ""));
      },
    });
  }
  function show(which) {
    offset.current = Math.max(
      0,
      Math.min(lengthOf(record) - 6, position.current - 6),
    );
    open(which);
  }
  function startReview() {
    show(
      messagesOf(record).length
        ? "result"
        : settings.key
          ? "review"
          : "configure",
    );
  }
  async function prefs(next, changes) {
    if (changes.length) {
      setBusy(true);
      try {
        await saveKeyChanges(changes);
        const updated = { ...savedKeys };
        for (const [name, value] of changes) {
          if (value) updated[name] = value;
          else delete updated[name];
        }
        setSavedKeys(updated);
      } finally {
        setBusy(false);
      }
    }
    setSettings(next);
    try {
      localStorage.setItem(
        "pulse-settings",
        JSON.stringify({ provider: next.provider, model: next.model }),
      );
    } catch {}
    open(
      modal === "chatSetup" ? "result" : modal === "configure" ? "review" : "",
    );
  }
  const title = {
    pair: paired ? "Device details" : "Pair Kardia",
    arm: "Set up auto-record",
    profiles: "Profiles and storage",
    cloud: "Cloud account",
    complete: "Recording complete",
    guide: "Record an ECG",
    settings: "Settings",
    configure: "Set up AI analysis",
    review: "Review before sending",
    result: "Health chat",
    chatSetup: "Chat settings",
    export: "Export recording",
    details: "Recording details",
    delete: "Delete recording?",
    help: "About Pulse",
  };
  const demo = record.source === "Sample",
    stamp = demo ? "sample" : record.date;
  return (
    <>
      <header>
        <nav className="wrap">
          <button
            className="brand"
            disabled={!!live}
            onClick={() => setHistory(false)}
          >
            <img src="./pulse.svg" alt="" />
            Pulse
          </button>
          <div className="tabs">
            <button
              aria-current={!history ? "page" : undefined}
              onClick={() => setHistory(false)}
            >
              <Activity />
              Monitor
            </button>
            <button
              disabled={!!live}
              aria-current={history ? "page" : undefined}
              onClick={() => setHistory(true)}
            >
              <History />
              History
            </button>
          </div>
          <div className="accountBar">
            <button
              className="profileBtn"
              aria-label={"Profiles · " + person.name}
              disabled={!!live || blocked}
              onClick={() => open("profiles")}
            >
              {account ? <Cloud /> : <UserRound />}
              <span>{person.name}</span>
              <ChevronDown />
            </button>
            <button
              aria-label="Settings"
              className="settings"
              onClick={() => open("settings")}
              disabled={!!live}
            >
              <Settings />
              <span>Settings</span>
            </button>
          </div>
        </nav>
      </header>
      <main className="wrap">
        <div className="headline">
          <div className="title">
            <h1>{history ? "History" : "ECG monitor"}</h1>
            {!history &&
              (live ? (
                <span className="badge red" aria-live="polite">
                  {stage}
                </span>
              ) : demo ? (
                <span className="badge">Sample recording</span>
              ) : (
                <button className="date" onClick={() => open("details")}>
                  {record.source === "Import" ? "Imported " : ""}
                  {formatDate(record.date)}
                  <Info />
                </button>
              ))}
          </div>
          {!live && (
            <fieldset className="actions" disabled={blocked}>
              <button
                aria-label="Import CSV"
                title="Import CSV"
                className="btn plain import"
                onClick={importFile}
              >
                <Upload />
                <span>Import CSV</span>
              </button>
              <div
                className="length"
                role="group"
                aria-label="Recording length"
              >
                <Segmented
                  options={[
                    [30, "30s"],
                    [60, "60s"],
                    [120, "120s"],
                  ]}
                  value={seconds}
                  change={setSeconds}
                />
              </div>
              <button className="btn primary" onClick={() => open("guide")}>
                <CircleDot strokeWidth={2.4} />
                Record ECG
              </button>
            </fieldset>
          )}
        </div>
        {!history &&
          navigator.bluetooth &&
          isSecureContext &&
          (!live || auto) && (
            <AutoRecord
              enabled={auto}
              paired={paired}
              person={person.name}
              live={live}
              disabled={blocked}
              status={armed ? listener : "paused"}
              change={() => {
                if (!paired) {
                  open("arm");
                  return;
                }
                setAutoMode(!auto);
                if (live?.automatic && !live.count) stop.current?.();
              }}
            />
          )}
        <input
          ref={file}
          hidden
          type="file"
          accept=".csv,text/csv"
          onChange={importData}
        />
        {failed && (
          <div className="banner" role="alert">
            Unsaved. {failed.error} Export before leaving.
            <button disabled={saving} onClick={() => persist(failed.rec)}>
              Retry
            </button>
            <button
              disabled={saving}
              onClick={() => {
                setFailed(null);
                notify("Unsaved changes are only in this tab.");
              }}
            >
              Keep in tab
            </button>
          </div>
        )}
        {message && (
          <div role="alert" className="banner">
            {message}
            <IconButton name="Dismiss" onClick={() => notify("")}>
              <X />
            </IconButton>
          </div>
        )}
        {history ? (
          <HistoryList
            records={records.filter(
              (rec) => (rec.profile || "main") === person.id,
            )}
            select={select}
            chat={(rec) => {
              select(rec);
              open("result");
            }}
            remove={(r) => {
              if (blocked) return;
              remove(r);
              open("delete");
            }}
          />
        ) : (
          <div className="layout">
            <Graph
              key={live ? "live" : record.id}
              record={record}
              live={live}
              stop={() => stop.current?.()}
              position={position}
              open={show}
              modal={modal}
            />
            <Side
              {...{
                live,
                open,
                record,
                paired,
                blocked,
                account,
                startReview: () => {
                  if (!blocked) startReview();
                },
              }}
            />
          </div>
        )}
        <footer>
          <button disabled={!!live || blocked} onClick={() => open("profiles")}>
            {account ? <Cloud /> : <ShieldCheck />}
            {saving
              ? "Saving…"
              : failed
                ? "Unsaved changes"
                : account
                  ? "Encrypted cloud · " + person.name
                  : "This browser · " +
                    person.name +
                    (paired ? " · Set up cloud" : "")}
          </button>
          <button onClick={() => open("help")}>
            Experimental · Not for diagnosis <Info />
          </button>
        </footer>
      </main>
      {modal && (
        <Modal key={modal} title={title[modal]} close={close}>
          {(modal === "pair" || modal === "arm") && (
            <Pairing
              arm={modal === "arm"}
              paired={paired}
              account={account}
              setBusy={setBusy}
              forget={() => {
                setAutoMode(false);
                setPaired(null);
                close();
              }}
              done={(info, manage) => {
                rememberPair(info, modal === "arm");
                if (modal === "arm") open("");
                if (manage) open(account ? "profiles" : "cloud");
              }}
            />
          )}
          {modal === "profiles" && (
            <Profiles
              {...{
                account,
                paired,
                pair: () => open("pair"),
                people,
                current,
                switchTo,
                update: updateProfiles,
                connect: () => open("cloud"),
                lock: () => {
                  setRecords([]);
                  setAccount(null);
                  setPeople(localProfiles());
                  switchTo("main");
                  setHistory(false);
                  setSettings(readPrefs(savedKeys));
                },
                refresh: async () =>
                  loadCloud(account, await account.load(), current),
                setBusy,
              }}
            />
          )}
          {modal === "cloud" && paired && (
            <Connect paired={paired} onOpen={loadCloud} setBusy={setBusy} />
          )}
          {modal === "guide" && (
            <Guide
              {...{
                begin,
                seconds,
                setSeconds,
                importFile,
                person,
                account,
                paired,
              }}
            />
          )}
          {["settings", "configure", "chatSetup"].includes(modal) && (
            <Preferences
              paired={paired}
              account={account}
              manage={() => open("profiles")}
              initial={settings}
              savedKeys={savedKeys}
              busy={busy}
              save={prefs}
              review={modal !== "settings"}
              resume={modal === "chatSetup"}
            />
          )}
          {modal === "review" && (
            <Review
              record={record}
              settings={settings}
              close={close}
              configure={() => open("configure")}
              done={(review) => {
                const base =
                  record.id === "demo"
                    ? {
                        ...record,
                        id: crypto.randomUUID(),
                        date: Date.now(),
                        profile: person.id,
                      }
                    : record;
                save(
                  appendMessage(base, {
                    ...review,
                    role: "assistant",
                    kind: "review",
                  }),
                );
                open("result");
              }}
            />
          )}
          {modal === "result" && (
            <Chat
              {...{
                record,
                person,
                settings,
                save,
                account,
                saving,
                failed,
                configure: () => open("chatSetup"),
                another: () => show(settings.key ? "review" : "configure"),
                clear: () => {
                  const { chat, review, ...clean } = record;
                  save(clean);
                  close();
                },
              }}
            />
          )}
          {modal === "complete" && (
            <>
              <div className="notice">
                <Check />
                {clock(lengthOf(record))} recorded ·{" "}
                {record.raw[0].length.toLocaleString()} sample pairs
              </div>
              <p>
                Replay the ECG here or choose an AI provider to review it.
                {account
                  ? "No data has been sent to AI."
                  : "Nothing has been sent."}
              </p>
              <button
                disabled={blocked}
                className="btn dark full"
                onClick={startReview}
              >
                <Sparkles />
                {saving
                  ? "Saving…"
                  : failed
                    ? "Save failed"
                    : "Analyze recording"}
              </button>
              <button className="btn plain full" onClick={close}>
                View recording
              </button>
            </>
          )}
          {modal === "details" && <Details record={record} />}
          {modal === "export" && (
            <>
              <p>
                Keep exports private. They contain sensitive health information.
              </p>
              <button
                className="btn plain full"
                onClick={() =>
                  download(
                    URL.createObjectURL(
                      new Blob([csvFor(record)], { type: "text/csv" }),
                    ),
                    stamp + ".csv",
                  )
                }
              >
                <FileSpreadsheet />
                All six leads · CSV
              </button>
              <button
                className="btn plain full"
                onClick={() =>
                  download(strip(record, offset.current), stamp + ".png")
                }
              >
                <Image />
                Six-lead strip · PNG
              </button>
              <small>
                The strip shows up to six seconds from{" "}
                {offset.current.toFixed(1)} s with baseline drift removed.
              </small>
              {messagesOf(record).length > 0 && (
                <button
                  className="btn plain full"
                  onClick={() =>
                    download(
                      URL.createObjectURL(
                        new Blob([transcript(record)], { type: "text/plain" }),
                      ),
                      stamp + "-chat.txt",
                    )
                  }
                >
                  <Download />
                  Health chat · Text
                </button>
              )}
            </>
          )}
          {modal === "delete" && (
            <>
              <p>
                Remove the recording from {formatDate(deleting.date)} and its
                chat from {account ? "this cloud profile" : "this browser"}?
                This can’t be undone.
              </p>
              <button
                className="btn primary full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (account) await account.drop(deleting.id);
                    else await store("delete", deleting.id);
                    setRecords((old) =>
                      old.filter((r) => r.id !== deleting.id),
                    );
                    if (record.id === deleting.id) {
                      position.current = 9.43;
                      setRecord(sample);
                    }
                  } catch {
                    notify("Could not remove the recording. Try again.");
                  }
                  setBusy(false);
                  open("");
                }}
              >
                Delete recording
              </button>
            </>
          )}
          {modal === "help" && (
            <>
              <p>
                Pulse is an independent, experimental reader for KardiaMobile 6L
                devices. The sample is simulated. Use Chrome on desktop or
                Android for Bluetooth, or import a Swift samples.csv or Pulse
                CSV.
              </p>
              <p>
                Values are uncalibrated. Neither the reader nor AI review is
                validated for medical decisions. If you have chest pain, trouble
                breathing or other emergency symptoms, contact local emergency
                services immediately.
              </p>
              <p>
                Local profiles stay in this browser. When a cloud account is
                unlocked, new readings and chats save encrypted in that account.
                Everyone with its password can access every profile. Export a
                CSV for a backup. You can remove a recording and its chat from
                History.
              </p>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
loadKeys(providers)
  .catch(() => ({}))
  .then((initialKeys) => {
    createRoot(document.getElementById("root")).render(
      <App initialKeys={initialKeys} />,
    );
  });
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./offline.js")
    .catch(() => console.warn("Offline mode is unavailable."));
}
