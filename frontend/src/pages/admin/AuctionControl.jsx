import { useEffect, useRef, useState } from "react";
import { useAuction } from "../../store";
import { useAuctioneer } from "../../auctioneer";
import { Avatar, Crest, FutCard, PositionBadge, SoccerBall, SquadCount, TeamBadge } from "../../components";
import { money, paid, teamStyle } from "../../format";
import { playerLine } from "../../football";
import { SellBackPlayers } from "../LiveControls";
import { matches } from "../Players";

export default function AuctionControl({ notify }) {
  const { state, current, teams, teamById, counts, tiers, iconic, draw } = useAuction();
  const sale = useAuctioneer({ say: notify });
  const { price, setPrice, amount, priceOk, teamId, setTeamId, team, overBudget, barred, full, belowBase, canSell, busy, waiting, unsold } = sale;
  const { sell, next, show, markUnsold, requeueUnsold } = sale;
  const [query, setQuery] = useState("");
  const [salesQuery, setSalesQuery] = useState("");
  const priceRef = useRef(null);
  const currentId = current?.id;

  useEffect(() => {
    priceRef.current?.focus();
  }, [currentId]);

  const currency = state.auction.currency;
  const sales = state.players.filter((p) => p.status === "sold").sort((a, b) => (a.sold_at < b.sold_at ? 1 : -1)); // latest first
  const foundSales = sales.filter((p) => matches(p, salesQuery) || matches(teamById[p.team_id], salesQuery));

  function undo(player) {
    const what = player.status === "sold" ? `the sale of ${player.name}` : `${player.name}'s result`;
    const where = player.iconic ? "the iconic draw" : "waiting";
    if (window.confirm(`Undo ${what}? They go back to ${where}.`)) sale.undo(player);
  }

  const drawn = iconic.filter((p) => p.status === "sold");
  function undoDraw() {
    const ok = window.confirm("Undo the whole iconic draw? All iconic players leave their teams and go back to the draw.");
    if (ok) sale.undoIconic(drawn);
  }

  return (
    <div className="control">
      <section className="panel control-main">
        {current ? (
          <>
            <div className="onscreen">
              <FutCard key={current.id} player={current} tier={tiers[current.id]} />
              <div>
                <div className="eyebrow">On screen now</div>
                <h2>{current.name}</h2>
                <div className="onscreen-meta">
                  <PositionBadge position={current.position} />
                  {playerLine(current)}
                </div>
                <div className="onscreen-base">
                  Base price <b>{money(current.base_price, currency)}</b>
                </div>
              </div>
            </div>

            {current.status === "available" && (
              <form className="sell-form" onSubmit={sell}>
                <label className="field">
                  <span>Final price</span>
                  <div className="price-input">
                    {currency && <span>{currency}</span>}
                    <input
                      ref={priceRef}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={String(current.base_price || 500)}
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
                    />
                  </div>
                  <small className={(price && !priceOk) || belowBase ? "error-text" : "muted price-preview"}>
                    {price === "" ? (
                      "Shorthand works too: 5l, 1cr, 500k, 2.5m"
                    ) : belowBase ? (
                      `The base price is ${money(current.base_price, currency)}. It can't be sold for less.`
                    ) : priceOk ? (
                      <>
                        = <b>{money(amount, currency)}</b>
                      </>
                    ) : (
                      "That isn't an amount."
                    )}
                  </small>
                </label>

                <div className="field">
                  <span>Bought by</span>
                  <div className="team-picker">
                    {teams.map((t, n) => {
                      const tooMuch = !sale.canAfford(t);
                      return (
                        <button
                          type="button"
                          key={t.id}
                          className={`team-pick ${teamId === t.id ? "is-on" : ""}`}
                          style={teamStyle(t)}
                          aria-pressed={teamId === t.id}
                          onClick={() => setTeamId(t.id)}
                        >
                          <TeamBadge team={t} className="crest-md" />
                          <b>{t.name}</b>
                          <span>{t.manager}</span>
                          <small>
                            <SquadCount team={t} /> players
                            {t.left != null && ` · ${money(t.left, currency)} left`}
                          </small>
                          {sale.isBarred(t) ? (
                            <small className="over">Can't buy again</small>
                          ) : tooMuch ? (
                            <small className="over">Over budget</small>
                          ) : t.full && !t.over ? (
                            <small className="over">Team full</small>
                          ) : (
                            t.warning && <small className="over">{t.warning}</small>
                          )}
                          {n < 9 && <span className="kbd">{n + 1}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button className="btn btn-sell" disabled={!canSell}>
                  {barred
                    ? `${team.name} sold this player back, so they can't buy again`
                    : full
                      ? `${team.name}: ${team.fullWhy.toLowerCase()}`
                    : belowBase
                      ? `The price must be ${money(current.base_price, currency)} or more`
                      : overBudget
                        ? `${team.name} can't afford ${money(amount, currency)}`
                        : team && priceOk
                          ? `Confirm: sold to ${team.name} for ${money(amount, currency)}`
                          : !priceOk
                            ? "Enter the final price"
                            : "Pick the team that won the bid"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={markUnsold} disabled={busy}>
                  Nobody bid: mark unsold
                </button>
              </form>
            )}

            {current.status === "sold" && (
              <div className="result-box" style={teamStyle(teamById[current.team_id])}>
                <div>
                  <Crest team={teamById[current.team_id]} className="crest-sm" />
                  <span>
                    <b>Sold</b> to {teamById[current.team_id]?.name} for <b>{money(current.sold_price, currency)}</b>
                  </span>
                </div>
                <button className="btn btn-small btn-ghost" onClick={() => undo(current)} disabled={busy}>
                  Undo sale
                </button>
              </div>
            )}

            {current.status === "unsold" && (
              <div className="result-box result-unsold">
                <div><b>Unsold.</b> They can come back later.</div>
                <button className="btn btn-small btn-ghost" onClick={() => show(current.id)} disabled={busy}>
                  Reopen bidding
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="control-empty">
            <SoccerBall />
            <h2>
              {draw.open ? "The iconic draw is on screen" : state.auction.emergency_show ? "The emergency players are on screen" : "No player on screen"}
            </h2>
            <p className="muted">
              {draw.open
                ? "Run it from the Live screen."
                : counts.total === 0
                  ? "Add players on the Players tab first."
                  : `${counts.available} waiting · ${counts.sold} sold · ${counts.unsold} unsold`}
            </p>
          </div>
        )}

        <div className="next-row">
          <button className="btn btn-primary" onClick={next} disabled={busy || waiting.length === 0}>
            Next player →
          </button>
          {sale.emergency.length > 0 && !sale.toDraw && !state.auction.emergency_show && current?.status !== "available" && (
            <button className="btn" onClick={sale.showEmergency} disabled={busy}>
              Show emergency players
            </button>
          )}
          {(current || state.auction.emergency_show) && (
            <button className="btn btn-ghost" onClick={() => show(null)} disabled={busy}>
              Clear screen
            </button>
          )}
        </div>
        {current?.status === "available" && waiting.length > 0 && (
          <p className="muted small">Moving on without a result leaves {current.name} in the queue for later.</p>
        )}
        <p className="shortcuts">
          <span>
            <span className="kbd">N</span> next
          </span>
          <span>
            <span className="kbd">U</span> unsold
          </span>
          <span>
            <span className="kbd">1</span>–<span className="kbd">{Math.min(teams.length, 9)}</span> pick team
          </span>
          <span>
            <span className="kbd">Enter</span> confirm (in the price box) · <span className="kbd">Esc</span> leave the box
          </span>
        </p>
      </section>

      <aside className="control-side">
        <section className="panel">
          <h3>
            Waiting <span className="count">{waiting.length}</span>
          </h3>
          {waiting.length > 6 && (
            <input
              className="input"
              type="search"
              placeholder="Find a player…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <ul className="queue">
            {waiting
              .filter((p) => matches(p, query))
              .map((p) => (
                <li key={p.id}>
                  <Avatar player={p} className="avatar-sm" />
                  <div className="queue-name">
                    {p.name}
                    <small className="muted">{p.position}</small>
                  </div>
                  <button className="btn btn-small" onClick={() => show(p.id)} disabled={busy}>
                    Show
                  </button>
                </li>
              ))}
            {waiting.length === 0 && <li className="muted">Nobody else is waiting.</li>}
          </ul>
        </section>

        {unsold.length > 0 && (
          <section className="panel">
            <h3>
              Unsold <span className="count">{unsold.length}</span>
            </h3>
            <ul className="queue">
              {unsold.map((p) => (
                <li key={p.id}>
                  <Avatar player={p} className="avatar-sm" />
                  <div className="queue-name">{p.name}</div>
                  <button className="btn btn-small" onClick={() => show(p.id)} disabled={busy}>
                    Show again
                  </button>
                </li>
              ))}
            </ul>
            <button
              className="btn btn-small btn-ghost"
              disabled={busy}
              onClick={requeueUnsold}
            >
              Put all unsold back in the queue
            </button>
          </section>
        )}

        <SellBack sale={sale} currency={currency} />

        {iconic.length > 0 && (
          <section className="panel">
            <h3>Iconic draw</h3>
            <ul className="queue">
              {iconic.map((p) => (
                <li key={p.id}>
                  <Avatar player={p} className="avatar-sm" />
                  <div className="queue-name">
                    {p.name}
                    <small className="muted">{teamById[p.team_id]?.name ?? "Not drawn yet"}</small>
                  </div>
                  {p.status === "sold" && (
                    <button className="btn btn-small btn-ghost" onClick={() => undo(p)} disabled={busy}>
                      Undo
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {drawn.length > 0 ? (
              <button className="btn btn-small" onClick={undoDraw} disabled={busy}>
                Undo the whole draw
              </button>
            ) : (
              <p className="muted small">Start the draw from the Live screen.</p>
            )}
          </section>
        )}

        <section className="panel">
          <h3>
            All sales <span className="count">{sales.length}</span>
          </h3>
          {sales.length > 6 && (
            <input
              className="input"
              type="search"
              placeholder="Find a player or team…"
              value={salesQuery}
              onChange={(e) => setSalesQuery(e.target.value)}
            />
          )}
          <ul className="queue queue-tall">
            {foundSales.map((p) => (
              <li key={p.id}>
                <span className="dot" style={teamStyle(teamById[p.team_id])} />
                <div className="queue-name">
                  {p.name}
                  <small className="muted">
                    {teamById[p.team_id]?.name} · {paid(p, currency)}
                  </small>
                </div>
                <button className="btn btn-small btn-ghost" onClick={() => undo(p)} disabled={busy}>
                  Undo
                </button>
              </li>
            ))}
            {foundSales.length === 0 && <li className="muted">{sales.length ? "No sale found." : "No sales yet."}</li>}
          </ul>
        </section>
      </aside>
    </div>
  );
}

/** A team that runs out of money before it has enough players gives one up and gets the price back. */
function SellBack({ sale, currency }) {
  const { state, teams, teamById } = useAuction();
  const [teamId, setTeamId] = useState("");
  const team = teamById[teamId];
  const nameOf = (id) => state.players.find((p) => p.id === id)?.name;
  return (
    <section className="panel">
      <h3>Sell back a player</h3>
      <p className="muted small">The team gets its money back. The player is auctioned again, but not to that team.</p>
      <select className="input" aria-label="Team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
        <option value="">Choose a team…</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {t.squad.length} players{t.left != null && ` · ${money(t.left, currency)} left`}
            {t.warning && ` · ${t.warning.toLowerCase()}`}
          </option>
        ))}
      </select>
      {team && <SellBackPlayers key={team.id} team={team} currency={currency} busy={sale.busy} onSell={sale.sellBack} />}
      {state.sell_backs.length > 0 && (
        <>
          <div className="eyebrow sold-back">Sold back</div>
          <ul className="queue">
            {[...state.sell_backs].reverse().map((s) => (
              <li key={s.id}>
                <span className="dot" style={teamStyle(teamById[s.team_id])} />
                <div className="queue-name">
                  {nameOf(s.player_id)}
                  <small className="muted">
                    {teamById[s.team_id]?.name} got {money(s.price, currency)} back
                  </small>
                </div>
                <button className="btn btn-small btn-ghost" onClick={() => sale.undoSellBack(s)} disabled={sale.busy}>
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
