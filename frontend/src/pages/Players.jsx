import { useState } from "react";
import { useAuction } from "../store";
import { FutCard, Loading, StatusTag } from "../components";
import { paid, teamStyle } from "../format";
import { groupByPosition, playerKind } from "../football";

const FILTERS = [
  ["all", "All"],
  ["available", "Waiting"],
  ["sold", "Sold"],
  ["unsold", "Unsold"],
  ["iconic", "Iconic"],
  ["emergency", "Emergency"],
];

/** Iconic and emergency players are not part of the auction, so they only show under All and their own name. */
function inFilter(player, filter) {
  if (filter === "all") return true;
  const kind = playerKind(player);
  return filter === (kind === "auction" ? player.status : kind);
}

export function matches(player, query) {
  const q = query.trim().toLowerCase();
  return !q || [player.name, player.position].some((v) => v?.toLowerCase().includes(q));
}

export default function Players() {
  const { state, teamById, tiers } = useAuction();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  if (!state) return <Loading />;
  const currency = state.auction.currency;
  const groups = groupByPosition(state.players.filter((p) => inFilter(p, filter) && matches(p, query)));
  const total = (key) => state.players.filter((p) => inFilter(p, key)).length;
  const optional = ["iconic", "emergency"]; // only offered when there are some
  let i = 0; // the cards appear one after another across all groups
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
          {FILTERS.filter(([key]) => !optional.includes(key) || total(key)).map(([key, label]) => (
            <button key={key} className={filter === key ? "is-on" : ""} onClick={() => setFilter(key)}>
              {label} <span className="count">{total(key)}</span>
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
      {groups.length === 0 && <p className="muted empty">No players match.</p>}
      {groups.map((group) => (
        <section key={`${filter}-${group.key}`} className="position-group">
          <h2>
            {group.label} <span className="count">{group.players.length}</span>
          </h2>
          <div className="card-grid">
            {group.players.map((p) => (
              <div key={p.id} className={`card-cell is-${p.status}`} style={{ "--i": i++ }}>
                <div className="card-wrap">
                  <FutCard player={p} tier={tiers[p.id]} />
                  {p.status === "sold" && (
                    <div className={`card-stamp ${p.iconic ? "is-iconic" : ""}`} style={teamStyle(teamById[p.team_id])}>
                      {p.iconic ? "Iconic" : "Sold"}
                    </div>
                  )}
                  {p.emergency && <div className="card-stamp is-emergency">Emergency</div>}
                </div>
                <div className="card-caption">
                  <b>{p.name}</b>
                  <StatusTag player={p} team={teamById[p.team_id]} />
                  {p.status === "sold" && <span className="sold-price">{paid(p, currency)}</span>}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
