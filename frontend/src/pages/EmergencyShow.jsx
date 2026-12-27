// Between the iconic draw and the first auction player, on the Live screen: a red alert, then the emergency players crash in and stay.
import { useEffect, useRef } from "react";
import { FutCard } from "../components";
import { launchBurst } from "../effects";
import { splitName } from "../football";
import { plural } from "../format";

// The same times are in styles.css, as --alarm, --each and the length of "crash".
const ALARM_MS = 2300;
const EACH_MS = 650;
const CRASH_MS = 480;
const SPARKS = ["#ff2d42", "#ffd23f", "#ffffff", "#ff7b7b"];

const EMBERS = Array.from({ length: 22 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  "--size": `${3 + ((i * 7) % 5)}px`,
  "--time": `${5 + ((i * 5) % 6)}s`,
  "--wait": `${-((i * 11) % 10)}s`,
}));

function Siren() {
  return (
    <svg className="siren" viewBox="0 0 64 64" aria-hidden="true">
      <path className="siren-light" d="M14 44V32a18 18 0 0 1 36 0v12z" />
      <path className="siren-shine" d="M21 40v-8a11 11 0 0 1 8-10.6" />
      <rect className="siren-base" x="8" y="44" width="48" height="11" rx="4" />
    </svg>
  );
}

/** Yellow and black warning tape, printed with the title and running across the whole stage. */
function Tape({ text, className }) {
  return (
    <div className={`tape ${className}`}>
      <div>{`${text} ⚠ `.repeat(16)}</div>
    </div>
  );
}

export default function EmergencyShow({ players, tiers }) {
  const cards = useRef([]);
  const ids = players.map((p) => p.id).join();
  const solo = players.length === 1;
  const title = plural(players.length, "Emergency player").replace(/^\d+ /, "");

  // Sparks fly as each card hits the floor.
  useEffect(() => {
    const timers = cards.current.slice(0, players.length).map((card, i) =>
      setTimeout(() => {
        const { left, top, width, height } = card.getBoundingClientRect();
        launchBurst(left + width / 2, top + height * 0.85, SPARKS, 130);
      }, ALARM_MS + i * EACH_MS + CRASH_MS),
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const band = (
    <div className="sos-band">
      <Siren />
      <span>{title}</span>
    </div>
  );

  return (
    <div className={`sos ${solo ? "is-solo" : ""}`} style={{ "--n": players.length }}>
      <div className="sos-sky" aria-hidden="true">
        <div className="sos-beam" />
        <div className="sos-beam is-right" />
        {EMBERS.map((style, i) => (
          <i key={i} className="ember" style={style} />
        ))}
      </div>
      <div className="sos-alarm" aria-hidden="true">
        <Tape text={title} className="is-up" />
        <Tape text={title} className="is-down" />
        <div className="sos-call">
          <Siren />
          <b>{title}</b>
        </div>
      </div>

      {!solo && <div className="sos-head">{band}</div>}
      <div className="sos-cards">
        {players.map((p, i) => {
          const { first, last } = splitName(p.name);
          return (
            <div key={p.id} className="sos-cell" style={{ "--i": i }}>
              <div className="sos-card" ref={(el) => (cards.current[i] = el)}>
                <i className="shock" />
                <i className="shock" />
                <i className="sos-pulse" />
                <div className="sos-crash">
                  <div className="sos-float">
                    <FutCard player={p} tier={tiers[p.id]} />
                  </div>
                </div>
              </div>
              <div className="sos-info">
                <h1 className="spot-name">
                  {first && <span className="first">{first}</span>}
                  <span className={`last ${/[^\u0000-\u024f]/.test(last) ? "is-tall" : ""}`}>{last}</span>
                </h1>
                <svg className="heartbeat" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true">
                  <path pathLength="100" d="M0 30H150l12-8 12 8h20l10 10 14-38 16 54 12-26h24l14-10 14 10H400l10 8 14-34 14 48 12-22h20l12-8 12 8h106" />
                </svg>
                {solo && band}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
