import React, { useState } from "react";
import {
  Bluetooth,
  Cloud,
  LockKeyhole,
  Check,
  UserRound,
  UserRoundPlus,
  ChevronRight,
  RefreshCw,
  Pencil,
  HardDrive,
  LoaderCircle,
} from "lucide-react";
import { openAccount } from "./vault.js";
import { Segmented } from "./Graph.jsx";
export function Connect({ paired, onOpen, setBusy }) {
  const [claim, mode] = useState(false),
    [error, alert] = useState(""),
    [busy, wait] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = form.get("password");
    if (claim && password !== form.get("confirm"))
      return alert("Passwords do not match.");
    wait(true);
    setBusy(true);
    alert("");
    try {
      const account = await openAccount({
        paired,
        password,
        claim,
        name: form.get("name"),
      });
      const data = await account.load();
      onOpen(account, data);
    } catch (err) {
      alert(err.message);
    } finally {
      wait(false);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <Segmented
          value={claim}
          change={(v) => {
            mode(v);
            alert("");
          }}
          options={[
            [false, "Unlock"],
            [true, "Claim device"],
          ]}
        />
        <div className="notice">
          <Bluetooth />
          Paired with {paired.device.name}
        </div>
        <p>
          {claim
            ? "Choose a unique password for this recorder. Every profile shares this password. If you already have an account, use Unlock."
            : "Enter your password for this recorder. First time here? Choose Claim device."}
        </p>
        {claim && (
          <label>
            First profile name
            <input
              name="name"
              required
              maxLength={36}
              defaultValue="Me"
              autoComplete="off"
            />
          </label>
        )}
        <label>
          Password
          <input
            type="password"
            name="password"
            required
            minLength={12}
            maxLength={256}
            autoComplete={claim ? "new-password" : "current-password"}
            placeholder="At least 12 characters"
          />
        </label>
        {claim && (
          <label>
            Confirm password
            <input
              type="password"
              name="confirm"
              required
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
            />
          </label>
        )}
        <div className="notice">
          <LockKeyhole />
          {claim
            ? "Save your password securely. There’s no reset or recovery. Profiles, recordings and reviews are encrypted before upload."
            : "While unlocked, new recordings, imports and reviews save to the cloud. Existing local history stays in this browser."}
        </div>
        {claim && (
          <p className="fine">
            New readings and imports save to the cloud while unlocked. Local
            history stays separate. Get permission before storing another
            person’s data.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="btn dark full">
          {busy ? <LoaderCircle className="spin" /> : <Cloud />}
          {busy ? "Opening…" : claim ? "Claim and open" : "Unlock account"}
        </button>
      </fieldset>
    </form>
  );
}
export function Profiles({
  account,
  paired,
  pair,
  people,
  current,
  switchTo,
  update,
  connect,
  lock,
  refresh,
  setBusy,
}) {
  const [edit, setEdit] = useState(null),
    [error, alert] = useState(""),
    [busy, wait] = useState(false);
  async function run(fn) {
    wait(true);
    setBusy(true);
    alert("");
    try {
      await fn();
    } catch (err) {
      alert(err.message);
    } finally {
      wait(false);
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get("name").trim();
    if (
      !name ||
      people.some(
        (p) => p.id !== edit.id && p.name.toLowerCase() === name.toLowerCase(),
      )
    )
      return alert("Choose a distinct, nonempty profile name.");
    const id = edit.id || crypto.randomUUID();
    const next = edit.id
      ? people.map((p) => (p.id === id ? { id, name } : p))
      : [...people, { id, name }];
    run(() => update(next, id));
  }
  return (
    <fieldset className="people" disabled={busy}>
      {edit ? (
        <form onSubmit={submit}>
          <label>
            {edit.id ? "Rename profile" : "New profile name"}
            <input
              required
              name="name"
              autoFocus
              autoComplete="off"
              defaultValue={edit.name}
              maxLength={36}
              placeholder="Name or nickname"
            />
          </label>
          <p className="fine">
            Each profile has its own readings and reviews. All profiles share
            access. Ask permission before saving anyone else’s readings.
          </p>
          <button className="btn dark full">
            {edit.id ? "Save name" : "Create profile"}
          </button>
          <button
            type="button"
            className="btn plain full"
            onClick={() => {
              setEdit(null);
              alert("");
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
        <>
          <small className="sectionLabel">
            {account ? "Cloud account · " + account.deviceName : "This browser"}
          </small>
          {people.map((p) => (
            <div className="row person" key={p.id}>
              <button onClick={() => switchTo(p.id)}>
                <UserRound />
                {p.name}
                {current === p.id && <Check />}
              </button>
              <button
                className="icon"
                aria-label={"Rename " + p.name}
                onClick={() => setEdit(p)}
              >
                <Pencil />
              </button>
            </div>
          ))}
          {people.length < 40 && (
            <button
              className="btn plain full"
              onClick={() => setEdit({ name: "" })}
            >
              <UserRoundPlus />
              Add profile
            </button>
          )}
          <div className="notice">
            {account ? <Cloud /> : <HardDrive />}
            {account
              ? "These profiles share one password. Lock the account when you’re done. Refresh to load changes from other devices."
              : paired
                ? "These profiles are local. Open your paired recorder’s account to save new readings across devices."
                : "Profiles are local to this browser. Pair your Kardia to enable encrypted storage across devices."}
          </div>
          {account ? (
            <>
              <button className="btn plain full" onClick={() => run(refresh)}>
                <RefreshCw />
                Refresh cloud history
              </button>
              <button className="btn dark full" onClick={lock}>
                <LockKeyhole />
                Lock account
              </button>
            </>
          ) : paired ? (
            <button className="btn dark full" onClick={connect}>
              <Cloud />
              Cloud account
              <ChevronRight />
            </button>
          ) : (
            <button className="btn dark full" onClick={pair}>
              <Bluetooth />
              Pair Kardia
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <small>Saving changes…</small>}
    </fieldset>
  );
}
