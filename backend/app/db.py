"""Database tables and sessions."""

import threading
from contextlib import contextmanager
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, LargeBinary, String, Text, create_engine, false, inspect, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from .config import DATABASE_URL, IS_SQLITE

if IS_SQLITE:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # pre_ping: free Postgres hosts drop idle connections.
    # prepare_threshold=None: also safe behind a connection pooler such as PgBouncer.
    engine = create_engine(
        DATABASE_URL, pool_pre_ping=True, pool_size=3, connect_args={"prepare_threshold": None}
    )


class Base(DeclarativeBase):
    pass


class Team(Base):
    __tablename__ = "teams"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60))
    manager: Mapped[str] = mapped_column(String(60))
    color: Mapped[str] = mapped_column(String(7))
    budget: Mapped[int | None] = mapped_column(BigInteger)  # None = no limit
    password_hash: Mapped[str | None] = mapped_column(String(200))  # None = manager can't sign in
    photo_url: Mapped[str] = mapped_column(Text, default="")  # the manager's photo


class Player(Base):
    __tablename__ = "players"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    position: Mapped[str] = mapped_column(String(40), default="")
    club: Mapped[str] = mapped_column(String(80), default="")
    nationality: Mapped[str] = mapped_column(String(60), default="")
    age: Mapped[int | None]
    base_price: Mapped[int] = mapped_column(BigInteger, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")
    photo_url: Mapped[str] = mapped_column(Text, default="")
    # Iconic players are never auctioned: a draw gives each one to a random team, for free.
    iconic: Mapped[bool] = mapped_column(default=False, server_default=false())
    # Emergency players are only listed: never auctioned, never drawn.
    emergency: Mapped[bool] = mapped_column(default=False, server_default=false())
    turn: Mapped[int | None]  # place within their position; None = after the numbered ones
    skips: Mapped[int] = mapped_column(default=0, server_default="0")  # higher comes up later; -1 = sold back, so next
    status: Mapped[str] = mapped_column(String(10), default="available")  # available | sold | unsold
    team_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id"))
    sold_price: Mapped[int | None] = mapped_column(BigInteger)
    sold_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SellBack(Base):
    """A player a team gave up to get its money back. That team can't buy them again."""

    __tablename__ = "sell_backs"
    id: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[int] = mapped_column(ForeignKey("players.id"))
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    price: Mapped[int] = mapped_column(BigInteger)  # what the team paid, and got back
    sold_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # when it bought them, for undo


class Photo(Base):
    """Uploaded photos live in the database because free hosts wipe their disks."""

    __tablename__ = "photos"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    mime: Mapped[str] = mapped_column(String(20))
    data: Mapped[bytes] = mapped_column(LargeBinary)


class Auction(Base):
    """One row: the event itself and who is on screen."""

    __tablename__ = "auction"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(80))
    currency: Mapped[str] = mapped_column(String(8), default="")
    current_player_id: Mapped[int | None]
    iconic_draw: Mapped[bool] = mapped_column(default=False, server_default=false())  # the draw is on screen
    emergency_show: Mapped[bool] = mapped_column(default=False, server_default=false())  # so are the emergency players
    squad_min: Mapped[int] = mapped_column(default=10, server_default="10")  # players each team needs; 0 = no minimum
    squad_max: Mapped[int] = mapped_column(default=10, server_default="10")  # the most a team can have; 0 = no maximum


DEFAULT_TEAMS = [("#D3222F", 1), ("#1D4FD7", 2), ("#F5B800", 3), ("#6C2BA8", 4)]


# Columns added after the first release. create_all() makes missing tables but
# never changes existing ones, so older databases get these added here.
NEW_COLUMNS = {
    "teams": {"password_hash": "VARCHAR(200)", "photo_url": "TEXT NOT NULL DEFAULT ''"},
    "players": {
        "iconic": "BOOLEAN NOT NULL DEFAULT FALSE",
        "emergency": "BOOLEAN NOT NULL DEFAULT FALSE",
        "turn": "INTEGER",
        "skips": "INTEGER NOT NULL DEFAULT 0",
    },
    "auction": {
        "iconic_draw": "BOOLEAN NOT NULL DEFAULT FALSE",
        "emergency_show": "BOOLEAN NOT NULL DEFAULT FALSE",
        "squad_min": "INTEGER NOT NULL DEFAULT 10",
        "squad_max": "INTEGER NOT NULL DEFAULT 10",
    },
}


def add_missing_columns(bind) -> None:
    for table, columns in NEW_COLUMNS.items():
        existing = {c["name"] for c in inspect(bind).get_columns(table)}
        for name, sql_type in columns.items():
            if name not in existing:
                with bind.begin() as conn:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {sql_type}"))


def init_db() -> None:
    Base.metadata.create_all(engine)
    add_missing_columns(engine)
    with Session(engine) as db:
        if db.get(Auction, 1) is None:
            db.add(Auction(id=1, title="Player Auction", currency=""))
            for color, n in DEFAULT_TEAMS:
                db.add(Team(id=n, name=f"Team {n}", manager=f"Manager {n}", color=color))
            db.commit()


# Changes run one at a time so that checks such as "is this player still
# unsold?" cannot race. This relies on running a single server process.
_write_lock = threading.Lock()
_version = 0


def version() -> int:
    return _version


@contextmanager
def write():
    global _version
    with _write_lock, Session(engine) as db:
        yield db
        db.commit()
        _version += 1
