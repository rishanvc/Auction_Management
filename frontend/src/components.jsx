import { useCallback, useEffect, useId, useState } from "react";
import { initials, shade, teamStyle, textOn } from "./format";
import { positionInfo } from "./football";

export function Avatar({ player, className = "" }) {
  const [broken, setBroken] = useState(null);
  const url = player.photo_url;
  if (url && broken !== url) {
    return <img className={`avatar ${className}`} src={url} alt="" loading="lazy" decoding="async" onError={() => setBroken(url)} />;
  }
  return (
    <div className={`avatar avatar-initials ${className}`} aria-hidden="true">
      <span>{initials(player.name)}</span>
    </div>
  );
}

const BALL_PATCH = "M50.0 46.0 L57.6 51.5 L54.7 60.5 L45.3 60.5 L42.4 51.5Z";
const BALL_SEAMS =
  "M50.0 46.0 L50.0 39.5 L43.0 34.7 M50.0 39.5 L57.0 34.7 M57.6 51.5 L63.8 49.5 L66.2 41.4 M63.8 49.5 L70.5 54.7 M54.7 60.5 L58.5 65.7 L67.0 65.5 M58.5 65.7 L55.7 73.7 M45.3 60.5 L41.5 65.7 L44.3 73.7 M41.5 65.7 L33.0 65.5 M42.4 51.5 L36.2 49.5 L29.5 54.7 M36.2 49.5 L33.8 41.4";

/** A shield in the team's colour with a football on it. */
export function Crest({ team, className = "" }) {
  const id = useId().replace(/:/g, "");
  if (!team) return null;
  const ink = textOn(team.color);
  return (
    <svg className={`crest ${className}`} viewBox="0 0 100 112" role="img" aria-label={`${team.name} crest`}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(team.color, 0.25)} />
          <stop offset="0.55" stopColor={team.color} />
          <stop offset="1" stopColor={shade(team.color, -0.45)} />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <path d="M50 4 L94 17 V54 C94 82 74 100 50 108 C26 100 6 82 6 54 V17 Z" />
        </clipPath>
      </defs>
      <path d="M50 4 L94 17 V54 C94 82 74 100 50 108 C26 100 6 82 6 54 V17 Z" fill={`url(#g${id})`} />
      <g clipPath={`url(#c${id})`} opacity="0.18">
        <path d="M-10 70 L110 10 V30 L-10 90 Z" fill="#fff" />
      </g>
      <path
        d="M50 11 L87 22 V54 C87 78 70 93 50 100 C30 93 13 78 13 54 V22 Z"
        fill="none"
        stroke={ink}
        strokeOpacity="0.45"
        strokeWidth="2.5"
      />
      <g fill="none" stroke={ink} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" opacity="0.92">
        <circle cx="50" cy="54" r="21" />
        <path d={BALL_SEAMS} />
        <path d={BALL_PATCH} fill={ink} />
      </g>
    </svg>
  );
}

/** The manager's photo ringed in the team's colour, with the shield in the corner. Without a photo, just the shield. */
export function TeamBadge({ team, className = "" }) {
  const [broken, setBroken] = useState(null);
  if (!team) return null;
  if (!team.photo_url || broken === team.photo_url) return <Crest team={team} className={className} />;
  return (
    <span className={`team-badge ${className}`} style={teamStyle(team)}>
      <img src={team.photo_url} alt={team.manager} onError={() => setBroken(team.photo_url)} />
      <Crest team={team} />
    </span>
  );
}

/** A football-game style card: the photo fills it, with the position at the bottom. */
export function FutCard({ player, tier = "gold", className = "" }) {
  const { code } = positionInfo(player.position);
  return (
    <div className={`fut tier-${tier} ${className}`}>
      <div className="fut-frame">
        <div className="fut-face">
          <div className="fut-pattern" aria-hidden="true" />
          <Avatar player={player} className="fut-avatar" />
          {code && <div className="fut-pos">{code}</div>}
          <div className="fut-shine" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

export function TeamChip({ team }) {
  if (!team) return null;
  return (
    <span className="team-chip" style={teamStyle(team)}>
      <Crest team={team} className="crest-xs" />
      {team.name}
    </span>
  );
}

export function StatusTag({ player, team }) {
  if (player.status === "sold") return <TeamChip team={team} />;
  if (player.iconic) return <span className="tag tag-iconic">Iconic</span>;
  if (player.emergency) return <span className="tag tag-emergency">Emergency player</span>;
  if (player.status === "unsold") return <span className="tag tag-unsold">Unsold</span>;
  return <span className="tag">Waiting</span>;
}

export function PositionBadge({ position }) {
  const { code, line } = positionInfo(position);
  if (!code) return null;
  return <span className={`pos-badge line-${line.toLowerCase()}`}>{code}</span>;
}

/** A classic black-and-white ball. */
export function SoccerBall({ className = "" }) {
  const pent = (cx, cy, r, rot = -90) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = ((rot + i * 72) * Math.PI) / 180;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
  const outer = [-90, -18, 54, 126, 198].map((deg) => {
    const a = (deg * Math.PI) / 180;
    return [50 + 47 * Math.cos(a), 50 + 47 * Math.sin(a), deg];
  });
  return (
    <svg className={`ball ${className}`} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="ball-shade" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.7" stopColor="#e6ebf2" />
          <stop offset="1" stopColor="#a9b4c4" />
        </radialGradient>
        <clipPath id="ball-clip">
          <circle cx="50" cy="50" r="46" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#ball-shade)" />
      <g clipPath="url(#ball-clip)" fill="#111827" stroke="#111827" strokeWidth="2.5" strokeLinejoin="round">
        <polygon points={pent(50, 50, 15)} />
        {outer.map(([x, y, deg]) => (
          <g key={deg}>
            <line x1={50 + 15 * Math.cos((deg * Math.PI) / 180)} y1={50 + 15 * Math.sin((deg * Math.PI) / 180)} x2={x} y2={y} />
            <polygon points={pent(x, y, 13, deg + 180 - 90 + 36)} />
          </g>
        ))}
      </g>
      <circle cx="50" cy="50" r="46" fill="none" stroke="#0b1220" strokeWidth="2" />
    </svg>
  );
}

export function GavelIcon({ className = "" }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m14.5 12.5-8 8a2.1 2.1 0 1 1-3-3l8-8" />
      <path d="m16 16 6-6" />
      <path d="m8 8 6-6" />
      <path d="m9 7 8 8" />
      <path d="m21 11-8-8" />
    </svg>
  );
}

export function LockIcon({ open, className = "" }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d={open ? "M8 11V7a4 4 0 0 1 7.5-2" : "M8 11V7a4 4 0 0 1 8 0v4"} />
    </svg>
  );
}

export function ExpandIcon({ className = "" }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

export function TrophyIcon({ className = "" }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </svg>
  );
}

/** The badge at menu-bar size. The originals are in the design folder. */
export function Logo() {
  return <img className="logo" src="/logo-small.png?v=2" alt="" />;
}

const LETTERED_NAME = "Niravilpuzha Super League";

/** The league's name as lettering. If Settings has another name, that is written as plain text. */
export function LeagueName({ title }) {
  if (title && title.trim().toLowerCase() !== LETTERED_NAME.toLowerCase()) {
    return <span className="league-text">{title}</span>;
  }
  return <img className="league-name" src="/league-name.png" alt={LETTERED_NAME} />;
}

/** The big badge. It has the league's name on it, so nothing is written underneath. */
export function LeagueLogo({ title }) {
  return <img className="league-logo" src="/logo.png?v=2" alt={title} />;
}

export function Loading() {
  return (
    <div className="loading">
      <SoccerBall className="ball-spin" />
      <span>Loading the auction…</span>
    </div>
  );
}

export function OfflineBanner({ offline }) {
  if (!offline) return null;
  return (
    <div className="offline" role="status">
      Lost connection to the server. Retrying… (the free server can take up to a minute to wake up)
    </div>
  );
}

/** A short message at the bottom of the screen. Returns [element to render, notify(text, kind)]. */
/** "7/10" until the team has the players it needs, then just the number. "11/10" in red with more than a team can have. */
export function SquadCount({ team }) {
  const outOf = team.over ? team.max : team.squad.length <= team.min ? team.min : 0;
  return (
    <>
      {team.over ? <span className="too-many">{team.squad.length}</span> : team.squad.length}
      {outOf > 0 && <small className="of-min">/{outOf}</small>}
    </>
  );
}

export function useToast() {
  const [toast, setToast] = useState(null);
  const notify = useCallback((text, kind = "ok") => setToast({ text, kind, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.kind === "error" ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const element = toast && (
    <div key={toast.id} className={`toast toast-${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
      {toast.text}
      <button className="toast-close" onClick={() => setToast(null)} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
  return [element, notify];
}
