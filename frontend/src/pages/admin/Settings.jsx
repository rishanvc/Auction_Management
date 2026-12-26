import { useState } from "react";
import { setToken } from "../../api";
import { useAuction } from "../../store";
import { downloadCsv } from "../../format";

export default function Settings({ notify }) {
  const { state, teamById, counts, act } = useAuction();
  const [form, setForm] = useState({ title: state.auction.title, currency: state.auction.currency });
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

  function exportResults() {
    const rows = [["Player", "Position", "Age", "Status", "Team", "Manager", "Base price", "Sold price", "Sold at"]];
    for (const p of state.players) {
      const team = teamById[p.team_id];
      rows.push([
        p.name, p.position, p.age ?? "", p.status, team?.name ?? "", team?.manager ?? "",
        p.base_price, p.sold_price ?? "", p.sold_at ? new Date(p.sold_at).toLocaleString() : "",
      ]);
    }
    downloadCsv("auction-results.csv", rows);
  }

  function resetAuction() {
    const ok = window.confirm(
      `Reset the auction? All ${counts.sold} sales and ${counts.unsold} unsold marks are cleared and every player goes back to waiting. Players and teams are kept. This can't be undone.`,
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
        <button className="btn btn-primary" disabled={busy}>Save</button>
      </form>

      <section className="panel">
        <h2>Results</h2>
        <p className="muted">Download every player with their team and price, to open in Excel or Google Sheets.</p>
        <button className="btn" onClick={exportResults} disabled={counts.total === 0}>
          Download results (CSV)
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
