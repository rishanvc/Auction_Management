import { useEffect, useRef, useState } from "react";
import { useAuction } from "../../store";
import { useAuctioneer } from "../../auctioneer";
import { Avatar, Crest, FutCard, PositionBadge, SoccerBall, TeamBadge } from "../../components";
import { money, plural, teamStyle } from "../../format";
import { playerLine } from "../../football";
import { matches } from "../Players";

export default function AuctionControl({ notify }) {
  const { state, current, teams, teamById, counts, tiers } = useAuction();
  const sale = useAuctioneer({ say: notify });
  const { price, setPrice, amount, priceOk, teamId, setTeamId, team, overBudget, canSell, busy, waiting, unsold } = sale;
  const { sell, next, show, markUnsold, requeueUnsold } = sale;
  const [query, setQuery] = useState("");
  const priceRef = useRef(null);
  const currentId = current?.id;

  useEffect(() => {
    priceRef.current?.focus();
  }, [currentId]);

  const currency = state.auction.currency;
  const recent = state.players
    .filter((p) => p.status === "sold")
    .sort((a, b) => (a.sold_at < b.sold_at ? 1 : -1))
    .slice(0, 6);

  function undo(player) {
    const what = player.status === "sold" ? `the sale of ${player.name}` : `${player.name}'s result`;
    if (window.confirm(`Undo ${what}? They go back to waiting.`)) sale.undo(player);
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
                  <small className={price && !priceOk ? "error-text" : "muted price-preview"}>
                    {price === "" ? (
                      "Shorthand works too: 5l, 1cr, 500k, 2.5m"
                    ) : priceOk ? (
                      <>
                        = <b>{money(amount, currency)}</b>
                        {amount < current.base_price && " (below base price)"}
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
                            {plural(t.squad.length, "player")}
                            {t.left != null && ` · ${money(t.left, currency)} left`}
                          </small>
                          {tooMuch && <small className="over">Over budget</small>}
                          {n < 9 && <span className="kbd">{n + 1}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button className="btn btn-sell" disabled={!canSell}>
                  {overBudget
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
            <h2>No player on screen</h2>
            <p className="muted">
              {counts.total === 0
                ? "Add players on the Players tab first."
                : `${counts.available} waiting · ${counts.sold} sold · ${counts.unsold} unsold`}
            </p>
          </div>
        )}

        <div className="next-row">
          <button className="btn btn-primary" onClick={() => next(false)} disabled={busy || waiting.length === 0}>
            Next player →
          </button>
          <button className="btn" onClick={() => next(true)} disabled={busy || waiting.length === 0}>
            Random player
          </button>
          {current && (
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
            <span className="kbd">R</span> random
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

        <section className="panel">
          <h3>Recent sales</h3>
          <ul className="queue">
            {recent.map((p) => (
              <li key={p.id}>
                <span className="dot" style={teamStyle(teamById[p.team_id])} />
                <div className="queue-name">
                  {p.name}
                  <small className="muted">
                    {teamById[p.team_id]?.name} · {money(p.sold_price, currency)}
                  </small>
                </div>
                <button className="btn btn-small btn-ghost" onClick={() => undo(p)} disabled={busy}>
                  Undo
                </button>
              </li>
            ))}
            {recent.length === 0 && <li className="muted">No sales yet.</li>}
          </ul>
        </section>
      </aside>
    </div>
  );
}
