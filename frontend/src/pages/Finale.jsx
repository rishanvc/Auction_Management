// The end of the auction: the trophy rises out of the pitch, the title slams in, and fireworks go up in the teams' colours.
// The teams themselves are the boxes along the bottom, which grow to show every player.
import { useEffect, useRef, useState } from "react";
import { SoccerBall } from "../components";
import { burstAt, launchConfetti, reducedMotion, useCountUp } from "../effects";
import { money, plural } from "../format";

// Also in styles.css: "cup-rise" lands at CUP_MS, and the team boxes come up from TEAMS_MS, one every TEAM_MS.
const CUP_MS = 900;
const COUNT_MS = 1900;
const TEAMS_MS = 2300;
const TEAM_MS = 180;

const GOLD = ["#ffd23f", "#ffffff", "#ffe9a8"];

export default function Finale({ teams, signed, spent, currency }) {
  const cup = useRef(null);
  const [counting, setCounting] = useState(false);
  const players = useCountUp(signed, 0, counting, 1200);
  const total = useCountUp(spent, 0, counting, 1200);
  const colors = teams.map((t) => t.color).join();
  const ids = teams.map((t) => t.id).join();

  useEffect(() => {
    const later = [
      setTimeout(() => {
        burstAt(cup.current, GOLD, 170);
        launchConfetti([...GOLD, ...colors.split(",")], 260);
      }, CUP_MS),
      setTimeout(() => setCounting(true), COUNT_MS),
      ...ids.split(",").map((id, i) =>
        setTimeout(() => burstAt(document.querySelector(`[data-team="${id}"]`), [colors.split(",")[i], "#ffffff"], 50), TEAMS_MS + i * TEAM_MS + 350),
      ),
    ];
    return () => later.forEach(clearTimeout);
  }, [colors, ids]);

  return (
    <div className="stage is-empty grand-stage">
      <div className="grand-room">
        <div className="grand">
          <div className="cup-stage" ref={cup} aria-hidden="true">
            <i className="rays" />
            <i className="shock" />
            <i className="shock" />
            <Trophy />
            {[0, 1, 2, 3, 4].map((i) => (
              <i key={i} className="sparkle" />
            ))}
          </div>
          <SlamTitle text="Auction complete" />
          <p className="grand-sub">
            <b>{players}</b> {plural(signed, "player").replace(/^\S+ /, "")} signed <i>·</i> <b>{money(total, currency)}</b> spent
          </p>
        </div>
      </div>
    </div>
  );
}

/** A title in gold that lands letter by letter. */
export function SlamTitle({ text }) {
  let n = 0; // letters so far
  return (
    <h1 className="grand-title" aria-label={text}>
      {text.split(" ").map((word) => (
        <span key={word} className="word" aria-hidden="true">
          {[...word].map((letter) => (
            <span key={n} className="letter" data-letter={letter} style={{ "--i": n++ }}>
              {letter}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}

/** A gold cup with a football resting in it. */
function Trophy() {
  return (
    <div className="cup">
      <SoccerBall />
      <svg viewBox="0 0 200 232">
        <defs>
          <linearGradient id="cup-gold" x1="0" x2="1">
            <stop offset="0" stopColor="#8a5200" />
            <stop offset="0.16" stopColor="#f0a81c" />
            <stop offset="0.34" stopColor="#fff6c4" />
            <stop offset="0.5" stopColor="#ffc83a" />
            <stop offset="0.8" stopColor="#d98a08" />
            <stop offset="1" stopColor="#7a4500" />
          </linearGradient>
          <linearGradient id="cup-arm" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe58a" />
            <stop offset="0.5" stopColor="#f2ab1f" />
            <stop offset="1" stopColor="#9a5c00" />
          </linearGradient>
          <linearGradient id="cup-base" x1="0" x2="1">
            <stop offset="0" stopColor="#1b0f05" />
            <stop offset="0.35" stopColor="#6b4320" />
            <stop offset="1" stopColor="#1b0f05" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#cup-arm)" strokeWidth="11" strokeLinecap="round">
          <path d="M48 62C6 52 4 122 66 128" />
          <path d="M152 62C194 52 196 122 134 128" />
        </g>
        <path d="M42 44H158C158 108 140 144 110 156H90C60 144 42 108 42 44Z" fill="url(#cup-gold)" />
        <path d="M56 56C58 100 70 128 88 142" fill="none" stroke="#fffdf0" strokeOpacity="0.75" strokeWidth="6" strokeLinecap="round" />
        <path d="M42 44A58 11 0 0 0 158 44L158 50A58 11 0 0 1 42 50Z" fill="#fff0a8" />
        <path d="M100 74L107.6 89.5 124.7 92 112.4 104 115.3 121 100 113 84.7 121 87.6 104 75.3 92 92.4 89.5Z" fill="#8a5200" fillOpacity="0.55" />
        <path d="M90 154H110L115 186H85Z" fill="url(#cup-gold)" />
        <ellipse cx="100" cy="166" rx="18" ry="7.5" fill="url(#cup-gold)" />
        <path d="M72 184H128L137 203H63Z" fill="url(#cup-gold)" />
        <path d="M58 203H142L147 230H53Z" fill="url(#cup-base)" />
        <rect x="76" y="209" width="48" height="14" rx="2" fill="url(#cup-gold)" />
      </svg>
    </div>
  );
}

/** Rockets and slow glitter in the sky behind the page, for as long as it is open. */
export function Fireworks({ colors }) {
  const canvas = useRef(null);
  const list = colors.join();

  useEffect(() => {
    if (reducedMotion()) return;
    const el = canvas.current;
    const ctx = el.getContext("2d");
    const palette = [...list.split(","), "#ffd23f"];
    const pick = () => palette[Math.floor(Math.random() * palette.length)];
    const fit = () => {
      el.width = el.offsetWidth;
      el.height = el.offsetHeight;
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(el);

    const flakes = Array.from({ length: 34 }, () => ({
      x: Math.random(), y: Math.random() * -1, fall: 0.04 + Math.random() * 0.05, sway: Math.random() * 6, size: 3 + Math.random() * 5, color: pick(),
    }));
    let rockets = [];
    let sparks = [];
    let next = CUP_MS / 1000;
    let last = null;
    let time = 0;
    let raf;

    const explode = ({ x, y, color }) => {
      const reach = Math.min(el.width, el.height) * (0.35 + Math.random() * 0.3);
      const ring = Math.random() < 0.35;
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2 + Math.random() * 0.1;
        const v = reach * (ring ? 1 : 0.25 + Math.random() * 0.85);
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 1.1 + Math.random() * 0.7, color: i % 5 ? color : "#ffffff" });
      }
    };

    const frame = (now) => {
      const dt = Math.min(0.05, last == null ? 0 : (now - last) / 1000);
      last = now;
      time += dt;
      const { width, height } = el;
      ctx.clearRect(0, 0, width, height);

      if (time > next) {
        // Lively at first, then one now and then.
        const count = time < 1.5 ? 4 : 1;
        for (let i = 0; i < count; i++) {
          const side = Math.random() < 0.5 ? 0.04 + Math.random() * 0.3 : 0.66 + Math.random() * 0.3; // beside the trophy
          rockets.push({ x: side * width, y: height * 0.6, to: height * (0.12 + Math.random() * 0.26), color: palette[(i + Math.floor(time)) % palette.length] });
        }
        next = time + (time < 20 ? 0.55 + Math.random() * 0.5 : 1.4 + Math.random() * 1.4);
      }

      ctx.lineCap = "round";
      ctx.lineWidth = 3;
      rockets = rockets.filter((r) => {
        r.y -= height * 0.75 * dt;
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = "#ffe9a8";
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x, r.y + height * 0.05);
        ctx.stroke();
        if (r.y > r.to) return true;
        explode(r);
        return false;
      });

      sparks = sparks.filter((s) => {
        s.age += dt;
        if (s.age > s.life) return false;
        const slow = Math.exp(-2.6 * dt);
        s.vx *= slow;
        s.vy = s.vy * slow + 70 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.globalAlpha = 1 - (s.age / s.life) ** 2;
        ctx.strokeStyle = s.color;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07);
        ctx.stroke();
        return true;
      });

      ctx.globalAlpha = 0.75;
      for (const f of flakes) {
        f.y += f.fall * dt;
        if (f.y > 1) f.y = -0.05;
        const x = (f.x + Math.sin(time * 0.6 + f.sway) * 0.02) * width;
        const flat = Math.abs(Math.cos(time * 2 + f.sway));
        ctx.fillStyle = f.color;
        ctx.fillRect(x, f.y * height, f.size, f.size * flat + 0.6);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
    };
  }, [list]);

  return <canvas ref={canvas} className="fireworks" aria-hidden="true" />;
}
