// The auctioneer's controls on the Live screen. Only shown on a device signed in as admin.
import { useEffect, useRef, useState } from "react";
import { api, setToken } from "../api";
import { money } from "../format";

/** Sign in without leaving the Live screen. */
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
      onClose();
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
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Pops up above the team that won the bid: type the final amount and sell. */
export function SellPopup({ sale, player, currency }) {
  const { team, price, setPrice, cancel, amount, priceOk, overBudget, canSell, sell } = sale;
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

  let hint = "";
  if (price && !priceOk) hint = "That isn't an amount";
  else if (overBudget) hint = `Only ${money(team.left, currency)} left`;
  else if (priceOk && amount < player.base_price) hint = `Below the base price of ${money(player.base_price, currency)}`;
  else if (priceOk && /[a-z]/i.test(price)) hint = `= ${money(amount, currency)}`;

  return (
    <form ref={box} className="sell-popup" onSubmit={sell} role="dialog" aria-label={`Sell ${player.name} to ${team.name}`}>
      <div className="sell-to">
        <small>Sell {player.name} to</small>
        <b>{team.name}</b>
      </div>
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
      <small className={`sell-hint ${(price && !priceOk) || overBudget ? "error-text" : ""}`} role="status">
        {hint}
      </small>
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
      <button className="btn btn-small btn-ghost" onClick={() => sale.next()} disabled={sale.busy || !sale.waiting.length}>
        Skip →
      </button>
    </div>
  );
}

/** Undo needs a second click. (A pop-up question would throw the projector out of full screen.) */
function UndoButton({ onUndo, disabled }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(timer);
  }, [sure]);
  return (
    <button className={`btn ${sure ? "btn-danger" : "btn-ghost"}`} onClick={() => (sure ? onUndo() : setSure(true))} disabled={disabled}>
      {sure ? "Click again to undo" : "Undo sale"}
    </button>
  );
}

/** After a result, or between players: bring up the next one. */
export function NextActions({ sale, player }) {
  const { busy, waiting, unsold, next, show, undo, requeueUnsold } = sale;
  return (
    <div className="next-actions">
      {waiting.length > 0 ? (
        <>
          <button className="btn btn-primary btn-next" onClick={() => next()} disabled={busy}>
            Next player →
          </button>
          <button className="btn" onClick={() => next(true)} disabled={busy}>
            Random
          </button>
        </>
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
      {player?.status === "sold" && <UndoButton onUndo={() => undo(player)} disabled={busy} />}
      {player?.status === "unsold" && (
        <button className="btn btn-ghost" onClick={() => show(player.id)} disabled={busy}>
          Reopen bidding
        </button>
      )}
    </div>
  );
}
