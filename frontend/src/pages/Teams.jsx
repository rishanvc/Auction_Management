import { useState } from "react";
import { Link, useParams } from "react-router";
import { useAuction } from "../store";
import { Avatar, Crest, FutCard, Loading, PositionBadge, SquadCount, TeamBadge, TrophyIcon } from "../components";
import { useCountUp } from "../effects";
import { money, paid, shortMoney, teamStyle } from "../format";
import { playerLine, positionInfo, splitName } from "../football";

function TeamStats({ team, currency, short = false }) {
  const fmt = short ? shortMoney : money;
  return (
    <dl className="team-stats">
      <div>
        <dt>Players</dt>
        <dd><SquadCount team={team} /></dd>
      </div>
      <div>
        <dt>Spent</dt>
        <dd>{fmt(team.spent, currency)}</dd>
      </div>
      {team.budget != null && (
        <div>
          <dt>Left</dt>
          <dd>{fmt(team.left, currency)}</dd>
        </div>
      )}
    </dl>
  );
}

function BudgetBar({ team }) {
  if (!team.budget) return null;
  return (
    <div className="budget-bar" title={`${Math.round((team.spent / team.budget) * 100)}% of budget used`}>
      <span style={{ width: `${Math.min(100, (team.spent / team.budget) * 100)}%` }} />
    </div>
  );
}

export function TeamsOverview() {
  const { state, teams } = useAuction();
  if (!state) return <Loading />;
  const currency = state.auction.currency;
  return (
    <main className="page page-wide">
      <div className="page-title">
        <div>
          <div className="eyebrow">The squads</div>
          <h1>Teams</h1>
        </div>
      </div>
      <div className="teams-grid stagger">
        {teams.map((team, n) => (
          <section key={team.id} className="team-card" style={{ ...teamStyle(team), "--i": n }}>
            <Link to={`/teams/${team.id}`} className="team-card-head">
              <TeamBadge team={team} className="crest-md" />
              <div>
                <div className="team-card-name">{team.name}</div>
                <div className="team-card-manager">{team.manager}</div>
              </div>
            </Link>
            <TeamStats team={team} currency={currency} short />
            <BudgetBar team={team} />
            {team.squad.length === 0 ? (
              <p className="muted empty">No signings yet.</p>
            ) : (
              <ul className="squad-list">
                {team.squad.map((p, i) => (
                  <li key={p.id} style={{ "--i": i }}>
                    <PositionBadge position={p.position} />
                    <span className="squad-name">{p.name}</span>
                    <span className="squad-price">{paid(p, currency, shortMoney)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to={`/teams/${team.id}`} className="team-card-more">
              View squad on the pitch →
            </Link>
          </section>
        ))}
      </div>
    </main>
  );
}

const LINES = [
  ["FWD", "Forwards"],
  ["MID", "Midfield"],
  ["DEF", "Defence"],
  ["GK", "Goalkeeper"],
];

/** Half a pitch, attacking upwards: halfway line at the top, our goal at the bottom. */
function PitchLines() {
  const line = { fill: "none", stroke: "rgba(255,255,255,0.62)", strokeWidth: 0.45 };
  return (
    <svg className="pitch-lines" viewBox="0 0 68 52.5" preserveAspectRatio="none" aria-hidden="true">
      <rect x="2" y="1" width="64" height="50.5" {...line} />
      <path d="M24.85 1 A9.15 9.15 0 0 0 43.15 1" {...line} />
      <rect x="13.85" y="35.5" width="40.3" height="16" {...line} />
      <rect x="24.85" y="46" width="18.3" height="5.5" {...line} />
      <path d="M26.7 35.5 A9.15 9.15 0 0 1 41.3 35.5" {...line} />
      <circle cx="34" cy="41" r="0.5" fill="rgba(255,255,255,0.7)" />
    </svg>
  );
}

const topSigning = (squad) =>
  squad.filter((p) => !p.iconic).reduce((best, p) => (!best || p.sold_price > best.sold_price ? p : best), null);

/** The squad as cards standing on a floodlit pitch. `hot` is the player pointed at, here or in the list beside it. */
export function Pitch({ team, currency, hot, onHot = () => {} }) {
  const { tiers } = useAuction();
  const byLine = { GK: [], DEF: [], MID: [], FWD: [], OTHER: [] };
  for (const p of team.squad) byLine[positionInfo(p.position).line].push(p);
  const top = topSigning(team.squad);
  let left = team.squad.length; // the goalkeeper's card lands first
  return (
    <div style={teamStyle(team)}>
      <div className="pitch">
        <div className="pitch-stands" aria-hidden="true">
          <i className="flood" />
          <i className="flood is-right" />
        </div>
        <div className="turf">
          <PitchLines />
        </div>
        <div className="pitch-glow" aria-hidden="true" />
        {LINES.map(([key, label]) => (
          <div key={key} className={`pitch-row is-${key.toLowerCase()}`} style={{ "--n": Math.max(3, byLine[key].length) }}>
            {byLine[key].length === 0 ? (
              <span className="pitch-empty">{label}</span>
            ) : (
              byLine[key].map((p) => {
                const { first, last } = splitName(p.name);
                return (
                  <div
                    key={p.id}
                    className={`pitch-player ${p.id === top?.id ? "is-top" : ""} ${p.iconic ? "is-iconic" : ""} ${p.id === hot ? "is-hot" : ""}`}
                    style={{ "--i": --left }}
                    onMouseEnter={() => onHot(p.id)}
                    onMouseLeave={() => onHot(null)}
                  >
                    <i className="pitch-ring" />
                    <FutCard player={p} tier={tiers[p.id]} />
                    <span className="pitch-price">{paid(p, currency, shortMoney)}</span>
                    <b className="pitch-name">
                      {first && <small>{first}</small>}
                      {last}
                    </b>
                  </div>
                );
              })
            )}
          </div>
        ))}
      </div>
      {byLine.OTHER.length > 0 && (
        <div className="bench">
          <div className="eyebrow">Position not set</div>
          <div className="bench-list">
            {byLine.OTHER.map((p) => (
              <span key={p.id}>{p.name}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Counts up from zero when the page opens, and from the old number when it changes. */
function Counter({ value, format }) {
  const [range, setRange] = useState({ from: 0, to: value });
  if (range.to !== value) setRange({ from: range.to, to: value });
  return format(useCountUp(range.to, range.from, true, 1300));
}

function TeamHero({ team, currency }) {
  const places = Math.max(team.min, team.squad.length);
  const used = team.budget ? Math.min(100, (team.spent / team.budget) * 100) : 0;
  return (
    <header className="squad-hero">
      <div className="squad-hero-back" aria-hidden="true">
        <Crest team={team} />
        <i />
        <i />
      </div>
      <div className="squad-hero-photo">
        <TeamBadge team={team} className="crest-xl" />
      </div>
      <div className="squad-hero-name">
        <h1>{team.name}</h1>
        <div>Manager · {team.manager}</div>
      </div>
      <div className="squad-hero-stats">
        <dl>
          <div>
            <dt>Players</dt>
            <dd><SquadCount team={team} /></dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd><Counter value={team.spent} format={(n) => money(n, currency)} /></dd>
          </div>
          {team.budget != null && (
            <div className="is-left">
              <dt>Left</dt>
              <dd><Counter value={team.left} format={(n) => money(n, currency)} /></dd>
            </div>
          )}
        </dl>
        {places > 0 && (
          <div className="squad-pips" aria-hidden="true">
            {Array.from({ length: places }, (_, i) => (
              <i key={i} className={i < team.squad.length ? "is-on" : ""} style={{ "--i": i }} />
            ))}
          </div>
        )}
        {team.budget > 0 && (
          <div className="squad-money" title={`${Math.round(used)}% of the budget used`}>
            <span style={{ width: `${used}%` }} />
          </div>
        )}
      </div>
    </header>
  );
}

/** Every signing on a bar as long as its price. */
function Signings({ team, currency, hot, onHot }) {
  const top = topSigning(team.squad);
  return (
    <section className="signings">
      <h3>
        Squad <span className="count">{team.squad.length}</span>
      </h3>
      {team.squad.length === 0 ? (
        <p className="muted empty">{team.manager} hasn't signed anyone yet.</p>
      ) : (
        <ol style={{ "--count": team.squad.length }}>
          {team.squad.map((p, i) => (
            <li
              key={p.id}
              className={`signing ${p.id === top?.id ? "is-top" : ""} ${p.iconic ? "is-iconic" : ""} ${p.id === hot ? "is-hot" : ""}`}
              style={{ "--i": i, "--share": p.iconic || !top?.sold_price ? 1 : p.sold_price / top.sold_price }}
              onMouseEnter={() => onHot(p.id)}
              onMouseLeave={() => onHot(null)}
            >
              <Avatar player={p} />
              <div className="signing-name">
                <b>{p.name}</b>
                <small>{[playerLine(p), !p.iconic && `Base ${money(p.base_price, currency)}`].filter(Boolean).join(" · ")}</small>
              </div>
              {p.id === top?.id && (
                <span className="signing-top">
                  <TrophyIcon /> Top signing
                </span>
              )}
              <PositionBadge position={p.position} />
              <strong>{paid(p, currency)}</strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function TeamPage() {
  const { teamId } = useParams();
  const { state, teamById } = useAuction();
  const [hot, setHot] = useState(null);
  if (!state) return <Loading />;
  const team = teamById[Number(teamId)];
  if (!team) {
    return (
      <main className="page">
        <h1>Team not found</h1>
        <Link to="/teams">Back to all teams</Link>
      </main>
    );
  }
  const currency = state.auction.currency;
  return (
    <main key={team.id} className="page page-wide team-page" style={teamStyle(team)}>
      <Link to="/teams" className="back-link">
        ← All teams
      </Link>
      <TeamHero team={team} currency={currency} />
      <div className="team-layout">
        <Pitch team={team} currency={currency} hot={hot} onHot={setHot} />
        <Signings team={team} currency={currency} hot={hot} onHot={setHot} />
      </div>
    </main>
  );
}
