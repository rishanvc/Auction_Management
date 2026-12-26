import { useState } from "react";
import { useAuction } from "../../store";
import { api } from "../../api";
import { TeamBadge } from "../../components";
import { money, parseAmount, plural, shrinkImage, teamStyle } from "../../format";

function TeamForm({ team, currency, notify }) {
  const { act } = useAuction();
  const [form, setForm] = useState({
    name: team.name,
    manager: team.manager,
    color: team.color.toLowerCase(),
    budget: team.budget == null ? "" : String(team.budget),
  });
  const [busy, setBusy] = useState(false);
  const budget = parseAmount(form.budget);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    if (Number.isNaN(budget)) return notify("Budget isn't an amount.", "error");
    setBusy(true);
    try {
      await act(`/teams/${team.id}`, { name: form.name, manager: form.manager, color: form.color, budget }, "PUT");
      notify(`Saved ${form.name}`);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel team-form" style={teamStyle({ color: form.color })}>
      <form onSubmit={save}>
        <div className="team-form-head">
          <TeamBadge team={{ ...team, name: form.name || team.name, color: form.color }} className="crest-md" />
          <b>{form.name || team.name}</b>
        </div>
        <label className="field">
          <span>Team name</span>
          <input className="input" required maxLength={60} value={form.name} onChange={set("name")} />
        </label>
        <label className="field">
          <span>Manager</span>
          <input className="input" required maxLength={60} value={form.manager} onChange={set("manager")} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Colour</span>
            <input className="input input-color" type="color" value={form.color} onChange={set("color")} />
          </label>
          <label className="field">
            <span>Budget</span>
            <input className="input" inputMode="decimal" placeholder="No limit" value={form.budget} onChange={set("budget")} />
          </label>
        </div>
        <p className="muted small">
          {plural(team.squad.length, "player")} · {money(team.spent, currency)} spent
          {Number.isFinite(budget) && ` · ${money(budget - team.spent, currency)} left`}
        </p>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save team"}
        </button>
      </form>
      <ManagerPhoto team={team} notify={notify} />
      <ManagerAccess team={team} notify={notify} />
    </div>
  );
}

function ManagerPhoto({ team, notify }) {
  const { apply } = useAuction();
  const [busy, setBusy] = useState(false);

  async function run(work, message) {
    setBusy(true);
    try {
      apply(await work());
      notify(message);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  function upload(e) {
    const file = e.target.files[0];
    e.target.value = ""; // so the same file can be chosen again
    if (!file) return;
    run(async () => {
      const body = await shrinkImage(file, 640);
      return api(`/teams/${team.id}/photo`, { method: "PUT", body, headers: { "Content-Type": "image/jpeg" } });
    }, `${team.manager}'s photo saved`);
  }

  return (
    <div className="manager-photo">
      <span className="field-label">Manager photo</span>
      <div className="form-actions">
        <label className={`btn btn-small ${busy ? "is-busy" : ""}`}>
          {busy ? "Saving…" : team.photo_url ? "Change" : "Add photo"}
          <input type="file" accept="image/*" hidden disabled={busy} onChange={upload} />
        </label>
        {team.photo_url && (
          <button
            type="button"
            className="btn btn-small btn-ghost btn-danger"
            disabled={busy}
            onClick={() => run(() => api(`/teams/${team.id}/photo`, { method: "DELETE" }), `${team.manager}'s photo removed`)}
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

/** Easy to read out or type on a phone: no 0/O or 1/l look-alikes. */
function makePassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const pick = (set, n) =>
    Array.from(crypto.getRandomValues(new Uint32Array(n)), (v) => set[v % set.length]).join("");
  return `${pick(letters, 4)}-${pick(digits, 4)}`;
}

function ManagerAccess({ team, notify }) {
  const { apply } = useAuction();
  const [password, setPassword] = useState("");
  const [saved, setSaved] = useState(null); // shown once: the server only keeps a hash
  const [busy, setBusy] = useState(false);

  async function run(work, message, newPassword) {
    setBusy(true);
    try {
      apply(await work());
      notify(message);
      setPassword("");
      setSaved(newPassword);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  function save(e) {
    e.preventDefault();
    run(
      () => api(`/teams/${team.id}/password`, { method: "PUT", json: { password } }),
      `${team.manager} can now sign in`,
      password,
    );
  }

  async function copy() {
    const text = `${team.name} manager login\n${window.location.origin}/manager\nPassword: ${saved}`;
    try {
      await navigator.clipboard.writeText(text);
      notify("Login details copied");
    } catch {
      notify("Couldn't copy. Write the password down instead.", "error");
    }
  }

  function turnOff() {
    if (!window.confirm(`Turn off ${team.manager}'s login? They are signed out straight away.`)) return;
    run(() => api(`/teams/${team.id}/password`, { method: "DELETE" }), `${team.manager}'s login is off`, null);
  }

  return (
    <form className="manager-access" onSubmit={save}>
      <div className="manager-access-head">
        <span className="field-label">Manager login</span>
        <span className={`tag ${team.has_login ? "tag-on" : ""}`}>{team.has_login ? "On" : "Off"}</span>
      </div>
      {saved && (
        <div className="saved-password">
          <div>
            <small>Password for {team.manager}</small>
            <b>{saved}</b>
          </div>
          <button type="button" className="btn btn-small" onClick={copy}>
            Copy
          </button>
          <p>Note it now. It can't be shown again after you leave this page.</p>
        </div>
      )}
      <div className="manager-access-row">
        <input
          className="input"
          type="text"
          autoComplete="off"
          spellCheck={false}
          minLength={6}
          maxLength={200}
          placeholder={team.has_login ? "New password" : "Password, 6+ characters"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="button" className="btn btn-small btn-ghost" onClick={() => setPassword(makePassword())}>
          Generate
        </button>
      </div>
      <div className="form-actions">
        <button className="btn btn-small" disabled={busy || password.length < 6}>
          {team.has_login ? "Change password" : "Turn on login"}
        </button>
        {team.has_login && (
          <button type="button" className="btn btn-small btn-ghost btn-danger" onClick={turnOff} disabled={busy}>
            Turn off
          </button>
        )}
      </div>
    </form>
  );
}

export default function ManageTeams({ notify }) {
  const { state, teams } = useAuction();
  return (
    <>
      <p className="muted">
        Leave the budget empty for no spending limit. With a budget set, the system won't let a manager buy more than they have
        left. Give each manager a password and they can follow their team live at{" "}
        <b>{window.location.origin}/manager</b>.
      </p>
      <div className="teams-form-grid">
        {teams.map((team) => (
          <TeamForm key={team.id} team={team} currency={state.auction.currency} notify={notify} />
        ))}
      </div>
    </>
  );
}
