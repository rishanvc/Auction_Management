"""Settings, all read from environment variables."""

import os
import secrets
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST = Path(os.getenv("FRONTEND_DIST", BACKEND_DIR.parent / "frontend" / "dist"))


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        return f"sqlite:///{(BACKEND_DIR / 'auction.db').as_posix()}"
    # Hosts hand out postgres:// or postgresql://; SQLAlchemy needs the driver named.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


DATABASE_URL = _database_url()
IS_SQLITE = DATABASE_URL.startswith("sqlite")

ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
if not ADMIN_PASSWORD:
    # RENDER is set by the host. Never run a public site on the local default.
    if not IS_SQLITE or os.getenv("RENDER"):
        raise RuntimeError("Set the ADMIN_PASSWORD environment variable.")
    ADMIN_PASSWORD = "admin"

if IS_SQLITE and os.getenv("RENDER"):
    # Render wipes the disk on every restart, so SQLite would lose the auction.
    raise RuntimeError("Set DATABASE_URL to a Postgres database (render.yaml does this for you).")

# Without SECRET_KEY, admins are signed out whenever the server restarts.
SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_hex(32)
