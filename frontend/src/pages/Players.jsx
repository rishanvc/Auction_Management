import { useState } from "react";
import { useAuction } from "../store";
import { FutCard, Loading, StatusTag } from "../components";
import { money, teamStyle } from "../format";

const FILTERS = [
  ["all", "All"],
  ["available", "Waiting"],
  ["sold", "Sold"],
  ["unsold", "Unsold"],
];

export function matches(player, query) {
  const q = query.trim().toLowerCase();
  return !q || [player.name, player.position].some((v) => v?.toLowerCase().includes(q));
}

export default function Players() {
  const { state, teamById, counts, tiers } = useAuction();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  if (!state) return <Loading />;
  const currency = state.auction.currency;
  const shown = state.players.filter((p) => (filter === "all" || p.status === filter) && matches(p, query));
  return (
    <main className="page page-wide">
      <div className="page-title">
        <div>
          <div className="eyebrow">The player pool</div>
          <h1>Players</h1>
        </div>
      </div>
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Show">
          {FILTERS.map(([key, label]) => (
            <button key={key} className={filter === key ? "is-on" : ""} onClick={() => setFilter(key)}>
              {label} <span className="count">{key === "all" ? counts.total : counts[key]}</span>
            </button>
          ))}
        </div>
        <input
          className="input search"
          type="search"
          placeholder="Search name or position…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {shown.length === 0 ? (
        <p className="muted empty">No players match.</p>
      ) : (
        <div className="card-grid" key={filter}>
          {shown.map((p, i) => (
            <div key={p.id} className={`card-cell is-${p.status}`} style={{ "--i": i }}>
              <div className="card-wrap">
                <FutCard player={p} tier={tiers[p.id]} />
                {p.status === "sold" && (
                  <div className="card-stamp" style={teamStyle(teamById[p.team_id])}>
                    Sold
                  </div>
                )}
              </div>
              <div className="card-caption">
                <b>{p.name}</b>
                <StatusTag player={p} team={teamById[p.team_id]} />
                {p.status === "sold" && <span className="sold-price">{money(p.sold_price, currency)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
