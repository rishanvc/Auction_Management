import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Route, Routes } from "react-router";
import { AuctionProvider, useAuction } from "./store";
import { LeagueName, Logo, OfflineBanner } from "./components";
import Display from "./pages/Display";
import { TeamPage, TeamsOverview } from "./pages/Teams";
import Players from "./pages/Players";
import Admin from "./pages/Admin";
import Manager from "./pages/Manager";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/barlow-condensed/900.css";
import "@fontsource-variable/anek-malayalam/wght.css"; // Barlow has no Malayalam letters
import "./styles.css";

function StadiumBackground() {
  return (
    <div className="stadium-bg" aria-hidden="true">
      <div className="floodlight left" />
      <div className="floodlight right" />
      <div className="pitch-floor" />
    </div>
  );
}

function TopNav() {
  const { state, offline } = useAuction();
  const title = state?.auction.title ?? "Player Auction";
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <>
      <nav className="topnav">
        <NavLink to="/" className="brand">
          <Logo />
          <LeagueName title={state?.auction.title} />
        </NavLink>
        <div className="navlinks">
          <NavLink to="/" end>Live</NavLink>
          <NavLink to="/teams">Teams</NavLink>
          <NavLink to="/players">Players</NavLink>
          <NavLink to="/manager">Managers</NavLink>
          <NavLink to="/admin">Admin</NavLink>
        </div>
      </nav>
      <OfflineBanner offline={offline} />
    </>
  );
}

function NotFound() {
  return (
    <main className="page">
      <h1>Page not found</h1>
      <p className="muted">Use the links at the top to get back.</p>
    </main>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuctionProvider>
      <BrowserRouter>
        <StadiumBackground />
        <TopNav />
        <Routes>
          <Route path="/" element={<Display />} />
          <Route path="/teams" element={<TeamsOverview />} />
          <Route path="/teams/:teamId" element={<TeamPage />} />
          <Route path="/players" element={<Players />} />
          <Route path="/manager" element={<Manager />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuctionProvider>
  </StrictMode>,
);
