// What surrounds a player on the Live screen: the stadium behind everything, and a small pitch showing where he plays.
import { SoccerBall } from "../components";
import { positionInfo } from "../football";
import { teamStyle } from "../format";

const MOTES = Array.from({ length: 9 }, (_, i) => ({
  left: `${(i * 41 + 7) % 100}%`,
  "--size": `${2 + ((i * 5) % 4)}px`,
  "--time": `${9 + ((i * 7) % 8)}s`,
  "--wait": `${-((i * 13) % 16)}s`,
}));

const CAMERAS = Array.from({ length: 6 }, (_, i) => ({
  left: `${(i * 29 + 4) % 97}%`,
  top: `${(i * 37 + 12) % 82}%`,
  "--time": `${3.4 + ((i * 3) % 5) * 0.7}s`,
  "--wait": `${-((i * 1.7) % 6)}s`,
}));

// Mowing stripes, wider the nearer they are.
const stripe = (i) => 400 * (i / 9) ** 1.9;

/** `team`: the lights take this team's colour. `cue`: when it changes, the lights go down and come back up. */
export function Arena({ team, cue, dark }) {
  return (
    <div className={`arena ${team ? "is-team" : ""} ${dark ? "is-dark" : ""}`} style={teamStyle(team)} aria-hidden="true">
      <div className="arena-seats" />
      <svg className="arena-floor" viewBox="0 0 1600 400" preserveAspectRatio="none">
        {Array.from({ length: 9 }, (_, i) => (
          <rect key={i} y={stripe(i)} width="1600" height={stripe(i + 1) - stripe(i) + 0.5} fill={i % 2 ? "#0b4a28" : "#0e5a31"} />
        ))}
        <g fill="none" stroke="#fff" strokeOpacity="0.22">
          <path d="M0 118H1600" strokeWidth="4" />
          <ellipse cx="800" cy="118" rx="430" ry="78" strokeWidth="4" />
          <path d="M250 0L-420 400M1350 0L2020 400" strokeWidth="5" />
        </g>
      </svg>
      <div className="arena-shade" />
      <div className="arena-crowd">
        <div className="arena-twinkle" />
        {CAMERAS.map((style, i) => (
          <i key={i} style={style} />
        ))}
      </div>
      <div className="arena-boards" />
      <div className="arena-beam" />
      <div className="arena-beam is-right" />
      {MOTES.map((style, i) => (
        <i key={i} className="arena-mote" style={style} />
      ))}
      <div key={cue} className="arena-cue" />
    </div>
  );
}

// Where each line plays on a pitch 68 wide and 100 long, attacking upwards: the zone, and the spot in it.
const ZONES = {
  GK: { y: 84, height: 16, spot: 92 },
  DEF: { y: 63, height: 21, spot: 74 },
  MID: { y: 37, height: 26, spot: 50 },
  FWD: { y: 8, height: 24, spot: 20 },
};

/** A tilted pitch with the player's part of it lit up and a ball bouncing there. */
export function PositionPitch({ position }) {
  const zone = ZONES[positionInfo(position).line];
  if (!zone) return null;
  return (
    <div className="spot-pitch" aria-hidden="true">
      <div className="spot-pitch-board">
        <div className="zone" style={{ top: `${zone.y}%`, height: `${zone.height}%` }} />
        <svg viewBox="0 0 68 100">
          <g fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="0.7">
            <rect x="1" y="1" width="66" height="98" />
            <path d="M1 50H67M14 1V16H54V1M14 99V84H54V99M25 1V6H43V1M25 99V94H43V99" />
            <circle cx="34" cy="50" r="9" />
            <path d="M27 16A9 9 0 0 0 41 16M27 84A9 9 0 0 1 41 84" />
          </g>
        </svg>
        <div className="spot-pitch-mark" style={{ top: `${zone.spot}%` }}>
          <i />
          <i />
          <div className="spot-pitch-pin">
            <SoccerBall />
          </div>
        </div>
      </div>
    </div>
  );
}
