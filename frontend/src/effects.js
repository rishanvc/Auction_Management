// Celebration effects for the live screen: confetti and a counting price.
import { useEffect, useState } from "react";

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Draws paper pieces over the whole page until they fade. `make(i, width, height, dpr)` gives each its start. */
function throwPieces(count, make, { life, gravity, drag }) {
  if (reducedMotion()) return;
  const canvas = document.createElement("canvas");
  canvas.className = "confetti-canvas";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;

  const parts = Array.from({ length: count }, (_, i) => ({
    angle: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.32,
    round: Math.random() < 0.25,
    ...make(i, canvas.width, canvas.height, dpr),
  }));

  const start = performance.now();
  const frame = (now) => {
    const age = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - life * 0.6) / (life * 0.4));
    for (const p of parts) {
      p.vy += gravity * dpr;
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx;
      p.y += p.vy;
      p.angle += p.spin;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.scale(1, Math.cos(p.angle * 2.5)); // flutter
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5);
      }
      ctx.restore();
    }
    if (age < life) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

/** Confetti fired from the two bottom corners of the screen. */
export function launchConfetti(colors, count = 200) {
  throwPieces(
    count,
    (i, width, height, dpr) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? 0 : width,
        y: height * 0.9,
        vx: (fromLeft ? 1 : -1) * (5 + Math.random() * 11) * dpr,
        vy: -(12 + Math.random() * 11) * dpr,
        size: (7 + Math.random() * 8) * dpr,
        color: colors[i % colors.length],
      };
    },
    { life: 4200, gravity: 0.33, drag: 0.99 },
  );
}

/** Sparks flying out in all directions from one point on the page. */
export function launchBurst(x, y, colors, count = 110) {
  throwPieces(
    count,
    (i, width, height, dpr) => {
      const direction = Math.random() * Math.PI * 2;
      const speed = (6 + Math.random() * 26) * dpr;
      return {
        x: x * dpr,
        y: y * dpr,
        vx: Math.cos(direction) * speed,
        vy: Math.sin(direction) * speed,
        size: (4 + Math.random() * 7) * dpr,
        color: colors[i % colors.length],
      };
    },
    { life: 1500, gravity: 0.12, drag: 0.93 },
  );
}

/** The same, from the middle of an element. */
export function burstAt(el, colors, count) {
  if (!el) return;
  const { left, width, top, height } = el.getBoundingClientRect();
  launchBurst(left + width / 2, top + height / 2, colors, count);
}

/** Counts from `from` up to `target` with an ease-out, when `run` is true. */
export function useCountUp(target, from, run, duration = 1600) {
  const [value, setValue] = useState(run ? from : target);
  useEffect(() => {
    if (!run || reducedMotion()) {
      setValue(target);
      return;
    }
    let raf;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = t === 1 ? 1 : 1 - 2 ** (-10 * t);
      setValue(Math.round(from + (target - from) * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, from, run, duration]);
  return value;
}
