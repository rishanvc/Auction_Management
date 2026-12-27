import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { hideResults, useDrawReveal } from "./draw";
import { cardTiers, playerKind } from "./football";

const POLL_MS = 1500;
const AuctionContext = createContext(null);

/** Replies can arrive out of order; never let an older one replace a newer one. */
function isNewer(next, prev) {
  return !prev || next.boot !== prev.boot || next.version >= prev.version;
}

export function summarize(state) {
  const { players, auction } = state;
  // Iconic players are drawn and emergency players only listed, so neither is part of the auction's numbers.
  // The pool is in the order "Next player" brings them up.
  const pool = players.filter((p) => playerKind(p) === "auction").sort((a, b) => a.place - b.place);
  const iconic = players.filter((p) => p.iconic);
  const emergency = players.filter((p) => p.emergency);
  const counts = { total: pool.length, available: 0, sold: 0, unsold: 0 };
  for (const p of pool) counts[p.status]++;
  counts.toDraw = iconic.filter((p) => p.status !== "sold").length;
  // The cheapest player still to come: what a team needs, at the very least, for each empty place.
  const cheapest = Math.min(...pool.filter((p) => p.status !== "sold").map((p) => p.base_price));
  const teams = state.teams.map((team) => {
    const squad = players
      .filter((p) => p.status === "sold" && p.team_id === team.id)
      .sort((a, b) => (a.sold_at < b.sold_at ? -1 : 1));
    const spent = squad.reduce((sum, p) => sum + p.sold_price, 0);
    const left = team.budget == null ? null : team.budget - spent;
    const needs = Math.max(0, auction.squad_min - squad.length);
    const mustSell = left != null && needs > 0 && Number.isFinite(cheapest) && left < needs * cheapest;
    // Iconic players count too, so until the draw is done a team without one keeps a place free.
    const max = auction.squad_max;
    const kept = counts.toDraw > 0 && !squad.some((p) => p.iconic) ? 1 : 0;
    const over = max ? Math.max(0, squad.length - max) : 0;
    return {
      ...team, squad, spent, left, needs, mustSell, max, over,
      min: auction.squad_min,
      full: max > 0 && squad.length + kept >= max,
      fullWhy: squad.length >= max ? `Already has ${squad.length} players. The most is ${max}` : "The last place is kept for an iconic player",
      warning: over ? `${over} player${over > 1 ? "s" : ""} too many` : mustSell ? "Must sell a player" : "",
      canGive: squad.filter((p) => !p.iconic).sort((a, b) => b.sold_price - a.sold_price), // could be sold back
    };
  });
  return {
    pool,
    iconic,
    emergency,
    counts,
    teams,
    teamById: Object.fromEntries(teams.map((t) => [t.id, t])),
    current: players.find((p) => p.id === auction.current_player_id) ?? null,
    tiers: cardTiers(players),
  };
}

export function AuctionProvider({ children }) {
  const [latest, setLatest] = useState(null);
  const [offline, setOffline] = useState(false);

  const apply = useCallback((next) => {
    if (next) setLatest((prev) => (isNewer(next, prev) ? next : prev));
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer;
    let known = "";
    const tick = async () => {
      if (!document.hidden) {
        try {
          // The server answers "no change" while nothing has happened.
          const next = await api(`/state?since=${known}`);
          if (next) known = `${next.boot}:${next.version}`;
          apply(next);
          setOffline(false);
        } catch {
          setOffline(true);
        }
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [apply]);

  /** Runs an admin change and shows its result straight away. */
  const act = useCallback(
    async (path, json, method = "POST") => {
      const result = await api(path, { method, json });
      apply(result?.state ?? result);
      return result;
    },
    [apply],
  );

  const draw = useDrawReveal(latest);
  const state = useMemo(() => hideResults(latest, draw.hidden), [latest, draw.hidden]);
  const value = useMemo(
    () => ({ state, offline, apply, act, draw, ...(state ? summarize(state) : {}) }),
    [state, offline, apply, act, draw],
  );
  return <AuctionContext.Provider value={value}>{children}</AuctionContext.Provider>;
}

export function useAuction() {
  return useContext(AuctionContext);
}
