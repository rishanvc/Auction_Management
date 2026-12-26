import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { useAuction } from "../../store";
import { Avatar, StatusTag } from "../../components";
import { downloadCsv, money, parseAmount, plural, shrinkImage } from "../../format";
import { playerKind, playerLine, usualBasePrice } from "../../football";
import { matches } from "../Players";

const EMPTY = { name: "", position: "", age: "", base_price: "", notes: "", photo_url: "", kind: "auction", turn: "" };
const POSITIONS = [
  "Goalkeeper", "Centre-back", "Full-back", "Defender", "Defensive midfielder",
  "Midfielder", "Attacking midfielder", "Winger", "Forward", "Striker",
];
const CSV_COLUMNS = ["name", "position", "age", "base_price", "photo_url", "notes"];
const UPLOADED = "/api/photos/";
const KINDS = [
  ["auction", "Auction player", "Comes up in the auction."],
  ["iconic", "Iconic player", "Not auctioned. Goes to a random team in the iconic draw on the Live screen, for free."],
  ["emergency", "Emergency player", "Not auctioned and not drawn. Only shown in the Players list."],
];

function toForm(p) {
  return {
    name: p.name, position: p.position,
    age: p.age ?? "", base_price: p.base_price ? String(p.base_price) : "", notes: p.notes, photo_url: p.photo_url, kind: playerKind(p),
    turn: p.turn ?? "",
  };
}

export default function ManagePlayers({ notify }) {
  const { state, teamById, act, apply } = useAuction();
  const [editingId, setEditingId] = useState(null);
  const blank = () => ({ ...EMPTY, base_price: String(usualBasePrice(state.players) || "") });
  const [form, setForm] = useState(blank);
  const [photoFile, setPhotoFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const formRef = useRef(null);
  const fileRef = useRef(null);
  const importRef = useRef(null);
  const currency = state.auction.currency;
  const editing = state.players.find((p) => p.id === editingId);

  useEffect(() => {
    if (!photoFile) return setPreview(null);
    const url = URL.createObjectURL(photoFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  // The player being edited was deleted (perhaps in another tab).
  useEffect(() => {
    if (editingId && !editing) reset();
  }, [editingId, editing]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  function reset() {
    setEditingId(null);
    setForm(blank());
    setPhotoFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function startEdit(player) {
    setEditingId(player.id);
    setForm(toForm(player));
    setPhotoFile(null);
    if (fileRef.current) fileRef.current.value = "";
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function save(e) {
    e.preventDefault();
    const basePrice = parseAmount(form.base_price);
    if (Number.isNaN(basePrice)) return notify("Base price isn't an amount.", "error");
    const { kind, ...fields } = form;
    const body = {
      ...fields, age: form.age === "" ? null : Number(form.age), base_price: basePrice ?? 0,
      turn: form.turn === "" ? null : Number(form.turn), iconic: kind === "iconic", emergency: kind === "emergency",
    };
    setBusy(true);
    try {
      const result = editingId
        ? await act(`/players/${editingId}`, body, "PUT")
        : await act("/players", body);
      setEditingId(result.id); // if the photo fails, a retry edits rather than adding twice
      if (photoFile) {
        const blob = await shrinkImage(photoFile);
        apply(await api(`/players/${result.id}/photo`, { method: "PUT", body: blob, headers: { "Content-Type": "image/jpeg" } }));
      }
      notify(editingId ? `Saved ${body.name}` : `Added ${body.name}`);
      reset();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(player) {
    if (!window.confirm(`Delete ${player.name}? This can't be undone.`)) return;
    try {
      await act(`/players/${player.id}`, undefined, "DELETE");
      notify(`Deleted ${player.name}`);
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function importCsv(file) {
    if (!file) return;
    setBusy(true);
    try {
      const result = await api("/players/import", { method: "POST", body: file, headers: { "Content-Type": "text/csv" } });
      apply(result.state);
      notify(`Imported ${plural(result.imported, "player")}`);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
      importRef.current.value = "";
    }
  }

  async function deleteAll() {
    const n = state.players.length;
    const typed = window.prompt(`This deletes all ${n} players, including sale results. Type DELETE to confirm.`);
    if (typed?.trim().toUpperCase() !== "DELETE") return;
    try {
      await act("/players", undefined, "DELETE");
      reset();
      notify("All players deleted");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  const uploaded = form.photo_url.startsWith(UPLOADED);
  const shown = state.players.filter((p) => matches(p, query));

  return (
    <div className="manage">
      <form ref={formRef} className="panel player-form" onSubmit={save}>
        <h2>{editing ? `Edit ${editing.name}` : "Add a player"}</h2>
        <label className="field">
          <span>Name *</span>
          <input className="input" required maxLength={80} value={form.name} onChange={set("name")} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Position</span>
            <input className="input" list="positions" maxLength={40} value={form.position} onChange={set("position")} />
            <datalist id="positions">
              {POSITIONS.map((p) => <option key={p} value={p} />)}
            </datalist>
          </label>
          <label className="field">
            <span>Age</span>
            <input className="input" type="number" min={1} max={100} value={form.age} onChange={set("age")} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Base price</span>
            <input className="input" inputMode="decimal" placeholder="0" value={form.base_price} onChange={set("base_price")} />
            {form.base_price && (
              <small className="muted">
                {Number.isFinite(parseAmount(form.base_price)) ? `= ${money(parseAmount(form.base_price), currency)}` : "That isn't an amount."}
              </small>
            )}
          </label>
          <label className="field">
            <span>Order in position</span>
            <input className="input" type="number" min={1} max={999} placeholder="After the others" value={form.turn} onChange={set("turn")} />
            <small className="muted">1 comes up first.</small>
          </label>
        </div>
        <div className="field">
          <span>Photo</span>
          <div className="photo-field">
            <Avatar player={{ name: form.name || "?", photo_url: preview || form.photo_url }} className="avatar-lg" />
            <div className="photo-inputs">
              <input ref={fileRef} type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files[0] ?? null)} />
              {uploaded ? (
                <button type="button" className="btn btn-small btn-ghost" onClick={() => setForm((f) => ({ ...f, photo_url: "" }))}>
                  Remove uploaded photo
                </button>
              ) : (
                <input
                  className="input"
                  placeholder="…or paste an image link (https://…)"
                  value={form.photo_url}
                  onChange={set("photo_url")}
                />
              )}
            </div>
          </div>
        </div>
        <label className="field">
          <span>Notes shown on screen</span>
          <textarea className="input" rows={2} maxLength={500} value={form.notes} onChange={set("notes")} placeholder="e.g. Top scorer last season" />
        </label>
        <fieldset className="kinds">
          <legend>Player type</legend>
          {KINDS.map(([kind, label, hint]) => (
            <label key={kind} className="check">
              <input type="radio" name="kind" value={kind} checked={form.kind === kind} onChange={set("kind")} />
              <span>
                <b>{label}</b>
                <small className="muted block">{hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="form-actions">
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : editing ? "Save changes" : "Add player"}
          </button>
          {editing && (
            <button type="button" className="btn btn-ghost" onClick={reset}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="manage-side">
        <section className="panel">
          <h3>Import from a spreadsheet</h3>
          <p className="muted small">
            Save your sheet as CSV with a heading row. Only <b>name</b> is required; other columns:{" "}
            {CSV_COLUMNS.slice(1).join(", ")}.
          </p>
          <div className="form-actions">
            <label className="btn">
              Choose CSV file…
              <input ref={importRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => importCsv(e.target.files[0])} />
            </label>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                downloadCsv("players-template.csv", [
                  CSV_COLUMNS,
                  ["Example Player", "Striker", "24", "10", "", "Top scorer last season"],
                ])
              }
            >
              Download template
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3>
              All players <span className="count">{state.players.length}</span>
            </h3>
            <input className="input search" type="search" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="table-wrap">
            <table className="table table-compact">
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className={p.id === editingId ? "is-editing" : ""}>
                    <td>
                      <div className="cell-player">
                        <Avatar player={p} className="avatar-sm" />
                        <div>
                          {p.name}
                          <small className="muted block">{playerLine(p)}</small>
                        </div>
                      </div>
                    </td>
                    <td className="num muted">{playerKind(p) === "auction" ? money(p.base_price, currency) : "—"}</td>
                    <td><StatusTag player={p} team={teamById[p.team_id]} /></td>
                    <td className="row-actions">
                      <button className="btn btn-small btn-ghost" onClick={() => startEdit(p)}>Edit</button>
                      <button
                        className="btn btn-small btn-ghost btn-danger"
                        onClick={() => remove(p)}
                        disabled={p.status === "sold"}
                        title={p.status === "sold" ? "Undo the sale before deleting" : undefined}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <p className="muted empty">{state.players.length ? "No players match." : "No players yet."}</p>}
          </div>
          {state.players.length > 0 && (
            <button className="btn btn-small btn-ghost btn-danger" onClick={deleteAll}>
              Delete all players…
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
