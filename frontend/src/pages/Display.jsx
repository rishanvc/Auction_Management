import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuction } from "../store";
import { api, useToken } from "../api";
import { useAuctioneer } from "../auctioneer";
import { Arena, PositionPitch } from "./Arena";
import EmergencyShow from "./EmergencyShow";
import Finale, { Fireworks } from "./Finale";
import Opening from "./Opening";
import IconicDraw, { DrawTools } from "./IconicDraw";
import { ControlsSignIn, NextActions, NoBidActions, TeamPopup } from "./LiveControls";
import {
  Avatar,
  ExpandIcon,
  FutCard,
  GavelIcon,
  LeagueLogo,
  Loading,
  LockIcon,
  PositionBadge,
  SoccerBall,
  SquadCount,
  TeamBadge,
  useToast,
} from "../components";
import { useLitTeam } from "../draw";
import { money, paid, plural, shortMoney, teamStyle } from "../format";
import { positionInfo, splitName } from "../football";
import { launchBurst, launchConfetti, useCountUp } from "../effects";

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

/** `plain`: the auction hasn't started or is over, or the iconic draw or the emergency players are on screen, so the auction's own numbers step aside. */
function BroadcastBar({ counts, current, controlsOn, toggleControls, openIconic, plain, children }) {
  const done = counts.sold + counts.unsold;
  const remaining = counts.available - (current?.status === "available" ? 1 : 0); // still to come after this player
  const pct = counts.total ? (done / counts.total) * 100 : 0;
  return (
    <div className="broadcast-bar">
      <span className="live-pill">Live</span>
      {plain ? (
        <span className="bar-space" />
      ) : (
        <>
          <span className="bar-left"><b>{remaining}</b> remaining</span>
          <div className="bar-progress" title={`${done} of ${counts.total} done`}>
            <span style={{ width: `${pct}%` }} />
            <i style={{ left: `min(${pct}%, 100% - 10px)`, rotate: `${pct * 22}deg` }}>
              <SoccerBall />
            </i>
          </div>
          <div className="bar-stats">
            <span><b>{counts.sold}</b> sold</span>
            <span><b>{counts.unsold}</b> unsold</span>
          </div>
        </>
      )}
      {children}
      <div className="bar-actions">
        {openIconic && (
          <button className="btn btn-gold btn-small" onClick={openIconic}>
            {!controlsOn && <LockIcon />} Iconic draw
          </button>
        )}
        <button
          className={`btn btn-icon ${controlsOn ? "is-on" : ""}`}
          onClick={toggleControls}
          aria-pressed={controlsOn}
          title={controlsOn ? "Hide auction controls" : "Auction controls"}
          aria-label="Auction controls"
        >
          <LockIcon open={controlsOn} />
        </button>
        <button className="btn btn-icon" onClick={toggleFullscreen} title="Full screen" aria-label="Full screen">
          <ExpandIcon />
        </button>
      </div>
    </div>
  );
}

function SoldBand({ player, team, currency, live }) {
  const price = useCountUp(player.sold_price, Math.min(player.base_price, player.sold_price), live);
  return (
    <div className="result-band sold" style={teamStyle(team)}>
      <div className="band-stamp">
        <GavelIcon />
        Sold
      </div>
      <div className="band-team">
        <TeamBadge team={team} className="crest-lg" />
        <div>
          <small>Signed by</small>
          <b>{team.name}</b>
          <span>{team.manager}</span>
        </div>
      </div>
      <div className="band-price">
        <small>Sold for</small>
        <b>{money(price, currency)}</b>
      </div>
    </div>
  );
}

// These times are also in styles.css: the "drop-in" landing, and .sold-hit.
const LAND_MS = 680;
const HIT_MS = 1150;

/** The hammer falls: the whole screen for a moment, in the buyer's colour. */
function SoldHit() {
  return (
    <div className="sold-hit" aria-hidden="true">
      <i />
      <i />
      <i />
      <b>
        <GavelIcon />
        Sold
      </b>
    </div>
  );
}

/** `sale` is set only on the auctioneer's device. */
function Spotlight({ player, team, tier, currency, sale }) {
  const lastStatus = useRef(player.status);
  const [moment, setMoment] = useState(false); // a result that happened while this screen watched
  const latestTeam = useRef(team);
  latestTeam.current = team;
  const card = useRef(null);

  // Sparks as the card of a new player lands.
  useEffect(() => {
    if (player.status !== "available") return;
    const timer = setTimeout(() => {
      const { left, width, bottom } = card.current.getBoundingClientRect();
      launchBurst(left + width / 2, bottom, ["#ffd23f", "#ffffff", "#ffe9a8"], 80);
    }, LAND_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The result comes in: the hammer, confetti, and sparks on the buyer's box, once.
  useEffect(() => {
    const before = lastStatus.current;
    lastStatus.current = player.status;
    if (before === player.status) return;
    if (player.status === "available") {
      setMoment(false);
      return;
    }
    const buyer = latestTeam.current;
    setMoment(true);
    if (player.status === "sold" && buyer) launchConfetti([buyer.color, "#ffffff", "#ffc940", buyer.color]);
    const sparks = setTimeout(() => {
      const box = buyer && document.querySelector(`[data-team="${buyer.id}"]`)?.getBoundingClientRect();
      if (box && player.status === "sold") launchBurst(box.left + box.width / 2, box.top + box.height / 2, [buyer.color, "#ffffff", "#ffc940"], 120);
    }, HIT_MS);
    const timer = setTimeout(() => setMoment(false), 2600);
    return () => {
      clearTimeout(sparks);
      clearTimeout(timer);
    };
  }, [player.status]);

  const { first, last } = splitName(player.name);
  const sold = player.status === "sold" && team;
  const unsold = player.status === "unsold";
  let i = 0; // stagger order for the info column

  return (
    <div className={`stage ${sold ? "is-sold" : ""} ${unsold ? "is-unsold" : ""} ${moment ? "is-moment" : ""}`} style={teamStyle(team)}>
      {moment && sold && <div className="moment-flash" />}
      {moment && sold && <SoldHit />}
      {!sold && !unsold && <PositionPitch position={player.position} />}
      <div className={`card-slot tier-${tier}`} ref={card}>
        <div className="card-beam" />
        <div className="card-ground">
          <i className="shock" />
          <i className="shock" />
        </div>
        <div className="reveal-burst" />
        <div className="card-float">
          <FutCard player={player} tier={tier} />
        </div>
        {sold && <div className="card-stamp">Sold</div>}
        {unsold && <div className="card-stamp is-unsold">Unsold</div>}
      </div>

      <div className="spot-info">
        <div className="spot-tags" style={{ "--i": i++ }}>
          <PositionBadge position={player.position} />
          {player.position.toUpperCase() !== positionInfo(player.position).code && player.position}
        </div>
        <h1 className="spot-name" style={{ "--i": i++ }}>
          {first && <span className="first">{first}</span>}
          <span className={`last ${/[^\u0000-\u024f]/.test(last) ? "is-tall" : ""}`}>{last}</span>
        </h1>

        {sold ? (
          <SoldBand player={player} team={team} currency={currency} live={moment} />
        ) : unsold ? (
          <div className="result-band unsold">
            <div className="band-stamp">Unsold</div>
            <p>No bids this time. May return later.</p>
          </div>
        ) : (
          <>
            {player.age != null && (
              <dl className="spot-facts" style={{ "--i": i++ }}>
                <Fact label="Age" value={player.age} />
              </dl>
            )}
            <div style={{ "--i": i++ }}>
              <div className="price-tag">
                <i className="coin" />
                <small>Base price</small>
                <b>{money(player.base_price, currency)}</b>
              </div>
            </div>
            {player.notes && (
              <p className="spot-notes" style={{ "--i": i++ }}>
                {player.notes}
              </p>
            )}
          </>
        )}
        {sale && !sale.bidding && <NextActions sale={sale} player={player} />}
      </div>
      {sale?.bidding && <NoBidActions sale={sale} />}
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Waiting({ state, counts, teams, teamById, sale }) {
  const currency = state.auction.currency;
  const sold = state.players.filter((p) => p.status === "sold" && !p.iconic);
  const spent = sold.reduce((sum, p) => sum + p.sold_price, 0);
  const record = sold.reduce((best, p) => (!best || p.sold_price > best.sold_price ? p : best), null);
  const onlyDraw = counts.available === 0 && counts.unsold === 0 && counts.toDraw > 0;
  const toDraw = counts.toDraw > 0 && `${plural(counts.toDraw, "iconic player")} to draw`;

  return (
    <div className="stage is-empty">
      <div className="waiting">
        <div className="waiting-logo">
          <i className="rays" />
          <LeagueLogo title={state.auction.title} />
        </div>
        <div className="waiting-text">
          <div className="waiting-title">{onlyDraw ? "Iconic draw" : counts.total === 0 ? "Squads loading" : "Next player"}</div>
          <p className="waiting-sub">
            {onlyDraw
              ? toDraw
              : counts.total === 0
                ? "The admin is adding players"
                : [`${plural(counts.available, "player")} waiting in the pool`, toDraw].filter(Boolean).join(" · ")}
          </p>
          {counts.sold > 0 && (
            <div className="stat-tiles stagger">
              <div className="stat-tile" style={{ "--i": 0 }}>
                <small>Signed</small>
                <b>{counts.sold}</b>
              </div>
              <div className="stat-tile" style={{ "--i": 1 }}>
                <small>Total spent</small>
                <b>{shortMoney(spent, currency)}</b>
              </div>
              {record && (
                <div className="stat-tile gold" style={{ "--i": 2 }}>
                  <small>Record signing</small>
                  <b>{shortMoney(record.sold_price, currency)}</b>
                  <span>
                    {record.name} → {teamById[record.team_id]?.name}
                  </span>
                </div>
              )}
            </div>
          )}
          {sale && counts.total + counts.toDraw > 0 && <NextActions sale={sale} />}
        </div>
      </div>
    </div>
  );
}

/**
 * For viewers a tile links to the team's page. For the auctioneer it's a button: it picks the buyer
 * while bidding on `player`, and otherwise opens the team's players to sell one back.
 * `grand`: the auction is over, so the tiles are bigger and show every player's face.
 */
function TeamStrip({ teams, currency, highlight, draw: { scene, landed }, sale, player, grand }) {
  const spinning = scene?.phase === "spin";
  return (
    <div className={`team-strip ${spinning ? "is-spinning" : ""} ${grand ? "is-grand" : ""}`}>
      {teams.map((team, n) => {
        const used = team.budget ? Math.min(100, (team.spent / team.budget) * 100) : null;
        const buying = sale && player;
        const opens = buying || (sale && !scene && team.canGive.length > 0);
        const Tile = !sale ? Link : opens ? "button" : "div";
        const picked = sale?.teamId === team.id;
        const action = !sale
          ? { to: `/teams/${team.id}` }
          : opens && { type: "button", onClick: () => (picked ? sale.cancel() : sale.setTeamId(team.id)), "aria-pressed": picked };
        const look = [
          team.id === highlight && "is-highlight",
          team.id === landed && "is-landed",
          spinning && !scene.teamIds.includes(team.id) && "is-out",
          picked && "is-picked",
          buying && (!sale.canAfford(team) || sale.isBarred(team) || team.full) && "is-over",
        ];
        const flag = player?.barred.includes(team.id) ? "Can't buy again" : team.warning || (player && team.full && "Team full");
        return (
          <div key={team.id} data-team={team.id} className={`tile-slot ${picked ? "is-open" : ""}`} style={{ ...teamStyle(team), "--i": n }}>
            <Tile className={["team-tile", ...look].filter(Boolean).join(" ")} {...(action || {})}>
              <TeamBadge team={team} className="crest-md" />
              <div className="tile-name">{team.name}</div>
              <div className="tile-count">
                <b><SquadCount team={team} /></b>
                <span>{team.squad.length === 1 ? "Player" : "Players"}</span>
              </div>
              <div className="tile-manager">{team.manager}</div>
              {grand && (
                <div className="tile-faces" style={{ "--across": Math.max(5, Math.ceil(team.squad.length / 2)) }} aria-hidden="true">
                  {team.squad.map((p, k) => (
                    <span key={p.id} style={{ "--k": k }}>
                      <Avatar player={p} />
                    </span>
                  ))}
                </div>
              )}
              <div className="tile-money">
                <span>
                  <b>{shortMoney(team.spent, currency)}</b> spent
                </span>
                {team.left != null && (
                  <span>
                    <b>{shortMoney(team.left, currency)}</b> left
                  </span>
                )}
              </div>
              {used != null && (
                <div className="budget-bar">
                  <span style={{ width: `${used}%` }} />
                </div>
              )}
            </Tile>
            {flag && !picked && <span className="tile-flag">{flag}</span>}
            {picked && opens && <TeamPopup key={player ? "bidding" : "between"} sale={sale} player={player} currency={currency} />}
          </div>
        );
      })}
    </div>
  );
}

function Ticker({ state, teamById }) {
  const currency = state.auction.currency;
  const recent = state.players
    .filter((p) => p.status === "sold")
    .sort((a, b) => (a.sold_at < b.sold_at ? 1 : -1))
    .slice(0, 12);
  const items = (copy) =>
    recent.length
      ? recent.map((p) => {
          const team = teamById[p.team_id];
          return (
            <span key={`${copy}-${p.id}`} className="ticker-item" style={teamStyle(team)} aria-hidden={copy > 0}>
              <span className="dot" />
              {p.name} <span className="arrow">→</span> {team?.name} <b>{paid(p, currency)}</b>
            </span>
          );
        })
      : [
          <span key={`${copy}-welcome`} className="ticker-item" aria-hidden={copy > 0}>
            Welcome to {state.auction.title} <span className="arrow">·</span> Four managers · One pool of players ·{" "}
            <b>Let the bidding begin</b>
          </span>,
        ];
  // Two copies side by side make the loop seamless.
  return (
    <div className="ticker">
      <div className="ticker-label">
        <GavelIcon /> {recent.length ? "Latest signings" : "Live"}
      </div>
      <div className="ticker-window">
        <div className="ticker-track" style={{ "--duration": `${Math.max(25, recent.length * 9)}s` }}>
          {items(0)}
          {items(1)}
        </div>
      </div>
    </div>
  );
}

const CONTROLS_KEY = "auction-live-controls";

export default function Display() {
  const { state, current, teams, teamById, counts, tiers, iconic, emergency, draw } = useAuction();
  const litTeam = useLitTeam(draw.scene);
  const [toast, notify] = useToast();
  const token = useToken("admin");
  const [hidden, setHidden] = useState(() => localStorage.getItem(CONTROLS_KEY) === "hidden");
  const [signIn, setSignIn] = useState(null); // null = closed, otherwise the message to show
  const [wantsDraw, setWantsDraw] = useState(false); // clicked before signing in
  const controlsOn = Boolean(token) && !hidden;

  useEffect(() => {
    if (token) api("/session").catch(() => {}); // a stale sign-in ends here
  }, [token]);

  const sale = useAuctioneer({
    enabled: controlsOn && !draw.scene,
    say(text, kind, error) {
      if (error?.status === 401) setSignIn("You've been signed out. Enter the password to carry on.");
      else if (kind) notify(text, kind); // sales are plain to see on this screen
    },
  });

  function showControls() {
    setHidden(false);
    localStorage.removeItem(CONTROLS_KEY);
  }

  function openIconic() {
    if (token) {
      showControls();
      sale.openIconic();
    } else {
      setWantsDraw(true);
      setSignIn("Enter the admin password to start the iconic draw.");
    }
  }

  function toggleControls() {
    setWantsDraw(false);
    if (!token) return setSignIn((open) => (open == null ? "" : null));
    localStorage.setItem(CONTROLS_KEY, controlsOn ? "hidden" : "shown");
    setHidden(controlsOn);
  }

  if (!state) return <Loading />;
  const currency = state.auction.currency;
  const controls = controlsOn ? sale : null;
  const drawing = !current && draw.open && iconic.length > 0;
  const alert = !current && state.auction.emergency_show && emergency.length > 0;
  const finished = !current && !drawing && !alert && counts.total > 0 && !counts.available && !counts.unsold && !counts.toDraw;
  // Nobody has a player yet: the auction hasn't started.
  const opening = !current && !drawing && !alert && counts.total > 0 && !counts.unsold && teams.every((t) => !t.squad.length);
  return (
    <main className="display">
      {!drawing && !alert && (
        <Arena
          team={current?.status === "sold" ? teamById[current.team_id] : null}
          dark={current?.status === "unsold"}
          cue={finished ? "end" : current?.id}
        />
      )}
      {finished && <Fireworks colors={teams.map((t) => t.color)} />}
      <BroadcastBar
        counts={counts}
        current={current}
        openIconic={counts.toDraw > 0 && !draw.open && (current || !controls) ? openIconic : null}
        controlsOn={controlsOn}
        toggleControls={toggleControls}
        plain={drawing || alert || finished || opening}
      >
        {drawing && controls && <DrawTools players={iconic} draw={draw} sale={controls} />}
        {alert && controls && (
          <div className="draw-tools">
            <button className="btn btn-ghost" onClick={() => controls.show(null)} disabled={controls.busy}>
              Close
            </button>
            {controls.waiting.length > 0 && (
              <button className="btn btn-primary" onClick={controls.next} disabled={controls.busy}>
                Next player →
              </button>
            )}
          </div>
        )}
      </BroadcastBar>
      {signIn != null && !token && (
        <ControlsSignIn
          message={signIn}
          onClose={(signedIn) => {
            setSignIn(null);
            setWantsDraw(false);
            showControls();
            if (signedIn && wantsDraw) sale.openIconic();
          }}
        />
      )}
      {current ? (
        <Spotlight
          key={current.id}
          player={current}
          team={teamById[current.team_id]}
          tier={tiers[current.id]}
          currency={currency}
          sale={controls}
        />
      ) : drawing ? (
        <IconicDraw players={iconic} teamById={teamById} draw={draw} litTeam={litTeam} sale={controls} />
      ) : alert ? (
        <EmergencyShow players={emergency} tiers={tiers} />
      ) : finished ? (
        <Finale
          teams={teams}
          signed={counts.sold}
          spent={state.players.reduce((sum, p) => sum + (p.status === "sold" && !p.iconic ? p.sold_price : 0), 0)}
          currency={currency}
        />
      ) : opening ? (
        <Opening
          title={state.auction.title}
          teams={teams}
          players={counts.total}
          iconic={counts.toDraw}
          currency={currency}
          sale={controls}
        />
      ) : (
        <Waiting state={state} counts={counts} teams={teams} teamById={teamById} sale={controls} />
      )}
      {!opening && (
        <TeamStrip
          teams={teams}
          currency={currency}
          highlight={current?.status === "sold" ? current.team_id : litTeam}
          draw={draw}
          sale={controls}
          player={current?.status === "available" ? current : null}
          grand={finished}
        />
      )}
      <Ticker state={state} teamById={teamById} />
      {toast}
    </main>
  );
}
