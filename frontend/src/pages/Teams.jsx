import { Link, useParams } from "react-router";
import { useAuction } from "../store";
import { Avatar, Loading, PositionBadge, SquadCount, TeamBadge } from "../components";
import { money, paid, plural, shortMoney, teamStyle } from "../format";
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
  const line = { fill: "none", stroke: "rgba(255,255,255,0.4)", strokeWidth: 0.4 };
  return (
    <svg className="pitch-lines" viewBox="0 0 68 52.5" preserveAspectRatio="none" aria-hidden="true">
      <path d="M24.85 0 A9.15 9.15 0 0 0 43.15 0" {...line} />
      <rect x="13.85" y="36" width="40.3" height="16.5" {...line} />
      <rect x="24.85" y="47" width="18.3" height="5.5" {...line} />
      <path d="M26.7 36 A9.15 9.15 0 0 1 41.3 36" {...line} />
      <circle cx="34" cy="41.5" r="0.5" fill="rgba(255,255,255,0.5)" />
    </svg>
  );
}

export function Pitch({ team, currency }) {
  const byLine = { GK: [], DEF: [], MID: [], FWD: [], OTHER: [] };
  for (const p of team.squad) byLine[positionInfo(p.position).line].push(p);
  let n = 0;
  return (
    <div>
      <div className="pitch">
        <PitchLines />
        {LINES.map(([key, label]) => (
          <div key={key} className="pitch-row">
            {byLine[key].length === 0 ? (
              <span className="pitch-empty">{label}</span>
            ) : (
              byLine[key].map((p) => (
                <div key={p.id} className="pitch-player" style={{ "--i": n++ }}>
                  <Avatar player={p} />
                  <PositionBadge position={p.position} />
                  <b>{splitName(p.name).last}</b>
                  <small>{paid(p, currency, shortMoney)}</small>
                </div>
              ))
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

export function TeamPage() {
  const { teamId } = useParams();
  const { state, teamById } = useAuction();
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
  const top = team.squad.filter((p) => !p.iconic).reduce((best, p) => (!best || p.sold_price > best.sold_price ? p : best), null);
  return (
    <main className="page page-wide" style={teamStyle(team)}>
      <Link to="/teams" className="back-link">
        ← All teams
      </Link>
      <header className="team-hero">
        <TeamBadge team={team} className="crest-xl" />
        <div>
          <h1>{team.name}</h1>
          <div className="team-hero-manager">Manager · {team.manager}</div>
        </div>
        <TeamStats team={team} currency={currency} />
      </header>

      <div className="team-layout">
        <Pitch team={team} currency={currency} />
        <section className="panel">
          <div className="panel-head">
            <h3>
              Squad <span className="count">{team.squad.length}</span>
            </h3>
            {top && (
              <span className="muted small">
                Top signing: <b>{top.name}</b> · {money(top.sold_price, currency)}
              </span>
            )}
          </div>
          {team.squad.length === 0 ? (
            <p className="muted empty">{team.manager} hasn't signed anyone yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Pos</th>
                    <th className="num">Base</th>
                    <th className="num">Bought for</th>
                  </tr>
                </thead>
                <tbody>
                  {team.squad.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="cell-player">
                          <Avatar player={p} className="avatar-sm" />
                          <div>
                            {p.name}
                            <small className="muted block">{playerLine(p)}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <PositionBadge position={p.position} />
                      </td>
                      <td className="num muted">{p.iconic ? "—" : money(p.base_price, currency)}</td>
                      <td className="num">
                        <b>{paid(p, currency)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {team.budget != null && (
            <p className="muted small">
              {plural(team.squad.length, "player")} · {money(team.spent, currency)} of {money(team.budget, currency)} used
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
