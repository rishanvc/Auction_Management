// Celebration effects for the live screen: confetti, a counting price, a gavel sound.
import { useEffect, useState } from "react";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Confetti fired from the two bottom corners of the screen. */
export function launchConfetti(colors, count = 200) {
  if (reducedMotion()) return;
  const canvas = document.createElement("canvas");
  canvas.className = "confetti-canvas";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;

  const parts = Array.from({ length: count }, (_, i) => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? 0 : canvas.width,
      y: canvas.height * 0.9,
      vx: (fromLeft ? 1 : -1) * (5 + Math.random() * 11) * dpr,
      vy: -(12 + Math.random() * 11) * dpr,
      size: (7 + Math.random() * 8) * dpr,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.32,
      color: colors[i % colors.length],
      round: Math.random() < 0.25,
    };
  });

  const start = performance.now();
  const LIFE = 4200;
  const frame = (now) => {
    const age = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - LIFE * 0.6) / (LIFE * 0.4));
    for (const p of parts) {
      p.vy += 0.33 * dpr;
      p.vx *= 0.99;
      p.vy *= 0.99;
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
    if (age < LIFE) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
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

// ---------- Sound (made in the browser, no audio files) ----------

let audio = null;

/** Browsers only allow sound after a click, so call this from the "sound on" button. */
export function unlockAudio() {
  audio ??= new AudioContext();
  return audio.resume();
}

function noiseBurst(t, seconds, filterType, frequency, volume) {
  const length = Math.floor(audio.sampleRate * seconds);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  const gain = audio.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(t);
  return filter;
}

/** A wooden gavel knock. */
export function playGavel() {
  if (!audio || audio.state !== "running") return;
  const t = audio.currentTime + 0.01;
  const body = audio.createOscillator();
  const gain = audio.createGain();
  body.frequency.setValueAtTime(190, t);
  body.frequency.exponentialRampToValueAtTime(55, t + 0.14);
  gain.gain.setValueAtTime(1, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  body.connect(gain).connect(audio.destination);
  body.start(t);
  body.stop(t + 0.25);
  noiseBurst(t, 0.06, "bandpass", 1900, 0.9);
}

/** A soft whoosh for a new player walking out. */
export function playWhoosh() {
  if (!audio || audio.state !== "running") return;
  const t = audio.currentTime + 0.01;
  const filter = noiseBurst(t, 0.7, "bandpass", 300, 0.5);
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(300, t);
  filter.frequency.exponentialRampToValueAtTime(3200, t + 0.5);
}
