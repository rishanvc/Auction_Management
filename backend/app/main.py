"""Player auction API. Also serves the built React app in production."""

import csv
import io
import random
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import auth
from .config import FRONTEND_DIST
from .db import Auction, Photo, Player, SellBack, Team, engine, init_db, version, write
from .schemas import (
    LoginIn,
    ManagerLoginIn,
    PasswordIn,
    PlayerIn,
    SellIn,
    SettingsIn,
    ShowIn,
    TeamIn,
    UnsoldIn,
)

MAX_PHOTO_BYTES = 2_000_000
MAX_CSV_BYTES = 1_000_000
PHOTO_PREFIX = "/api/photos/"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Player Auction", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000)
public = APIRouter(prefix="/api")
admin = APIRouter(prefix="/api", dependencies=[Depends(auth.require_admin)])


def describe_errors(errors) -> str:
    parts = []
    for e in errors:
        field = str(e["loc"][-1]).replace("_", " ") if e["loc"] else "input"
        parts.append(f"{field}: {e['msg'].removeprefix('Value error, ')}")
    return "; ".join(parts)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    return JSONResponse({"detail": describe_errors(exc.errors())}, status_code=422)


# ---------- Reading ----------

_cache: tuple[int, dict] | None = None
# Lets screens tell a restarted server (version back at 0) from an old reply.
BOOT_ID = uuid.uuid4().hex[:8]


# Players come up by position. The first pattern that fits counts, so "defensive midfielder" is a midfielder.
LINES = [
    (r"keeper|^gk$", 0),
    (r"mid|holding|playmaker|^(cdm|dm|cam|am|lm|rm|cm)$", 2),
    (r"back|defen[cd]|^def$|sweeper|^(lwb|rwb|cb|lb|rb|fb)$", 1),
    (r"wing|striker|forward|attack|^(st|lw|rw|cf|fw)$", 3),
]


def turn_key(player: Player) -> tuple:
    """Sorts players into auction order: goalkeepers, defenders, midfielders, strikers, then no position."""
    position = player.position.strip().lower()
    line = next((n for pattern, n in LINES if re.search(pattern, position)), 4)
    return (player.skips, line, player.turn is None, player.turn or 0, player.id)


def build_state(db: Session) -> dict:
    auction = db.get(Auction, 1)
    players = list(db.scalars(select(Player).order_by(Player.id)))
    place = {p.id: n for n, p in enumerate(sorted(players, key=turn_key))}
    sell_backs = list(db.scalars(select(SellBack).order_by(SellBack.id)))
    return {
        "auction": {
            "title": auction.title,
            "currency": auction.currency,
            "current_player_id": auction.current_player_id,
            "iconic_draw": auction.iconic_draw,
            "emergency_show": auction.emergency_show,
            "squad_min": auction.squad_min,
            "squad_max": auction.squad_max,
        },
        "teams": [
            {
                **{c: getattr(t, c) for c in ("id", "name", "manager", "color", "budget", "photo_url")},
                "has_login": t.password_hash is not None,
            }
            for t in db.scalars(select(Team).order_by(Team.id))
        ],
        "players": [
            {
                **{c: getattr(p, c) for c in (
                    "id", "name", "position", "club", "nationality", "age", "base_price",
                    "notes", "photo_url", "iconic", "emergency", "turn", "status", "team_id", "sold_price",
                )},
                "sold_at": p.sold_at.isoformat() if p.sold_at else None,
                "place": place[p.id],
                "barred": sorted({s.team_id for s in sell_backs if s.player_id == p.id}),  # teams that can't buy them
            }
            for p in players
        ],
        "sell_backs": [{c: getattr(s, c) for c in ("id", "player_id", "team_id", "price")} for s in sell_backs],
    }


def current_state() -> dict:
    """Screens poll this constantly, so only touch the database after a change."""
    global _cache
    cached, now = _cache, version()
    if cached and cached[0] == now:
        return cached[1]
    with Session(engine) as db:
        # Labelled with the version read before building, so the label is never newer than the data.
        state = {**build_state(db), "version": now, "boot": BOOT_ID}
    _cache = (now, state)
    return state


@public.get("/state")
def get_state(since: str = ""):
    state = current_state()
    if since == f"{state['boot']}:{state['version']}":
        return Response(status_code=204, headers={"Cache-Control": "no-store"})  # nothing changed
    return JSONResponse(state, headers={"Cache-Control": "no-store"})


@public.get("/health")
def health():
    return {"ok": True}


@public.get("/photos/{photo_id}")
def get_photo(photo_id: str):
    with Session(engine) as db:
        photo = db.get(Photo, photo_id)
        if photo is None:
            raise HTTPException(404, "Photo not found.")
        return Response(
            photo.data,
            media_type=photo.mime,
            headers={
                "Cache-Control": "public, max-age=31536000, immutable",
                "X-Content-Type-Options": "nosniff",
            },
        )


@public.post("/login")
def login(body: LoginIn):
    return {"token": auth.admin_login(body.password)}


@admin.get("/session")
def session():
    return {"ok": True}


@public.post("/manager/login")
def manager_login(body: ManagerLoginIn):
    return {"token": auth.manager_login(body.team_id, body.password), "team_id": body.team_id}


@public.get("/manager/me")
def manager_me(team_id: int = Depends(auth.require_manager)):
    return {"team_id": team_id}


# ---------- Running the auction ----------


def find_player(db: Session, player_id: int) -> Player:
    player = db.get(Player, player_id)
    if player is None:
        raise HTTPException(404, "That player no longer exists.")
    return player


def find_on_screen(db: Session, player_id: int) -> Player:
    """The admin's screen may be out of date; never sell a player who is not up."""
    player = find_player(db, player_id)
    if db.get(Auction, 1).current_player_id != player_id:
        raise HTTPException(409, f"{player.name} is not the player on screen.")
    if player.status == "sold":
        raise HTTPException(409, f"{player.name} is already sold. Undo the sale first.")
    return player


def spent_by(db: Session, team_id: int) -> int:
    return int(db.scalar(select(func.sum(Player.sold_price)).where(Player.team_id == team_id)) or 0)


def check_budget(db: Session, team: Team, price: int) -> None:
    if team.budget is not None and price > (left := team.budget - spent_by(db, team.id)):
        raise HTTPException(409, f"{team.name} only has {left:,} left to spend.")


def check_room(db: Session, team: Team) -> None:
    """Iconic players count too, so until the draw is done each team without one keeps a place free."""
    most = db.get(Auction, 1).squad_max
    if not most:
        return
    size, iconic = db.execute(
        select(func.count(), func.count().filter(Player.iconic)).where(Player.team_id == team.id)
    ).one()
    if size >= most:
        raise HTTPException(409, f"{team.name} already has {size} players. A team can have {most} at most.")
    to_draw = db.scalar(select(Player.id).where(Player.iconic, Player.status != "sold").limit(1))
    if size == most - 1 and to_draw and not iconic:
        raise HTTPException(409, f"The last place in {team.name} is kept for an iconic player.")


def clear_sale(player: Player) -> None:
    player.status = "available"
    player.team_id = player.sold_price = player.sold_at = None
    player.skips = 0


def put_on_screen(db: Session, player_id: int | None, *, iconic_draw: bool = False, emergency_show: bool = False) -> None:
    """One player, the iconic draw, the emergency players, or (with none of them) the waiting screen."""
    auction = db.get(Auction, 1)
    auction.current_player_id = player_id
    auction.iconic_draw = iconic_draw
    auction.emergency_show = emergency_show


@admin.post("/auction/show")
def show_player(body: ShowIn):
    with write() as db:
        if body.player_id is not None:
            player = find_player(db, body.player_id)
            if player.iconic:
                raise HTTPException(409, f"{player.name} is an iconic player, so they go to a team by draw.")
            if player.emergency:
                raise HTTPException(409, f"{player.name} is an emergency player, so they are not auctioned.")
            if player.status == "unsold":
                player.status = "available"
        put_on_screen(db, body.player_id)
    return current_state()


@admin.post("/auction/next")
def next_player():
    with write() as db:
        current_id = db.get(Auction, 1).current_player_id or 0
        waiting = list(db.scalars(select(Player).where(
            Player.status == "available", Player.iconic.is_(False), Player.emergency.is_(False),
            Player.id != current_id,
        )))
        if not waiting:
            raise HTTPException(409, "No more players are waiting to be auctioned.")
        current = db.get(Player, current_id)
        if current and current.status == "available":
            current.skips = max(p.skips for p in waiting) + 1  # passed over, so they come back after everyone else
        put_on_screen(db, min(waiting, key=turn_key).id)
    return current_state()


@admin.post("/auction/sell")
def sell_player(body: SellIn):
    with write() as db:
        player = find_on_screen(db, body.player_id)
        team = db.get(Team, body.team_id)
        if team is None:
            raise HTTPException(404, "That team does not exist.")
        if body.price < player.base_price:
            raise HTTPException(409, f"{player.name} can't be sold below the base price of {player.base_price:,}.")
        if db.scalar(select(SellBack.id).where(SellBack.player_id == player.id, SellBack.team_id == team.id).limit(1)):
            raise HTTPException(409, f"{team.name} sold {player.name} back, so they can't buy this player again.")
        check_room(db, team)
        check_budget(db, team, body.price)
        player.status = "sold"
        player.team_id = team.id
        player.sold_price = body.price
        player.sold_at = datetime.now(timezone.utc)
    return current_state()


@admin.post("/auction/unsold")
def mark_unsold(body: UnsoldIn):
    with write() as db:
        find_on_screen(db, body.player_id).status = "unsold"
    return current_state()


@admin.post("/auction/requeue-unsold")
def requeue_unsold():
    with write() as db:
        last = db.scalar(select(func.max(Player.skips)).where(Player.status == "available")) or 0
        for player in db.scalars(select(Player).where(Player.status == "unsold")):
            player.status = "available"
            player.skips = last + 1  # the others get their first chance before these get a second
    return current_state()


@admin.post("/auction/reset")
def reset_auction():
    with write() as db:
        for player in db.scalars(select(Player)):
            clear_sale(player)
        db.query(SellBack).delete()
        put_on_screen(db, None)
    return current_state()


@admin.post("/iconic/open")
def open_iconic_draw():
    with write() as db:
        if not db.scalar(select(func.count()).where(Player.iconic)):
            raise HTTPException(409, "Mark the iconic players first, in Admin → Players.")
        put_on_screen(db, None, iconic_draw=True)
    return current_state()


@admin.post("/iconic/draw")
def draw_iconic_players():
    """Gives every iconic player without a team to a random one, always out of the teams with the fewest iconic players."""
    with write() as db:
        if not db.get(Auction, 1).iconic_draw:
            raise HTTPException(409, "Open the iconic draw first.")
        waiting = list(db.scalars(select(Player).where(Player.iconic, Player.status != "sold").order_by(Player.id)))
        if not waiting:
            raise HTTPException(409, "Every iconic player already has a team.")
        drawn = list(db.scalars(select(Player.team_id).where(Player.iconic, Player.status == "sold")))
        teams = list(db.scalars(select(Team.id)))
        for player in waiting:
            fewest = min(drawn.count(t) for t in teams)
            player.status = "sold"
            player.team_id = random.SystemRandom().choice([t for t in teams if drawn.count(t) == fewest])
            player.sold_price = 0
            player.sold_at = datetime.now(timezone.utc)
            drawn.append(player.team_id)
    return current_state()


@admin.post("/iconic/redo")
def redo_iconic_draw():
    with write() as db:
        for player in db.scalars(select(Player).where(Player.iconic)):
            clear_sale(player)
        put_on_screen(db, None, iconic_draw=True)
    return current_state()


@admin.post("/emergency/open")
def show_emergency_players():
    with write() as db:
        if not db.scalar(select(func.count()).where(Player.emergency)):
            raise HTTPException(409, "There are no emergency players.")
        put_on_screen(db, None, emergency_show=True)
    return current_state()


@admin.post("/players/{player_id}/undo")
def undo_result(player_id: int):
    with write() as db:
        clear_sale(find_player(db, player_id))
    return current_state()


@admin.post("/players/{player_id}/sell-back")
def sell_back(player_id: int):
    """For a team that runs out of money: it gets the price back, and the player is auctioned again to the others."""
    with write() as db:
        player = find_player(db, player_id)
        if player.status != "sold":
            raise HTTPException(409, f"{player.name} is not in a team.")
        if player.iconic:
            raise HTTPException(409, f"{player.name} is an iconic player, so they stay with their team.")
        db.add(SellBack(player_id=player.id, team_id=player.team_id, price=player.sold_price, sold_at=player.sold_at))
        clear_sale(player)
        player.skips = -1  # comes up next, while the other teams still have places to fill
    return current_state()


@admin.post("/sell-backs/{sell_back_id}/undo")
def undo_sell_back(sell_back_id: int):
    with write() as db:
        record = db.get(SellBack, sell_back_id)
        if record is None:
            raise HTTPException(404, "That was already undone.")
        player = find_player(db, record.player_id)
        if player.status == "sold":
            raise HTTPException(409, f"{player.name} already has a new team. Undo that sale first.")
        team = db.get(Team, record.team_id)
        check_room(db, team)
        check_budget(db, team, record.price)
        player.status, player.team_id = "sold", record.team_id
        player.sold_price, player.sold_at = record.price, record.sold_at
        if db.get(Auction, 1).current_player_id == player.id:
            put_on_screen(db, None)
        db.delete(record)
    return current_state()


# ---------- Players ----------


def delete_uploaded_photo(db: Session, owner: Player | Team) -> None:
    if owner.photo_url.startswith(PHOTO_PREFIX):
        photo = db.get(Photo, owner.photo_url.removeprefix(PHOTO_PREFIX))
        if photo:
            db.delete(photo)


async def read_photo(request: Request) -> tuple[bytes, str]:
    data = await read_limited(request, MAX_PHOTO_BYTES, "photo")
    mime = image_type(data)
    if mime is None:
        raise HTTPException(415, "Use a JPEG, PNG or WebP photo.")
    return data, mime


def store_photo(db: Session, owner: Player | Team, data: bytes, mime: str) -> None:
    delete_uploaded_photo(db, owner)
    photo = Photo(id=uuid.uuid4().hex, mime=mime, data=data)
    db.add(photo)
    owner.photo_url = PHOTO_PREFIX + photo.id


@admin.post("/players", status_code=201)
def add_player(body: PlayerIn):
    if body.photo_url.startswith(PHOTO_PREFIX):
        raise HTTPException(422, "photo url: must start with https://")
    with write() as db:
        player = Player(**body.model_dump())
        db.add(player)
        db.flush()
        player_id = player.id
    return {"id": player_id, "state": current_state()}


@admin.put("/players/{player_id}")
def edit_player(player_id: int, body: PlayerIn):
    with write() as db:
        player = find_player(db, player_id)
        if body.photo_url != player.photo_url:
            if body.photo_url.startswith(PHOTO_PREFIX):
                raise HTTPException(422, "photo url: must start with https://")
            delete_uploaded_photo(db, player)
        if (body.iconic, body.emergency) != (player.iconic, player.emergency):
            if player.status == "sold":
                raise HTTPException(409, f"{player.name} already has a team. Undo that before changing the player type.")
            player.status = "available"
            if db.get(Auction, 1).current_player_id == player_id:
                put_on_screen(db, None)
        for field, value in body.model_dump().items():
            setattr(player, field, value)
    return {"id": player_id, "state": current_state()}


@admin.delete("/players/{player_id}")
def delete_player(player_id: int):
    with write() as db:
        player = find_player(db, player_id)
        if player.status == "sold":
            raise HTTPException(409, f"{player.name} is sold. Undo the sale before deleting.")
        auction = db.get(Auction, 1)
        if auction.current_player_id == player_id:
            auction.current_player_id = None
        delete_uploaded_photo(db, player)
        db.query(SellBack).where(SellBack.player_id == player_id).delete()
        db.delete(player)
    return current_state()


@admin.delete("/players")
def delete_all_players():
    with write() as db:
        put_on_screen(db, None)
        db.query(SellBack).delete()
        db.query(Player).delete()
        # The managers' photos are in the same table and stay.
        managers = [url.removeprefix(PHOTO_PREFIX) for url in db.scalars(select(Team.photo_url))]
        db.query(Photo).where(Photo.id.not_in(managers)).delete()
    return current_state()


async def read_limited(request: Request, limit: int, what: str) -> bytes:
    data = b""
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise HTTPException(413, f"That {what} is too large.")
    return data


def image_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


@admin.put("/players/{player_id}/photo")
async def upload_photo(player_id: int, request: Request):
    data, mime = await read_photo(request)

    def save():
        with write() as db:
            store_photo(db, find_player(db, player_id), data, mime)
        return current_state()

    return await run_in_threadpool(save)


CSV_FIELDS = set(PlayerIn.model_fields)
NUMBER_FIELDS = {"age", "base_price", "turn"}


def parse_players_csv(data: bytes) -> list[PlayerIn]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")  # Excel's plain "CSV" on Windows
    first_line = text.split("\n", 1)[0]
    delimiter = ";" if first_line.count(";") > first_line.count(",") else ","
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    header = [h.strip().lower().replace(" ", "_") for h in next(reader, [])]
    if "name" not in header:
        raise HTTPException(422, "The first row must be column headings, including “name”.")

    players, problems = [], []
    for row in reader:
        values = {
            key: cell.strip()
            for key, cell in zip(header, row)
            if key in CSV_FIELDS and cell.strip()
        }
        if not values:
            continue
        for key in NUMBER_FIELDS & values.keys():
            values[key] = values[key].replace(",", "").replace(" ", "")
        try:
            player = PlayerIn(**values)
            if player.photo_url.startswith(PHOTO_PREFIX):
                raise HTTPException(422, "Photo links must start with https://")
            players.append(player)
        except ValidationError as exc:
            problems.append(f"Row {reader.line_num}: {describe_errors(exc.errors())}")
    if problems:
        more = f" (and {len(problems) - 5} more)" if len(problems) > 5 else ""
        raise HTTPException(422, "Nothing was imported. " + " | ".join(problems[:5]) + more)
    if not players:
        raise HTTPException(422, "The file has headings but no players.")
    return players


@admin.post("/players/import")
async def import_players(request: Request):
    data = await read_limited(request, MAX_CSV_BYTES, "file")
    players = parse_players_csv(data)

    def save():
        with write() as db:
            db.add_all([Player(**p.model_dump()) for p in players])
        return {"imported": len(players), "state": current_state()}

    return await run_in_threadpool(save)


# ---------- Teams and settings ----------


def find_team(db: Session, team_id: int) -> Team:
    team = db.get(Team, team_id)
    if team is None:
        raise HTTPException(404, "That team does not exist.")
    return team


@admin.put("/teams/{team_id}")
def edit_team(team_id: int, body: TeamIn):
    with write() as db:
        team = find_team(db, team_id)
        spent = spent_by(db, team_id)
        if body.budget is not None and body.budget < spent:
            raise HTTPException(409, f"{team.name} has already spent {spent:,}. Set a higher budget.")
        for field, value in body.model_dump().items():
            setattr(team, field, value)
    return current_state()


@admin.put("/teams/{team_id}/photo")
async def upload_manager_photo(team_id: int, request: Request):
    data, mime = await read_photo(request)

    def save():
        with write() as db:
            store_photo(db, find_team(db, team_id), data, mime)
        return current_state()

    return await run_in_threadpool(save)


@admin.delete("/teams/{team_id}/photo")
def remove_manager_photo(team_id: int):
    with write() as db:
        team = find_team(db, team_id)
        delete_uploaded_photo(db, team)
        team.photo_url = ""
    return current_state()


@admin.put("/teams/{team_id}/password")
def set_team_password(team_id: int, body: PasswordIn):
    hashed = auth.hash_password(body.password)  # slow on purpose, so outside the lock
    with write() as db:
        team = find_team(db, team_id)
        team.password_hash = hashed
    return current_state()


@admin.delete("/teams/{team_id}/password")
def remove_team_password(team_id: int):
    with write() as db:
        team = find_team(db, team_id)
        team.password_hash = None
    return current_state()


@admin.put("/settings")
def edit_settings(body: SettingsIn):
    if body.squad_max and body.squad_max < body.squad_min:
        raise HTTPException(422, f"A team needs {body.squad_min} players, so the most it can have can't be {body.squad_max}.")
    with write() as db:
        auction = db.get(Auction, 1)
        auction.title, auction.currency = body.title, body.currency
        auction.squad_min, auction.squad_max = body.squad_min, body.squad_max
    return current_state()


app.include_router(public)
app.include_router(admin)


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "DELETE"], include_in_schema=False)
def unknown_api(path: str):
    raise HTTPException(404, "Not found.")


# ---------- React app ----------

if (FRONTEND_DIST / "index.html").is_file():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def react_app(path: str):
        root = FRONTEND_DIST.resolve()
        file = (root / path).resolve()
        if path and file.is_file() and file.is_relative_to(root):
            return FileResponse(file)  # favicon and other files from public/
        # Any other path is a React Router page.
        return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})
