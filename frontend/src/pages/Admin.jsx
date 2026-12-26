import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router";
import { api, setToken, useToken } from "../api";
import { useAuction } from "../store";
import { LeagueLogo, Loading, useToast } from "../components";
import AuctionControl from "./admin/AuctionControl";
import ManagePlayers from "./admin/ManagePlayers";
import ManageTeams from "./admin/ManageTeams";
import Settings from "./admin/Settings";

function Login() {
  const { state } = useAuction();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api("/login", { method: "POST", json: { password } });
      setToken(token);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <form className="panel login" onSubmit={submit}>
        <LeagueLogo title={state?.auction.title ?? "Player Auction"} />
        <div className="eyebrow">Auction control</div>
        <h1>Admin sign in</h1>
        <p className="muted">Only the person running the auction needs this. Everyone else can watch the Live page.</p>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            className="input"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn btn-gold" disabled={busy || !password}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

export default function Admin() {
  const token = useToken("admin");
  const { state } = useAuction();
  const [toast, notify] = useToast();

  useEffect(() => {
    if (token) api("/session").catch(() => {}); // a stale token signs out here
  }, [token]);

  if (!token) return <Login />;
  if (!state) return <Loading />;
  return (
    <main className="page page-wide admin">
      <div className="admin-head">
        <nav className="tabs" aria-label="Admin sections">
          <NavLink to="/admin" end>Run auction</NavLink>
          <NavLink to="/admin/players">Players <span className="count">{state.players.length}</span></NavLink>
          <NavLink to="/admin/teams">Teams</NavLink>
          <NavLink to="/admin/settings">Settings</NavLink>
        </nav>
        <a href="/" target="_blank" rel="noreferrer" className="btn btn-small btn-ghost">
          Open live screen ↗
        </a>
      </div>
      <Routes>
        <Route index element={<AuctionControl notify={notify} />} />
        <Route path="players" element={<ManagePlayers notify={notify} />} />
        <Route path="teams" element={<ManageTeams notify={notify} />} />
        <Route path="settings" element={<Settings notify={notify} />} />
      </Routes>
      {toast}
    </main>
  );
}
