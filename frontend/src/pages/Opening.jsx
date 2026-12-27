// Before the first player: a ball flies at the screen, the league's logo lands, and the managers slide in from both sides
// as posters in their teams' colours.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Crest, LeagueLogo, SoccerBall } from "../components";
import { burstAt, useCountUp } from "../effects";
import { splitName } from "../football";
import { money, teamStyle } from "../format";
import { SlamTitle } from "./Finale";
import { NextActions } from "./LiveControls";

// Also in styles.css: the ball hits at HIT_MS, and the posters come in from POSTERS_MS, one pair every PAIR_MS.
const HIT_MS = 650;
const POSTERS_MS = 1250;
const PAIR_MS = 220;
const COUNT_MS = 1500;

const GOLD = ["#ffd23f", "#ffffff", "#ffe9a8"];

/** `sale` is set only on the auctioneer's device. */
export default function Opening({ title, teams, players, iconic, currency, sale }) {
  const stage = useRef(null);
  const logo = useRef(null);
  const [ready, setReady] = useState(false);
  const [counting, setCounting] = useState(false);
  const colors = teams.map((t) => t.color).join();
  const half = Math.ceil(teams.length / 2);
  const budget = teams.every((t) => t.budget === teams[0].budget) ? teams[0]?.budget : null;

  // The show starts once the photos are in and the page has been drawn, so its first moments aren't lost to loading.
  useEffect(() => {
    let open = true;
    const photos = [...stage.current.querySelectorAll("img")].map((img) => img.decode().catch(() => {}));
    Promise.race([Promise.all(photos), new Promise((done) => setTimeout(done, 2000))]).then(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => open && setReady(true))),
    );
    return () => {
      open = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const list = colors.split(",");
    const middle = Math.ceil(list.length / 2);
    const later = [
      setTimeout(() => burstAt(logo.current, [...GOLD, ...list], 170), HIT_MS),
      setTimeout(() => setCounting(true), COUNT_MS),
      ...list.map((color, i) =>
        setTimeout(() => burstAt(document.querySelectorAll(".poster")[i], [color, "#ffffff"], 45), POSTERS_MS + step(i, middle) * PAIR_MS + 420),
      ),
    ];
    return () => later.forEach(clearTimeout);
  }, [ready, colors]);

  const side = (list, from) => (
    <div className={`posters ${from ? "is-right" : ""}`}>
      {list.map((team, i) => (
        <Poster key={team.id} team={team} step={step(from + i, half)} turn={from + i} open={!sale} />
      ))}
    </div>
  );

  return (
    <div className={`stage is-empty grand-stage ${ready ? "" : "is-loading"}`} ref={stage}>
      <div className="grand-room">
        <div className="opening" style={{ "--teams": Math.max(2, teams.length) }}>
          {side(teams.slice(0, half), 0)}
          <div className="opening-middle">
            <div className="opening-logo" ref={logo}>
              <i className="rays" />
              <i className="shock" />
              <i className="shock" />
              <LeagueLogo title={title} />
              <SoccerBall className="opening-ball" />
            </div>
            <SlamTitle text="Player auction" />
            <p className="grand-sub">
              <Count to={players} run={counting} /> players
              {iconic > 0 && (
                <>
                  {" "}<i>·</i> <Count to={iconic} run={counting} /> iconic
                </>
              )}
              {budget != null && (
                <>
                  {" "}<i>·</i> <Count to={budget} run={counting} show={(n) => money(n, currency)} /> per team
                </>
              )}
            </p>
            {sale && <NextActions sale={sale} />}
          </div>
          {side(teams.slice(half), half)}
        </div>
      </div>
      <div className="opening-flash" />
    </div>
  );
}

/** How far a team stands from the logo: 0 is next to it. Teams at the same distance come in together. */
const step = (i, half) => (i < half ? half - 1 - i : i - half);

function Count({ to, run, show = String }) {
  return <b>{show(useCountUp(to, 0, run, 1100))}</b>;
}

function Poster({ team, step, turn, open }) {
  const [broken, setBroken] = useState(false);
  const [tall, setTall] = useState(false); // a full-length photo: come closer to the face
  const { first, last } = splitName(team.name);
  const Tag = open ? Link : "div";
  return (
    <Tag className="poster" style={{ ...teamStyle(team), "--step": step, "--turn": turn, "--letters": Math.max(5, last.length) }} {...(open && { to: `/teams/${team.id}` })}>
      <i className="poster-light" />
      <i className="poster-frame" />
      <div className="poster-art">
        {team.photo_url && !broken ? (
          <img
            className={tall ? "is-tall" : ""}
            src={team.photo_url}
            alt={team.manager}
            onLoad={(e) => setTall(e.target.naturalHeight > e.target.naturalWidth * 1.7)}
            onError={() => setBroken(true)}
          />
        ) : (
          <Crest team={team} />
        )}
        <div className="poster-name">
          {first && <small>{first}</small>}
          <b>{last}</b>
        </div>
      </div>
    </Tag>
  );
}
