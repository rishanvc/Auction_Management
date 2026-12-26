// The iconic draw. The server picks every team at once; this shows them one by one and keeps each result secret until then.
import { useCallback, useEffect, useMemo, useState } from "react";

/** How long each part of the show lasts: the countdown once, then the rest for every player. */
export const TIMES = { count: 2400, enter: 1200, spin: 3900, reveal: 2500, fly: 650 };
export const REEL_STEPS = 24;
const NOBODY = [];

// With one team left there is nothing to guess, so the reel is skipped.
const AFTER = { count: () => "enter", enter: (s) => (s.teamIds.length > 1 ? "spin" : "reveal"), spin: () => "reveal", reveal: () => "fly" };

/**
 * hidden: iconic players whose team is known but not shown yet.
 * scene: what the show is doing now: { phase, id, winner, teamIds, at }. teamIds are the teams still in the draw.
 * landed: the team that just got its player. finale: the show has just ended here.
 */
export function useDrawReveal(state) {
  const open = Boolean(state?.auction.iconic_draw);
  const drawn = useMemo(() => (state?.players ?? []).filter((p) => p.iconic && p.status === "sold"), [state]);
  const drawnIds = drawn.map((p) => p.id).join();
  const [shown, setShown] = useState(null); // null until the first data arrives
  const [scene, setScene] = useState(null);
  const [landed, setLanded] = useState(null);
  const [ended, setEnded] = useState(false);

  // Only put on a show for results that come in while the draw is on screen.
  useEffect(() => {
    if (!state) return;
    const ids = drawn.map((p) => p.id);
    setShown((before) => (before && open ? before.filter((id) => ids.includes(id)) : ids));
    if (!open || !ids.length) {
      setLanded(null);
      setEnded(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(state), open, drawnIds]);

  const hidden = useMemo(() => {
    const list = open && shown ? drawn.filter((p) => !shown.includes(p.id)) : NOBODY;
    return list.length ? list : NOBODY;
  }, [open, shown, drawn]);

  // The next player's turn. Also drops a scene whose result was undone meanwhile.
  const next = hidden[0];
  const running = Boolean(scene && hidden.some((p) => p.id === scene.id && p.team_id === scene.winner));
  useEffect(() => {
    if (running) return;
    if (!next) {
      setScene(null);
      return;
    }
    const held = state.teams.map((t) => drawn.filter((p) => p.team_id === t.id && !hidden.includes(p)).length);
    const fewest = Math.min(...held);
    const teamIds = state.teams.filter((t, i) => held[i] === fewest || t.id === next.team_id).map((t) => t.id);
    setEnded(false);
    setScene((last) => ({ phase: last ? "enter" : "count", id: next.id, winner: next.team_id, teamIds, at: performance.now() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, next?.id, next?.team_id]);

  useEffect(() => {
    if (!scene) return;
    const timer = setTimeout(() => {
      if (scene.phase !== "fly") {
        setScene({ ...scene, phase: AFTER[scene.phase](scene), at: performance.now() });
        return;
      }
      setShown((ids) => [...ids, scene.id]);
      setLanded(scene.winner);
      setEnded(true);
    }, TIMES[scene.phase]);
    return () => clearTimeout(timer);
  }, [scene]);

  /** Straight to the result, on this screen only. */
  const skip = useCallback(() => {
    setShown(drawnIds.split(",").map(Number));
    setLanded(null);
    setEnded(true);
  }, [drawnIds]);

  const finale = ended && !scene && !next && drawn.length > 0;
  return useMemo(() => ({ open, hidden, scene, landed, finale, skip }), [open, hidden, scene, landed, finale, skip]);
}

/** What everyone may see: a player whose team is still secret looks undrawn on every page. */
export function hideResults(state, hidden) {
  if (!state || !hidden.length) return state;
  const secret = new Set(hidden.map((p) => p.id));
  return {
    ...state,
    players: state.players.map((p) =>
      secret.has(p.id) ? { ...p, status: "available", team_id: null, sold_price: null, sold_at: null } : p,
    ),
  };
}

/** Where the reel is, in rows: fast at first, then slower and slower until it stops on the winner. */
export function reelPosition(scene, now = performance.now()) {
  const done = Math.min(1, (now - scene.at) / (TIMES.spin - 400)); // rests on the winner for a moment
  return REEL_STEPS * (1 - (1 - done) ** 2.6);
}

/** The team in a row of the reel. The last row is always the winner. */
export function reelTeam({ teamIds, winner }, row) {
  const n = teamIds.length;
  return teamIds[(((teamIds.indexOf(winner) + row - REEL_STEPS) % n) + n) % n];
}

/** The team lit up right now: follows the reel, then stays on the winner. */
export function useLitTeam(scene) {
  const [teamId, setTeamId] = useState(null);
  useEffect(() => {
    if (scene?.phase !== "spin") {
      setTeamId(scene?.phase === "reveal" || scene?.phase === "fly" ? scene.winner : null);
      return;
    }
    let raf;
    const frame = () => {
      const row = Math.round(reelPosition(scene));
      setTeamId(reelTeam(scene, row));
      if (row < REEL_STEPS) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [scene]);
  return teamId;
}
