// The auctioneer's controls on the Live screen. Only shown on a device signed in as admin.
import { useEffect, useRef, useState } from "react";
import { api, setToken } from "../api";
import { PositionBadge } from "../components";
import { money } from "../format";

/** Sign in without leaving the Live screen. `onClose` gets true once signed in. */
export function ControlsSignIn({ message, onClose }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api("/login", { method: "POST", json: { password }, as: null });
      setToken(token);
      onClose(true);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="controls-signin panel" onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <b>Run the auction from this screen</b>
      <p className="muted small">{message || "Enter the admin password once on this device. Viewers never see the controls."}</p>
      <input
        className="input"
        type="password"
        autoFocus
        autoComplete="current-password"
        aria-label="Admin password"
        placeholder="Admin password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && (
        <p className="error-text small" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button className="btn btn-gold btn-small" disabled={busy || !password}>
          {busy ? "Checking…" : "Show controls"}
        </button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => onClose()}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Pops up above a team. While bidding on `player` it sells them to that team; it can also sell one of the team's players back. */
export function TeamPopup({ sale, player, currency }) {
  const { team, cancel } = sale;
  const [back, setBack] = useState(!player);
  const box = useRef(null);

  // Escape, or a click anywhere except another team, closes it.
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && cancel();
    const onPointer = (e) => !box.current?.contains(e.target) && !e.target.closest("button.team-tile") && cancel();
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [cancel]);

  return (
    <div ref={box} className="sell-popup" role="dialog" aria-label={back ? `Sell back a player from ${team.name}` : `Sell ${player.name} to ${team.name}`}>
      {back ? (
        <SellBackList sale={sale} currency={currency} onDone={player ? () => setBack(false) : cancel} />
      ) : (
        <SellForm sale={sale} player={player} currency={currency} onSellBack={() => setBack(true)} />
      )}
    </div>
  );
}

/** For a team short of money: give one player up, get the price back. */
function SellBackList({ sale, currency, onDone }) {
  const { team, busy, sellBack } = sale;
  return (
    <>
      <div className="sell-to">
        <small>Sell back a player from</small>
        <b>{team.name}</b>
      </div>
      <SellBackPlayers team={team} currency={currency} busy={busy} onSell={async (p) => (await sellBack(p)) && onDone()} />
    </>
  );
}

/** The team's players, dearest first, each with its Sell back button. */
export function SellBackPlayers({ team, currency, busy, onSell }) {
  return (
    <ul className="give-list">
      {team.canGive.map((p) => (
        <li key={p.id}>
          <PositionBadge position={p.position} />
          <div className="queue-name">
            {p.name}
            <small>{money(p.sold_price, currency)}</small>
          </div>
          <ConfirmButton small label="Sell back" sureLabel="Sure?" onConfirm={() => onSell(p)} disabled={busy} />
        </li>
      ))}
      {team.canGive.length === 0 && <li className="muted">No players to sell back.</li>}
    </ul>
  );
}

function SellForm({ sale, player, currency, onSellBack }) {
  const { team, price, setPrice, amount, priceOk, overBudget, barred, full, belowBase, canSell, sell } = sale;
  let hint = "";
  if (barred) hint = "They sold this player back, so they can't buy again";
  else if (full) hint = team.fullWhy;
  else if (price && !priceOk) hint = "That isn't an amount";
  else if (belowBase) hint = `Must be ${money(player.base_price, currency)} or more`;
  else if (overBudget) hint = `Only ${money(team.left, currency)} left`;
  else if (priceOk && /[a-z]/i.test(price)) hint = `= ${money(amount, currency)}`;

  return (
    <form onSubmit={sell}>
      <div className="sell-to">
        <small>Sell {player.name} to</small>
        <b>{team.name}</b>
      </div>
      {!barred && !full && (
        <div className="sell-row">
          <label className="price-input">
            {currency && <span>{currency}</span>}
            <input
              autoFocus
              aria-label="Final amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Amount"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <button className="btn btn-sell" disabled={!canSell}>
            Sell
          </button>
        </div>
      )}
      <small className={`sell-hint ${barred || full || (price && !priceOk) || belowBase || overBudget ? "error-text" : ""}`} role="status">
        {hint}
      </small>
      {team.canGive.length > 0 && (
        <button type="button" className={`btn btn-small ${overBudget || full || team.warning ? "btn-gold" : "btn-ghost"}`} onClick={onSellBack}>
          Sell back a player
        </button>
      )}
    </form>
  );
}

/** While bidding, for when nobody wants the player. */
export function NoBidActions({ sale }) {
  return (
    <div className="no-bid">
      <button className="btn btn-small btn-ghost" onClick={sale.markUnsold} disabled={sale.busy}>
        Unsold
      </button>
      <button className="btn btn-small btn-ghost" onClick={sale.next} disabled={sale.busy || !sale.waiting.length}>
        Skip →
      </button>
    </div>
  );
}

/** Needs a second click. (A pop-up question would throw the projector out of full screen.) */
export function ConfirmButton({ label, sureLabel, onConfirm, disabled, small }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(timer);
  }, [sure]);
  return (
    <button type="button" className={`btn ${small ? "btn-small" : ""} ${sure ? "btn-danger" : "btn-ghost"}`} onClick={() => {
        if (sure) onConfirm();
        setSure(!sure);
      }} disabled={disabled}>
      {sure ? sureLabel : label}
    </button>
  );
}

/** After a result, or between players: bring up the next one. */
export function NextActions({ sale, player }) {
  const { busy, waiting, unsold, emergency, next, show, undo, requeueUnsold, showEmergency } = sale;
  return (
    <div className="next-actions">
      {waiting.length > 0 ? (
        <button className="btn btn-primary btn-next" onClick={next} disabled={busy}>
          Next player →
        </button>
      ) : (
        <>
          {unsold.length > 0 && (
            <button className="btn btn-primary btn-next" onClick={requeueUnsold} disabled={busy}>
              Bring back {unsold.length} unsold
            </button>
          )}
          {player && (
            <button className={`btn ${unsold.length ? "" : "btn-primary btn-next"}`} onClick={() => show(null)} disabled={busy}>
              Finish
            </button>
          )}
        </>
      )}
      {!player && sale.toDraw > 0 && (
        <button className="btn btn-gold btn-next" onClick={sale.openIconic} disabled={busy}>
          Iconic draw
        </button>
      )}
      {!player && !sale.toDraw && emergency.length > 0 && (
        <button className="btn btn-alert btn-next" onClick={showEmergency} disabled={busy}>
          Emergency player{emergency.length > 1 && "s"}
        </button>
      )}
      {player?.status === "sold" && (
        <ConfirmButton label="Undo sale" sureLabel="Click again to undo" onConfirm={() => undo(player)} disabled={busy} />
      )}
      {player?.status === "unsold" && (
        <button className="btn btn-ghost" onClick={() => show(player.id)} disabled={busy}>
          Reopen bidding
        </button>
      )}
    </div>
  );
}
