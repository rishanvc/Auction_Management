// The iconic draw on the Live screen: one click sends every iconic player to a random team, shown one by one.
import { useEffect, useLayoutEffect, useRef } from "react";
import { FutCard, TeamBadge } from "../components";
import { REEL_STEPS, reelPosition, reelTeam, TIMES } from "../draw";
import { launchBurst, launchConfetti, reducedMotion } from "../effects";
import { splitName } from "../football";
import { teamStyle } from "../format";
import { ConfirmButton } from "./LiveControls";

const EMBERS = Array.from({ length: 24 }, (_, i) => ({
  left: `${(i * 41 + 7) % 100}%`,
  "--size": `${3 + ((i * 7) % 5)}px`,
  "--time": `${6 + ((i * 5) % 7)}s`,
  "--wait": `${-((i * 13) % 12)}s`,
}));

/** Turning light and rising sparks behind everything, in the colour of the team that's lit up. */
function Sky() {
  return (
    <div className="draw-sky" aria-hidden="true">
      <div className="draw-rays" />
      {EMBERS.map((style, i) => (
        <i key={i} className="ember" style={style} />
      ))}
    </div>
  );
}

/** The team names rolling past, like a slot machine. */
function Reel({ scene, teamById }) {
  const strip = useRef(null);
  useLayoutEffect(() => {
    let raf;
    const frame = () => {
      const at = reelPosition(scene);
      strip.current.style.setProperty("--at", at);
      if (at < REEL_STEPS) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [scene]);
  return (
    <div className="reel" aria-hidden="true">
      <div className="reel-strip" ref={strip}>
        {Array.from({ length: REEL_STEPS + 3 }, (_, i) => {
          const team = teamById[reelTeam(scene, i - 1)];
          return (
            <div key={i} className="reel-row" style={teamStyle(team)}>
              <TeamBadge team={team} className="reel-badge" />
              <b>{team.name}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One player's turn: the card drops in, the reel spins, the team is revealed and the card flies down to it. */
function Turn({ player, scene, teamById }) {
  const { phase } = scene;
  const winner = teamById[scene.winner];
  const card = useRef(null);
  const revealed = phase === "reveal" || phase === "fly";
  const { first, last } = splitName(player.name);

  useEffect(() => {
    if (phase !== "reveal") return;
    const { left, top, width, height } = card.current.getBoundingClientRect();
    const colors = [winner.color, "#ffffff", "#ffc940", winner.color];
    launchBurst(left + width / 2, top + height / 2, colors);
    launchConfetti(colors, 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useLayoutEffect(() => {
    const tile = phase === "fly" && document.querySelector(`[data-team="${scene.winner}"]`);
    if (!tile || reducedMotion()) return;
    const from = card.current.getBoundingClientRect();
    const to = tile.getBoundingClientRect();
    const x = to.left + to.width / 2 - from.left - from.width / 2;
    const y = to.top + to.height / 2 - from.top - from.height / 2;
    const flight = card.current.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${x * 0.25}px, ${y * 0.1 - 40}px) scale(0.8) rotate(-8deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${x}px, ${y}px) scale(0.12) rotate(14deg)`, opacity: 0.6 },
      ],
      { duration: TIMES.fly, easing: "ease-in", fill: "forwards" },
    );
    return () => flight.cancel();
  }, [phase, scene.winner]);

  return (
    <>
      {revealed && <div className="draw-flash" />}
      <div className={`draw-turn is-${phase}`}>
        <div className="draw-card" ref={card}>
          {revealed && (
            <>
              <i className="shock" />
              <i className="shock" />
            </>
          )}
          <div className="draw-card-face">
            <FutCard player={player} tier="special" />
          </div>
        </div>
        <div className="draw-info">
          <h1 className="spot-name">
            {first && <span className="first">{first}</span>}
            <span className={`last ${/[^\u0000-\u024f]/.test(last) ? "is-tall" : ""}`}>{last}</span>
          </h1>
          <div className="draw-result" role="status">
            {phase === "spin" && <Reel scene={scene} teamById={teamById} />}
            {revealed && (
              <div className="draw-winner">
                <TeamBadge team={winner} className="crest-xl" />
                <b>{winner.name}</b>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** Before and after the show: all the cards side by side. `sale` is set only on the auctioneer's device. */
function Cards({ players, teamById, counting, sale }) {
  const anyDrawn = players.some((p) => p.status === "sold");
  const waiting = players.some((p) => p.status !== "sold");
  return (
    <>
      <div className="iconic-title">Iconic draw</div>
      <div className={`iconic-cards ${counting ? "is-shuffling" : ""}`} style={{ "--n": players.length }}>
        {players.map((p, i) => {
          const team = teamById[p.team_id];
          return (
            <div key={p.id} className={`iconic-cell ${team ? "is-won" : ""}`} style={{ ...teamStyle(team), "--i": i, "--side": i % 2 ? 1 : -1 }}>
              <div className="iconic-card">
                <FutCard player={p} tier="special" />
              </div>
              <b className="iconic-name">{p.name}</b>
              {anyDrawn && (
                <div className="iconic-slot">
                  {team && (
                    <>
                      <TeamBadge team={team} className="crest-sm" />
                      <b>{team.name}</b>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {sale && waiting && (
        <button className="btn btn-gold draw-go" onClick={sale.drawIconic} disabled={sale.busy || counting}>
          Draw
        </button>
      )}
      {counting && (
        <div className="draw-count" aria-hidden="true">
          {[3, 2, 1].map((n, i) => (
            <b key={n} style={{ "--i": i }}>
              {n}
            </b>
          ))}
        </div>
      )}
    </>
  );
}

/** `litTeam` is the team lit up while the reel spins. */
export default function IconicDraw({ players, teamById, draw, litTeam, sale }) {
  const { scene, finale } = draw;
  const player = scene && scene.phase !== "count" && players.find((p) => p.id === scene.id);

  // Everyone has a team: confetti in all their colours, three times.
  useEffect(() => {
    if (!finale) return;
    const colors = [...players.map((p) => teamById[p.team_id]?.color).filter(Boolean), "#ffffff", "#ffc940"];
    const timers = [100, 900, 1700].map((wait) => setTimeout(() => launchConfetti(colors, 150), wait));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finale]);

  return (
    <div className={`iconic ${player ? "is-turn" : ""} ${finale ? "is-finale" : ""}`} style={teamStyle(teamById[litTeam])}>
      <Sky />
      {player ? (
        <Turn key={player.id} player={player} scene={scene} teamById={teamById} />
      ) : (
        <Cards key={finale ? "after" : "before"} players={players} teamById={teamById} counting={Boolean(scene)} sale={sale} />
      )}
    </div>
  );
}

/** The other draw buttons. They sit in the top bar, away from the cards. */
export function DrawTools({ players, draw, sale }) {
  if (draw.scene) {
    return (
      <div className="draw-tools">
        <button className="btn btn-ghost" onClick={draw.skip}>
          Skip
        </button>
      </div>
    );
  }
  const allDrawn = players.every((p) => p.status === "sold");
  return (
    <div className="draw-tools">
      {players.some((p) => p.status === "sold") && (
        <ConfirmButton label="Redo the draw" sureLabel="Click again to redo" onConfirm={sale.redoIconic} disabled={sale.busy} />
      )}
      <button className="btn btn-ghost" onClick={() => sale.show(null)} disabled={sale.busy}>
        Close
      </button>
      {allDrawn &&
        (sale.emergency.length > 0 ? (
          <button className="btn btn-alert" onClick={sale.showEmergency} disabled={sale.busy}>
            Emergency player{sale.emergency.length > 1 && "s"} →
          </button>
        ) : (
          sale.waiting.length > 0 && (
            <button className="btn btn-primary" onClick={sale.next} disabled={sale.busy}>
              Next player →
            </button>
          )
        ))}
    </div>
  );
}
