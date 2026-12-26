"""Player auction API. Also serves the built React app in production."""

import csv
import io
import random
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
from .db import Auction, Photo, Player, Team, engine, init_db, version, write
from .schemas import (
    LoginIn,
    ManagerLoginIn,
    NextIn,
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


def build_state(db: Session) -> dict:
    auction = db.get(Auction, 1)
    return {
        "auction": {
            "title": auction.title,
            "currency": auction.currency,
            "current_player_id": auction.current_player_id,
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
                    "notes", "photo_url", "status", "team_id", "sold_price",
                )},
                "sold_at": p.sold_at.isoformat() if p.sold_at else None,
            }
            for p in db.scalars(select(Player).order_by(Player.id))
        ],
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


def clear_sale(player: Player) -> None:
    player.status = "available"
    player.team_id = player.sold_price = player.sold_at = None


@admin.post("/auction/show")
def show_player(body: ShowIn):
    with write() as db:
        if body.player_id is not None:
            player = find_player(db, body.player_id)
            if player.status == "unsold":
                player.status = "available"
        db.get(Auction, 1).current_player_id = body.player_id
    return current_state()


@admin.post("/auction/next")
def next_player(body: NextIn):
    with write() as db:
        auction = db.get(Auction, 1)
        current = auction.current_player_id or 0
        ids = list(db.scalars(
            select(Player.id)
            .where(Player.status == "available", Player.id != current)
            .order_by(Player.id)
        ))
        if not ids:
            raise HTTPException(409, "No more players are waiting to be auctioned.")
        if body.random:
            auction.current_player_id = random.choice(ids)
        else:
            # Carry on down the list, then wrap round to anyone skipped.
            auction.current_player_id = next((i for i in ids if i > current), ids[0])
    return current_state()


@admin.post("/auction/sell")
def sell_player(body: SellIn):
    with write() as db:
        player = find_on_screen(db, body.player_id)
        team = db.get(Team, body.team_id)
        if team is None:
            raise HTTPException(404, "That team does not exist.")
        if team.budget is not None:
            left = team.budget - spent_by(db, team.id)
            if body.price > left:
                raise HTTPException(409, f"{team.name} only has {left:,} left to spend.")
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
        for player in db.scalars(select(Player).where(Player.status == "unsold")):
            player.status = "available"
    return current_state()


@admin.post("/auction/reset")
def reset_auction():
    with write() as db:
        for player in db.scalars(select(Player)):
            clear_sale(player)
        db.get(Auction, 1).current_player_id = None
    return current_state()


@admin.post("/players/{player_id}/undo")
def undo_result(player_id: int):
    with write() as db:
        clear_sale(find_player(db, player_id))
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
        db.delete(player)
    return current_state()


@admin.delete("/players")
def delete_all_players():
    with write() as db:
        db.get(Auction, 1).current_player_id = None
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
NUMBER_FIELDS = {"age", "base_price"}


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
    with write() as db:
        auction = db.get(Auction, 1)
        auction.title, auction.currency = body.title, body.currency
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
