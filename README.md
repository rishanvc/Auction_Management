# Football Player Auction

A website for running a live, in-person player auction with four team managers.
Bidding happens in the room. The admin uses this site to put each player on the
big screen, record who won and for how much, and keep every team's squad up to date.

- **React** frontend (Vite), **Python** backend (FastAPI + SQLAlchemy)
- Runs free on **Render**: the website and a Postgres database, side by side

## What's in it

| Page | Who it's for | What it shows |
| --- | --- | --- |
| **Live** (`/`) | The projector / big screen | Each player walks out as a football-game style card filled by their photo, with their position at the bottom (the frame is bronze, silver, gold or holographic by base price). A sale brings a gavel stamp, a price counter, confetti in the buying team's colours and a lower-third banner. Team tiles, a progress bar and a ticker of the latest signings run along the bottom. Updates by itself every 1.5 seconds. Click the speaker icon for gavel sounds and the frame icon for full screen. |
| **Teams** (`/teams`, `/teams/1`…) | Managers and audience | Each manager's squad, with what they paid and what they have left; each team page lays the squad out on a pitch by position. |
| **Players** (`/players`) | Anyone | Every player, searchable, with status (waiting / sold / unsold). |
| **Managers** (`/manager`) | The four team managers | Sign in with their own password to see a live, view-only dashboard: the player up now and whether their budget covers the base price, who is coming up, their squad on a pitch, money left, and their rivals. |
| **Admin** (`/admin`) | The person running the auction | Password protected. Run the auction, manage players and teams, settings. |

### Running the auction from the Live screen

The laptop on the projector can run everything without opening the Admin page. Click the **lock icon** at the top right of
the Live screen and enter the admin password once (it lasts 24 hours). Then for each player:

1. **Click the winning team's tile** at the bottom (or press **1–4**).
2. **Type the final amount** in the pop-up above the team and press **Sell** (or Enter). Clicking another team moves it; **Esc** or clicking elsewhere closes it.
3. **Next player →** (or **N**). **Undo sale** is beside it, and needs a second click.

**Unsold** and **Skip** are the small buttons at the bottom right. The buttons only appear on a device that has entered the password; everyone
else with the link just watches. Click the lock again to hide them.

### The same workflow from the Admin page

1. **Next player →** puts the next player on the big screen (or **Random player**, or **Show** any player in the list).
2. The managers bid in the room.
3. Type the **final price**. Shorthand works: `5l` (5 lakh), `1cr`, `500k`, `2.5m`, `1,500`. With ₹ as the currency, amounts show in Indian style (₹20,00,000, ₹20L).
4. Click the **team** that won. If budgets are set, teams that can't afford the price are marked and blocked.
5. **Confirm**. The player joins that team's squad, and the big screen shows **SOLD**.
6. Nobody bid? **Mark unsold**. Unsold players can be shown again later.

Keyboard shortcuts on the admin page (when not typing in a box): **N** next player, **R** random player, **U** unsold, **1–4** pick a team; **Enter** in the price box confirms and **Esc** leaves it.

Mistakes can be fixed: **Undo sale** puts a player back in the queue, and **Reset auction** (Settings) clears every result.

### Before the auction

- **Players tab**: add players one by one (with a photo upload or image link), or import a spreadsheet saved as CSV.
  Only `name` is required. Other columns: `position, age, base_price, photo_url, notes`.
  There's a **Download template** button, and [`sample-players.csv`](sample-players.csv) has 8 made-up players for a rehearsal.
- **Teams tab**: set each team's name, manager, manager photo, colour and (optionally) budget.
  Under **Manager login**, click **Generate** then **Turn on login**, and **Copy** the details to send to that manager.
  A password is shown only once; if it's lost, set a new one. Changing it or turning the login off signs that manager out.
  Managers can only watch: sales are always recorded by the admin. The Live, Teams and Players pages stay open to anyone with the link.
- **Settings tab**: auction title and currency symbol (₹, €, £, $…). This is also where you **download the results** as CSV.

## Run it on your computer

You need Python 3.12+ and Node.js 20.19+.

**First time only**, install everything:

```powershell
cd backend; python -m venv .venv; .venv\Scripts\pip install -r requirements-dev.txt; cd ..
```

```powershell
cd frontend; npm install; cd ..
```

**Then, to work on the code**, run these in two terminals:

```powershell
cd backend; .venv\Scripts\uvicorn app.main:app --reload
```

```powershell
cd frontend; npm run dev
```

Open http://localhost:5173. Locally the admin password is `admin` and the data is kept in `backend/auction.db` (SQLite).
To use a different password, set `$env:ADMIN_PASSWORD = "…"` before starting the backend.

Run the backend tests:

```powershell
cd backend; .venv\Scripts\python -m pytest
```

## Put it online for free

Everything runs on **Render**'s free plan: the website and its Postgres database sit in the same data centre and
talk over Render's private network, so database queries take about a millisecond.
Your code needs to be in a GitHub repository first.

1. **Region.** [`render.yaml`](render.yaml) puts the website and database in `singapore`, Render's closest
   region to Kerala. To use another (`oregon`, `ohio`, `virginia`, `frankfurt`), change both `region` lines
   before the first deploy; it can't be changed afterwards.
2. Sign up at [render.com](https://render.com) with your GitHub account.
3. Click **New → Blueprint** and pick this repository. Render reads `render.yaml` and creates both the
   database and the website, and connects them for you.
4. It asks for one value, `ADMIN_PASSWORD`: the password for the Admin page. Choose a strong one, since the site is public.
5. Click **Apply**. The first build takes a few minutes. Your site will be at `https://player-auction-xxxx.onrender.com`.

Every push to GitHub redeploys automatically.

### Things to know about the free plans

- **Render's free plan sleeps after 15 minutes with no visitors**, and the next visit takes about a minute to wake it.
  **Open the site a few minutes before the auction starts.** Once the Live page is open, it keeps the site awake.
- **The free database expires 30 days after it is created**, counted from the first deploy.
  Deploy no more than a few weeks before the auction. After it expires you get 14 days to upgrade, then Render deletes it.
- **There are no backups on the free database.** When the auction ends, download the results
  (Admin → Settings → **Download results**) so you keep a copy.
- Storage is 1 GB. Photos are stored in the database, about 100 KB each after the site shrinks them,
  so even hundreds of players use a small fraction of it.
- A Render workspace can only have **one** free database at a time.
- The database only accepts connections from the website, not from the internet.
- Run **one** copy of the server (Render's default). The server keeps sales in order with an in-memory lock.

## Project layout

```
backend/
  app/main.py      API routes and auction rules; also serves the built React app
  app/db.py        Database tables
  app/auth.py      Admin and manager passwords, sign-in tokens
  app/config.py    Settings from environment variables
  tests/           pytest tests for the auction rules
frontend/
  src/pages/       Live screen, Teams, Players, Managers, Admin
  src/auctioneer.js  Selling rules and shortcuts shared by the Live screen and Admin
  src/store.jsx    Fetches the auction state and keeps every screen in sync
Dockerfile         Builds the React app and the Python server into one image
render.yaml        Render deployment settings
```

### Environment variables

| Name | Needed | What it does |
| --- | --- | --- |
| `ADMIN_PASSWORD` | Online: yes | Password for the Admin page. Locally it defaults to `admin`. |
| `DATABASE_URL` | Online: yes | Postgres connection string. `render.yaml` fills it in. Without it, a local SQLite file is used. |
| `SECRET_KEY` | Recommended | Signs admin sessions. Without it, the admin is signed out whenever the server restarts. `render.yaml` generates one. |
