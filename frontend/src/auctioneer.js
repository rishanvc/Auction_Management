// Running the auction: the selling rules and keyboard shortcuts shared by the Live screen and the Admin page.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuction } from "./store";
import { money, parseAmount } from "./format";

/**
 * The sale in progress plus everything the auctioneer can do.
 * `say(text, kind, error)` reports results; `enabled` turns the keyboard shortcuts on.
 */
export function useAuctioneer({ enabled = true, say }) {
  const { current = null, teams = [], teamById = {}, pool = [], emergency = [], counts, state, act } = useAuction();
  const [price, setPrice] = useState("");
  const [teamId, setTeamId] = useState(null);
  const [busy, setBusy] = useState(false);

  const cancel = useCallback(() => {
    setPrice("");
    setTeamId(null);
  }, []);

  // A new player, or bidding reopened on this one, starts a fresh sale.
  useEffect(cancel, [cancel, current?.id, current?.status]);

  const currency = state?.auction.currency ?? "";
  const bidding = current?.status === "available";
  const amount = parseAmount(price);
  const priceOk = Number.isFinite(amount);
  const team = teamById[teamId];
  const canAfford = (t) => t.left == null || !priceOk || amount <= t.left;
  const overBudget = Boolean(team && !canAfford(team));
  const belowBase = Boolean(current && priceOk && amount < current.base_price);
  const isBarred = (t) => Boolean(bidding && t && current.barred.includes(t.id)); // it sold this player back
  const barred = isBarred(team);
  const full = Boolean(bidding && team?.full); // no place left in the team
  const canSell = Boolean(bidding && priceOk && team && !belowBase && !overBudget && !barred && !full && !busy);
  const waiting = pool.filter((p) => p.status === "available" && p.id !== current?.id);
  const unsold = pool.filter((p) => p.status === "unsold" && p.id !== current?.id);

  /** Resolves to true if it worked. */
  async function run(work, success, kind) {
    setBusy(true);
    try {
      await work();
      if (success) say(success, kind);
      return true;
    } catch (err) {
      say(err.message, "error", err);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const show = (playerId) => run(() => act("/auction/show", { player_id: playerId }));
  const next = () => run(() => act("/auction/next"));
  const requeueUnsold = () => run(() => act("/auction/requeue-unsold"), "Unsold players are back in the queue");
  const undo = (player) =>
    run(() => act(`/players/${player.id}/undo`), `${player.name} is back in the ${player.iconic ? "iconic draw" : "queue"}`);
  /** Takes these iconic players off their teams. Unlike a redo, the Live screen stays as it is. */
  const undoIconic = (players) =>
    run(async () => {
      for (const player of players) await act(`/players/${player.id}/undo`);
    }, "Iconic draw undone. Draw again from the Live screen");
  const sellBack = (player) =>
    run(
      () => act(`/players/${player.id}/sell-back`),
      `${player.name} goes back to the auction. ${teamById[player.team_id].name} gets ${money(player.sold_price, currency)} back.`,
      "note",
    );
  const undoSellBack = (record) => run(() => act(`/sell-backs/${record.id}/undo`), "Undone. The player is back in the team");
  const openIconic = () => run(() => act("/iconic/open"));
  const showEmergency = () => run(() => act("/emergency/open"));
  const drawIconic = () => run(() => act("/iconic/draw"));
  const redoIconic = () => run(() => act("/iconic/redo"));
  const markUnsold = () =>
    run(() => act("/auction/unsold", { player_id: current.id }), `${current.name} marked unsold`);

  function sell(e) {
    e?.preventDefault();
    if (!canSell) return;
    run(
      () => act("/auction/sell", { player_id: current.id, team_id: team.id, price: amount }),
      `${current.name} sold to ${team.name} for ${money(amount, currency)}`,
    );
  }

  // N next, U unsold, 1-9 pick a team. Not while typing in a box.
  const latest = useRef(null);
  latest.current = { enabled, busy, bidding, teams, waiting, next, markUnsold, setTeamId };
  useEffect(() => {
    const onKey = (e) => {
      const s = latest.current;
      if (!s.enabled || s.busy || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || e.target.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (key === "n" && s.waiting.length) s.next();
      else if (key === "u" && s.bidding) s.markUnsold();
      else if (/^[1-9]$/.test(key) && s.bidding && s.teams[key - 1]) s.setTeamId(s.teams[key - 1].id);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return {
    price, setPrice, amount, priceOk, teamId, setTeamId, team, canAfford, overBudget, isBarred, barred, full, belowBase, canSell, busy, bidding,
    waiting, unsold, cancel, sell, next, show, undo, markUnsold, requeueUnsold, sellBack, undoSellBack, emergency, showEmergency,
    toDraw: counts?.toDraw ?? 0, openIconic, drawIconic, redoIconic, undoIconic,
  };
}
