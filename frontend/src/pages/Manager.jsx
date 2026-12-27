import { useEffect, useRef, useState } from "react";
import { api, setToken, teamIdFromToken, useToken } from "../api";
import { useAuction } from "../store";
import { Crest, FutCard, LeagueLogo, Loading, PositionBadge, SoccerBall, SquadCount, TeamBadge } from "../components";
import { money, plural, shortMoney, teamStyle } from "../format";
import { launchConfetti } from "../effects";
import { playerLine } from "../football";
import { Pitch } from "./Teams";

function ManagerLogin({ teams, title }) {
  const [teamId, setTeamId] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const team = teams.find((t) => t.id === teamId);
  const anyLogins = teams.some((t) => t.has_login);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api("/manager/login", { method: "POST", json: { team_id: teamId, password }, as: null });
      setToken(token, "manager");
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <form className="panel login manager-login" onSubmit={submit}>
        <LeagueLogo title={title} />
        <div className="eyebrow">Manager zone</div>
        <h1>Follow your team</h1>
        <p className="muted">
          {anyLogins
            ? "Pick your team and enter the password the admin gave you."
            : "The admin hasn't set up manager logins yet."}
        </p>
        <div className="login-teams">
          {teams.map((t) => (
            <button
              type="button"
              key={t.id}
              className={`login-team ${teamId === t.id ? "is-on" : ""}`}
              style={teamStyle(t)}
              aria-pressed={teamId === t.id}
              disabled={!t.has_login}
              onClick={() => {
                setTeamId(t.id);
                setError("");
              }}
            >
              <TeamBadge team={t} className="crest-md" />
              <b>{t.name}</b>
              <small>{t.has_login ? t.manager : "No login yet"}</small>
            </button>
          ))}
        </div>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            className="input"
            autoComplete="current-password"
            value={password}
            disabled={!team}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-gold" disabled={busy || !team || !password}>
          {busy ? "Signing in…" : team ? `Sign in as ${team.manager}` : "Pick your team"}
        </button>
      </form>
    </main>
  );
}

function Affordability({ player, team, currency }) {
  if (player.barred.includes(team.id)) {
    return <div className="afford is-over">You sold this player back, so you can't buy them again</div>;
  }
  if (team.full) return <div className="afford is-over">Your team can't take another player. {team.fullWhy}</div>;
  if (team.left == null) return <div className="afford">No budget limit for {team.name}</div>;
  if (player.base_price > team.left) {
    return (
      <div className="afford is-over">
        Base price is over your remaining {money(team.left, currency)}
      </div>
    );
  }
  return (
    <div className="afford is-ok">
      You can bid up to <b>{money(team.left, currency)}</b>
    </div>
  );
}

/** The player up for auction right now, from this manager's point of view. */
function OnTheBlock({ player, myTeam, teamById, tier, currency }) {
  const lastStatus = useRef(player.status);
  useEffect(() => {
    const before = lastStatus.current;
    lastStatus.current = player.status;
    if (before !== "sold" && player.status === "sold" && player.team_id === myTeam.id) {
      launchConfetti([myTeam.color, "#ffffff", "#ffc940"], 140);
      navigator.vibrate?.([120, 60, 120]);
    }
  }, [player.status, player.team_id, myTeam]);

  const buyer = teamById[player.team_id];
  const mine = player.status === "sold" && player.team_id === myTeam.id;
  return (
    <section className={`panel block-card is-${player.status} ${mine ? "is-mine" : ""}`}>
      <div className="block-head">
        <FutCard player={player} tier={tier} />
        <div className="block-info">
          <div className="eyebrow">{player.status === "available" ? "On the block · bidding open" : "On the block"}</div>
          <h2>{player.name}</h2>
          <div className="onscreen-meta">
            <PositionBadge position={player.position} />
            {playerLine(player)}
          </div>
          <div className="onscreen-base">
            Base price <b>{money(player.base_price, currency)}</b>
          </div>
          {player.notes && <p className="muted small">{player.notes}</p>}
        </div>
      </div>
      {player.status === "available" && <Affordability player={player} team={myTeam} currency={currency} />}
      {mine && (
        <div className="block-result is-mine" style={teamStyle(myTeam)}>
          <Crest team={myTeam} className="crest-sm" />
          <span>
            <b>You signed {player.name}</b> for {money(player.sold_price, currency)}
          </span>
        </div>
      )}
      {player.status === "sold" && !mine && buyer && (
        <div className="block-result" style={teamStyle(buyer)}>
          <Crest team={buyer} className="crest-sm" />
          <span>
            Sold to <b>{buyer.name}</b> for {money(player.sold_price, currency)}
          </span>
        </div>
      )}
      {player.status === "unsold" && <div className="block-result is-unsold">Unsold. May come back later.</div>}
    </section>
  );
}

function ComingUp({ list, unsold, team, currency }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>
          Coming up <span className="count">{list.length}</span>
        </h3>
        <span className="muted small">In the order they come up</span>
      </div>
      {list.length === 0 ? (
        <p className="muted empty">Nobody else is waiting.</p>
      ) : (
        <ol className="coming-list">
          {list.map((p, i) => {
            const over = team.left != null && p.base_price > team.left;
            const barred = p.barred.includes(team.id);
            return (
              <li key={p.id} className={i === 0 ? "is-next" : ""}>
                <span className="coming-no">{i === 0 ? "Next" : i + 1}</span>
                <PositionBadge position={p.position} />
                <div className="queue-name">
                  {p.name}
                  <small className="muted">{playerLine(p)}</small>
                </div>
                <div className="coming-price">
                  {money(p.base_price, currency)}
                  {(barred || over) && <small className="over-tag">{barred ? "Can't buy again" : "Over budget"}</small>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {unsold.length > 0 && (
        <div className="coming-unsold">
          <div className="eyebrow">Unsold · may come back</div>
          <div className="bench-list">
            {unsold.map((p) => (
              <span key={p.id}>{p.name}</span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Rivals({ teams, myTeam, currency }) {
  return (
    <section className="panel">
      <h3>Rivals</h3>
      <ul className="rivals">
        {teams
          .filter((t) => t.id !== myTeam.id)
          .map((t) => (
            <li key={t.id} style={teamStyle(t)}>
              <TeamBadge team={t} className="crest-sm" />
              <div className="queue-name">
                {t.name}
                <small className="muted">{t.manager}</small>
              </div>
              <div className="rival-stats">
                <b>{t.squad.length}</b> <span>players</span>
              </div>
              <div className="rival-stats">
                <b>{shortMoney(t.left ?? t.spent, currency)}</b> <span>{t.left != null ? "left" : "spent"}</span>
              </div>
            </li>
          ))}
      </ul>
    </section>
  );
}

function Dashboard({ teamId }) {
  const { state, current, teams, teamById, tiers, pool, draw } = useAuction();
  const team = teamById[teamId];

  // Check the sign-in is still valid (the admin may have changed the password).
  useEffect(() => {
    const check = () => api("/manager/me", { as: "manager" }).catch(() => {});
    check();
    const onShow = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  // The team in this sign-in no longer exists.
  useEffect(() => {
    if (!team) setToken(null, "manager");
  }, [team]);
  if (!team) return <Loading />;

  const currency = state.auction.currency;
  const list = pool.filter((p) => p.status === "available" && p.id !== current?.id); // in the order they come up
  const unsold = pool.filter((p) => p.status === "unsold" && p.id !== current?.id);
  const used = team.budget ? Math.min(100, (team.spent / team.budget) * 100) : null;

  return (
    <main className="page page-wide manager" style={teamStyle(team)}>
      <header className="team-hero">
        <TeamBadge team={team} className="crest-xl" />
        <div>
          <div className="team-hero-tag">Manager dashboard</div>
          <h1>{team.name}</h1>
          <div className="team-hero-manager">Signed in as {team.manager}</div>
        </div>
        <dl className="team-stats">
          <div>
            <dt>Players</dt>
            <dd><SquadCount team={team} /></dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd>{money(team.spent, currency)}</dd>
          </div>
          {team.left != null && (
            <div>
              <dt>Left</dt>
              <dd>{money(team.left, currency)}</dd>
            </div>
          )}
        </dl>
        {used != null && (
          <div className="hero-budget" title={`${Math.round(used)}% of budget used`}>
            <span style={{ width: `${used}%` }} />
          </div>
        )}
        <button className="btn btn-small hero-signout" onClick={() => setToken(null, "manager")}>
          Sign out
        </button>
      </header>

      {team.over > 0 && (
        <div className="afford is-over must-sell">
          You have {plural(team.over, "player")} too many. The most is {team.max}. Tell the admin which player to give up.
        </div>
      )}
      {team.mustSell && (
        <div className="afford is-over must-sell">
          You still need {plural(team.needs, "player")} but have only {money(team.left, currency)} left. Tell the admin which player to sell back.
        </div>
      )}

      <div className="manager-grid">
        <div className="manager-col">
          {current ? (
            <OnTheBlock
              key={current.id}
              player={current}
              myTeam={team}
              teamById={teamById}
              tier={tiers[current.id]}
              currency={currency}
            />
          ) : (
            <section className="panel block-card block-waiting">
              <SoccerBall className="ball-spin" />
              <div>
                <h2>{draw.open ? "The iconic draw is on" : "Waiting for the next player"}</h2>
                <p className="muted">
                  {draw.open ? "Each iconic player goes to a random team." : `${plural(list.length, "player")} left in the pool.`}
                </p>
              </div>
            </section>
          )}
          <ComingUp list={list} unsold={unsold} team={team} currency={currency} />
        </div>
        <div className="manager-col">
          <section>
            <div className="panel-head">
              <h3>
                My squad <span className="count">{team.squad.length}</span>
              </h3>
            </div>
            <Pitch team={team} currency={currency} />
          </section>
          <Rivals teams={teams} myTeam={team} currency={currency} />
        </div>
      </div>
    </main>
  );
}

export default function Manager() {
  const token = useToken("manager");
  const { state, teams } = useAuction();
  if (!state) return <Loading />;
  const teamId = teamIdFromToken(token);
  if (!teamId) return <ManagerLogin teams={teams} title={state.auction.title} />;
  return <Dashboard teamId={teamId} />;
}
