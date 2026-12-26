"""Sign-in for the admin (one password) and the managers (one password per team).

Signing in returns a token "<role>.<expires>.<signature>", where the role is
"admin" or "team-<id>". The signing key includes the password the token was
issued for, so changing a password signs that person out everywhere.
"""

import hashlib
import hmac
import secrets
import threading
import time

from fastapi import Header, HTTPException
from sqlalchemy.orm import Session

from .config import ADMIN_PASSWORD, SECRET_KEY
from .db import Team, engine

TOKEN_SECONDS = 24 * 3600
MAX_FAILURES = 10
WINDOW_SECONDS = 60
SCRYPT = {"n": 2**14, "r": 8, "p": 1, "dklen": 32}
SIGNED_OUT = "Your session has ended. Sign in again."

_failures: list[float] = []
_lock = threading.Lock()


# ---------- Passwords ----------


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **SCRYPT)
    return f"scrypt${salt.hex()}${digest.hex()}"


def _password_matches(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
        candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), **SCRYPT)
    except ValueError:
        return False
    return hmac.compare_digest(candidate.hex(), digest)


def _check(is_correct) -> None:
    """Runs a password check; after 10 wrong guesses in a minute, everyone waits."""
    now = time.time()
    with _lock:
        _failures[:] = [t for t in _failures if now - t < WINDOW_SECONDS]
        if len(_failures) >= MAX_FAILURES:
            raise HTTPException(429, "Too many wrong passwords. Wait a minute and try again.")
    if not is_correct():
        with _lock:
            _failures.append(now)
        raise HTTPException(401, "That password is not correct.")


# ---------- Tokens ----------


def _sign(payload: str, secret: str) -> str:
    key = f"{SECRET_KEY}:{secret}".encode()
    return hmac.new(key, payload.encode(), hashlib.sha256).hexdigest()


def _issue(role: str, secret: str) -> str:
    payload = f"{role}.{int(time.time()) + TOKEN_SECONDS}"
    return f"{payload}.{_sign(payload, secret)}"


def _read(authorization: str) -> tuple[str, str, str]:
    """Splits a bearer token into role, signed part and signature; refuses expired ones."""
    parts = authorization.removeprefix("Bearer ").strip().split(".")
    if len(parts) != 3 or not (parts[1].isascii() and parts[1].isdigit()) or int(parts[1]) < time.time():
        raise HTTPException(401, SIGNED_OUT)
    role, expires, signature = parts
    return role, f"{role}.{expires}", signature


def _verify(payload: str, signature: str, secret: str) -> None:
    if not hmac.compare_digest(signature.encode(), _sign(payload, secret).encode()):
        raise HTTPException(401, SIGNED_OUT)


def _team_password(team_id: int) -> str | None:
    with Session(engine) as db:
        team = db.get(Team, team_id)
        return team.password_hash if team else None


# ---------- Admin ----------


def admin_login(password: str) -> str:
    _check(lambda: hmac.compare_digest(password.encode(), ADMIN_PASSWORD.encode()))
    return _issue("admin", ADMIN_PASSWORD)


def require_admin(authorization: str = Header(default="")) -> None:
    role, payload, signature = _read(authorization)
    if role != "admin":
        raise HTTPException(403, "Only the admin can do that.")
    _verify(payload, signature, ADMIN_PASSWORD)


# ---------- Managers ----------


def manager_login(team_id: int, password: str) -> str:
    stored = _team_password(team_id)
    if stored is None:
        raise HTTPException(400, "This team has no login yet. Ask the admin to set a password.")
    _check(lambda: _password_matches(password, stored))
    return _issue(f"team-{team_id}", stored)


def require_manager(authorization: str = Header(default="")) -> int:
    """Returns the signed-in manager's team id."""
    role, payload, signature = _read(authorization)
    number = role.removeprefix("team-")
    if role == number or not (number.isascii() and number.isdigit()):
        raise HTTPException(401, SIGNED_OUT)
    stored = _team_password(int(number))
    if stored is None:
        raise HTTPException(401, "The admin turned off this login.")
    _verify(payload, signature, stored)
    return int(number)
