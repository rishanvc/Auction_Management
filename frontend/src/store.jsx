import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { cardTiers } from "./football";

const POLL_MS = 1500;
const AuctionContext = createContext(null);

/** Replies can arrive out of order; never let an older one replace a newer one. */
function isNewer(next, prev) {
  return !prev || next.boot !== prev.boot || next.version >= prev.version;
}

export function summarize(state) {
  const { players, auction } = state;
  const counts = { total: players.length, available: 0, sold: 0, unsold: 0 };
  for (const p of players) counts[p.status]++;
  const teams = state.teams.map((team) => {
    const squad = players
      .filter((p) => p.status === "sold" && p.team_id === team.id)
      .sort((a, b) => (a.sold_at < b.sold_at ? -1 : 1));
    const spent = squad.reduce((sum, p) => sum + p.sold_price, 0);
    return { ...team, squad, spent, left: team.budget == null ? null : team.budget - spent };
  });
  return {
    counts,
    teams,
    teamById: Object.fromEntries(teams.map((t) => [t.id, t])),
    current: players.find((p) => p.id === auction.current_player_id) ?? null,
    tiers: cardTiers(players),
  };
}

export function AuctionProvider({ children }) {
  const [state, setState] = useState(null);
  const [offline, setOffline] = useState(false);

  const apply = useCallback((next) => {
    if (next) setState((prev) => (isNewer(next, prev) ? next : prev));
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

  const value = useMemo(
    () => ({ state, offline, apply, act, ...(state ? summarize(state) : {}) }),
    [state, offline, apply, act],
  );
  return <AuctionContext.Provider value={value}>{children}</AuctionContext.Provider>;
}

export function useAuction() {
  return useContext(AuctionContext);
}
