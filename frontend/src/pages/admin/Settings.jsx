import { useState } from "react";
import { setToken } from "../../api";
import { useAuction } from "../../store";
import { downloadCsv } from "../../format";

export default function Settings({ notify }) {
  const { state, teams, counts, act } = useAuction();
  const [form, setForm] = useState(() => {
    const { title, currency, squad_min, squad_max } = state.auction;
    return { title, currency, squad_min, squad_max };
  });
  const [busy, setBusy] = useState(false);

  async function run(work, success) {
    setBusy(true);
    try {
      await work();
      notify(success);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  function save(e) {
    e.preventDefault();
    run(() => act("/settings", form, "PUT"), "Settings saved");
  }

  /** One team after another, in the same order as the Live screen. */
  function downloadList() {
    const signed = teams.flatMap((team) => team.squad.map((player) => [player.name, team.name]));
    downloadCsv("team-list.csv", [["Player", "Team"], ...signed]);
  }

  function resetAuction() {
    const ok = window.confirm(
      `Reset the auction? All ${counts.sold} sales and ${counts.unsold} unsold marks are cleared, along with the iconic draw, and every player goes back to waiting. Players and teams are kept. This can't be undone.`,
    );
    if (ok) run(() => act("/auction/reset"), "Auction reset");
  }

  return (
    <div className="settings">
      <form className="panel" onSubmit={save}>
        <h2>Event</h2>
        <label className="field">
          <span>Auction title</span>
          <input
            className="input"
            required
            maxLength={80}
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
        </label>
        <label className="field">
          <span>Currency symbol</span>
          <input
            className="input"
            list="currencies"
            maxLength={8}
            placeholder="None"
            value={form.currency}
            onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
          />
          <datalist id="currencies">
            {["₹", "€", "£", "$", "pts"].map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
        <label className="field">
          <span>Players each team needs</span>
          <input
            className="input"
            type="number"
            required
            min={0}
            max={99}
            value={form.squad_min}
            onChange={(e) => setForm((f) => ({ ...f, squad_min: e.target.value }))}
          />
        </label>
        <label className="field">
          <span>Most players a team can have (0 = no limit)</span>
          <input
            className="input"
            type="number"
            required
            min={0}
            max={99}
            value={form.squad_max}
            onChange={(e) => setForm((f) => ({ ...f, squad_max: e.target.value }))}
          />
        </label>
        <button className="btn btn-primary" disabled={busy}>Save</button>
      </form>

      <section className="panel">
        <h2>Team list</h2>
        <p className="muted">Every signed player and their team, one team after another. Opens in Excel or Google Sheets.</p>
        <button className="btn" onClick={downloadList} disabled={teams.every((team) => team.squad.length === 0)}>
          Download list (CSV)
        </button>
      </section>

      <section className="panel danger-zone">
        <h2>Start over</h2>
        <p className="muted">Clears every sale so you can run the auction again with the same players and teams.</p>
        <button className="btn btn-danger" onClick={resetAuction} disabled={busy}>
          Reset auction…
        </button>
      </section>

      <section className="panel">
        <h2>Admin session</h2>
        <p className="muted">Sign out on shared computers when you're done.</p>
        <button className="btn btn-ghost" onClick={() => setToken(null)}>Sign out</button>
      </section>
    </div>
  );
}
