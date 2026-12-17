import Report from "./Report.jsx";
import { stats } from "./signal.js";
import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import {
  ArrowUp,
  Cloud,
  Settings,
  Sparkles,
  MessageCircle,
  LoaderCircle,
  RotateCcw,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { supportsStrip, followUp } from "./ai.js";
import { appendMessage, messagesOf, latestReview } from "./conversation.js";

const suggestions = [
  "What does my rate mean?",
  "What should I be concerned about?",
  "What should I ask my doctor?",
];
function Bubble({ message: m, metrics }) {
  const structured = m.kind === "review" && !!m.report;
  const human = m.role === "user";
  return (
    <article
      className={
        human ? "bubble mine" : structured ? "bubble visual" : "bubble"
      }
    >
      <div className="byline">
        {!human && <Sparkles />}
        <b>
          {human
            ? "You"
            : m.kind === "review"
              ? "Health analysis"
              : "Follow-up"}
        </b>
        {!human && (
          <span title={m.model}>
            {m.provider}
            {m.kind === "review"
              ? m.waveformPages
                ? " · Full ECG"
                : m.offset == null
                  ? " · Statistics"
                  : " · Strip at " + m.offset.toFixed(1) + " s"
              : ""}
          </span>
        )}
        {m.at && (
          <time dateTime={new Date(m.at).toISOString()}>
            {new Date(m.at).toLocaleString(undefined, {
              dateStyle: "short",
              timeStyle: "short",
            })}
          </time>
        )}
      </div>
      {structured ? (
        <Report report={m.report} metrics={metrics} />
      ) : (
        <div className="result">
          {m.text.split("\n").map((line, i) => (
            <React.Fragment key={i}>
              {i > 0 && "\n"}
              {!human &&
              /^(what stands out|what it could mean|next steps)[:.]?$/i.test(
                line.trim(),
              ) ? (
                <strong>{line}</strong>
              ) : (
                line
              )}
            </React.Fragment>
          ))}
        </div>
      )}
    </article>
  );
}
export default function Chat({
  record,
  person,
  settings,
  save,
  configure,
  another,
  account,
  saving,
  failed,
  clear,
}) {
  const metrics = React.useMemo(() => stats(record.raw), [record.raw]);
  const messages = messagesOf(record),
    last = messages.at(-1),
    review = latestReview(messages);
  const [draft, write] = useState(""),
    [busy, wait] = useState(false),
    [error, alert] = useState(""),
    [confirm, ask] = useState(false);
  const controller = useRef(),
    log = useRef(),
    input = useRef();
  const pending = last.role === "user",
    locked = saving || busy || failed;
  const withStrip =
    (review.waveformPages || review.offset != null) && supportsStrip(settings);
  useEffect(() => () => controller.current?.abort(), []);
  useLayoutEffect(() => {
    const node = log.current;
    if (!node) return;
    const newest = node.lastElementChild;
    node.scrollTop =
      newest &&
      (last.kind === "review" || newest.offsetHeight > node.clientHeight)
        ? Math.max(0, newest.offsetTop - 14)
        : node.scrollHeight;
  }, [messages.length, busy]);
  async function send() {
    if (
      locked ||
      controller.current ||
      !settings.key ||
      (!pending && !draft.trim())
    )
      return;
    const ctrl = (controller.current = new AbortController());
    const next = pending
      ? record
      : appendMessage(record, { role: "user", text: draft.trim() });
    wait(true);
    write("");
    alert("");
    let timer;
    try {
      if (!pending && !(await save(next))) return;
      if (ctrl.signal.aborted) return;
      timer = setTimeout(() => ctrl.abort("timeout"), 180000);
      const text = await followUp(
        settings,
        next,
        messagesOf(next),
        ctrl.signal,
      );
      if (!ctrl.signal.aborted)
        await save(
          appendMessage(next, {
            role: "assistant",
            text,
            provider: settings.provider,
            model: settings.model,
          }),
        );
    } catch (e) {
      if (!ctrl.signal.aborted) alert(e.message);
      else if (ctrl.signal.reason === "timeout")
        alert("The request timed out. Your question is saved.");
    } finally {
      clearTimeout(timer);
      controller.current = null;
      wait(false);
    }
  }
  const saveLabel = failed
    ? "Unsaved"
    : saving
      ? "Saving…"
      : account
        ? "Encrypted cloud"
        : "Saved locally";
  return (
    <div className="chat">
      <div className="chatMeta">
        <div>
          <b>{person.name}</b> ·{" "}
          {record.source === "Sample"
            ? "Simulated recording"
            : new Date(record.date).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
        </div>
        <span>
          {account ? <Cloud /> : <ShieldCheck />}
          {saveLabel}
        </span>
      </div>
      <div
        ref={log}
        className="thread"
        role="log"
        aria-label="Conversation"
        aria-live="polite"
      >
        {messages.map((m, i) => (
          <Bubble message={m} metrics={metrics} key={i} />
        ))}
        {busy && (
          <div className="waiting">
            <LoaderCircle className="spin" />
            Waiting for {settings.provider}…
          </div>
        )}
      </div>
      <div className="chatTools">
        <button
          onClick={configure}
          disabled={!!locked}
          title="Change provider or API key"
        >
          <Settings />
          {settings.key ? settings.provider : "Add API key"}
        </button>
        <button onClick={another} disabled={!!locked || pending}>
          <RotateCcw />
          Analyze again
        </button>
        <button
          className="erase"
          aria-label="Delete chat"
          title="Delete chat"
          disabled={!!locked}
          onClick={() => ask(true)}
        >
          <Trash2 />
        </button>
      </div>
      {confirm ? (
        <div className="eraseConfirm">
          Delete all messages and keep the ECG?
          <div className="row">
            <button onClick={() => ask(false)}>Cancel</button>
            <button className="btn primary" onClick={clear}>
              Delete chat
            </button>
          </div>
        </div>
      ) : (
        <>
          {failed && (
            <small role="alert">
              Couldn’t save changes. Close the chat to retry or export a copy.
            </small>
          )}
          {error && <small role="alert">{error}</small>}
          {!busy &&
            !pending &&
            !draft &&
            settings.key &&
            messages.length === 1 && (
              <div className="suggestions">
                {suggestions.map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      write(q);
                      input.current?.focus();
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          {!settings.key ? (
            <button className="btn dark resumeChat" onClick={configure}>
              <MessageCircle />
              Set up AI to continue
            </button>
          ) : busy ? (
            <button
              className="btn plain resumeChat"
              onClick={() => controller.current?.abort()}
            >
              Stop waiting
            </button>
          ) : pending ? (
            <div className="pending">
              <button
                disabled={!!locked}
                onClick={() => save({ ...record, chat: messages.slice(0, -1) })}
              >
                Discard question
              </button>
              <button className="btn dark" disabled={!!locked} onClick={send}>
                Retry with {settings.provider}
              </button>
            </div>
          ) : (
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <textarea
                ref={input}
                aria-label="Ask a follow-up"
                placeholder="Ask about this recording…"
                rows={2}
                maxLength={2000}
                value={draft}
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    matchMedia("(pointer:fine)").matches
                  ) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                type="submit"
                aria-label={"Send to " + settings.provider}
                title={"Send to " + settings.provider}
                disabled={!!locked || !draft.trim()}
              >
                <ArrowUp />
              </button>
            </form>
          )}
          {settings.key && (
            <small className="chatScope">
              Sending shares your question, latest review, up to six recent
              exchanges and ECG statistics
              {withStrip
                ? review.waveformPages
                  ? " plus the full ECG (" +
                    review.waveformPages +
                    (review.waveformPages === 1 ? " image)" : " images)")
                  : " plus the original strip"
                : ""}{" "}
              with {settings.provider} ({settings.model}). API charges may
              apply.
            </small>
          )}
          <small className="healthNote">
            AI can be wrong. For current chest pain or trouble breathing, call
            local emergency services now.
          </small>
        </>
      )}
    </div>
  );
}
