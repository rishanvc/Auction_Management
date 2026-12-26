import os
import tempfile

os.environ.setdefault("DATABASE_URL", "sqlite:///" + tempfile.mkdtemp().replace("\\", "/") + "/test.db")
os.environ["ADMIN_PASSWORD"] = "test-password"

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.main import app

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 50


@pytest.fixture
def anon():
    with TestClient(app) as client:
        yield client


@pytest.fixture
def api(anon):
    auth._failures.clear()
    token = anon.post("/api/login", json={"password": "test-password"}).json()["token"]
    with TestClient(app, headers={"Authorization": f"Bearer {token}"}) as client:
        client.delete("/api/players")
        for n in range(1, 5):
            team = {"name": f"Team {n}", "manager": f"Manager {n}", "color": "#112233"}
            assert client.put(f"/api/teams/{n}", json=team).status_code == 200
            client.delete(f"/api/teams/{n}/password")
        yield client


def add(api, name="Ann", **extra):
    return api.post("/api/players", json={"name": name, **extra}).json()["id"]


def player(api, player_id):
    return next(p for p in api.get("/api/state").json()["players"] if p["id"] == player_id)


def on_screen(api):
    return api.get("/api/state").json()["auction"]["current_player_id"]


def sell(api, player_id, team_id=1, price=100):
    return api.post(
        "/api/auction/sell", json={"player_id": player_id, "team_id": team_id, "price": price}
    )


def test_starts_with_four_teams(anon):
    assert len(anon.get("/api/state").json()["teams"]) == 4


@pytest.mark.parametrize("header", ["", "Bearer", "Bearer x.y", "Bearer 99999999999.bad", "Bearer é.é"])
def test_changes_need_admin(anon, header):
    headers = {"Authorization": header.encode()}
    assert anon.post("/api/auction/reset", headers=headers).status_code == 401
    assert anon.post("/api/players", json={"name": "X"}, headers=headers).status_code == 401


def test_expired_token_refused(anon):
    headers = {"Authorization": f"Bearer admin.1000.{auth._sign('admin.1000', 'test-password')}"}
    assert anon.get("/api/session", headers=headers).status_code == 401


def test_wrong_passwords_are_throttled(anon):
    auth._failures.clear()
    codes = [anon.post("/api/login", json={"password": "no"}).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]
    auth._failures.clear()


def test_sale_assigns_player_to_team(api):
    pid = add(api)
    api.post("/api/auction/next", json={})
    assert sell(api, pid, team_id=3, price=250).status_code == 200
    p = player(api, pid)
    assert (p["status"], p["team_id"], p["sold_price"]) == ("sold", 3, 250)
    assert on_screen(api) == pid  # stays up so the room sees the result


def test_cannot_sell_twice_or_off_screen(api):
    a, b = add(api, "A"), add(api, "B")
    api.post("/api/auction/show", json={"player_id": a})
    assert sell(api, b).status_code == 409
    assert sell(api, a).status_code == 200
    assert sell(api, a, team_id=2).status_code == 409
    assert player(api, a)["team_id"] == 1


def test_rejects_bad_price_and_team(api):
    pid = add(api)
    api.post("/api/auction/show", json={"player_id": pid})
    assert sell(api, pid, price=-1).status_code == 422
    assert sell(api, pid, team_id=9).status_code == 404
    assert player(api, pid)["status"] == "available"


def test_budget_is_enforced(api):
    team = {"name": "T", "manager": "M", "color": "#112233", "budget": 150}
    api.put("/api/teams/1", json=team)
    a, b = add(api, "A"), add(api, "B")
    api.post("/api/auction/show", json={"player_id": a})
    assert sell(api, a, price=100).status_code == 200
    api.post("/api/auction/show", json={"player_id": b})
    assert sell(api, b, price=51).status_code == 409
    assert sell(api, b, price=50).status_code == 200
    assert api.put("/api/teams/1", json={**team, "budget": 149}).status_code == 409


def test_undo_frees_player(api):
    pid = add(api)
    api.post("/api/auction/show", json={"player_id": pid})
    sell(api, pid)
    assert api.delete(f"/api/players/{pid}").status_code == 409
    api.post(f"/api/players/{pid}/undo")
    p = player(api, pid)
    assert (p["status"], p["team_id"], p["sold_price"]) == ("available", None, None)
    assert api.delete(f"/api/players/{pid}").status_code == 200
    assert on_screen(api) is None


def test_next_goes_in_order_wraps_and_ends(api):
    a, b, c = (add(api, n) for n in "ABC")
    seen = []
    for _ in range(3):
        api.post("/api/auction/next", json={})
        seen.append(on_screen(api))
    assert seen == [a, b, c]
    api.post("/api/auction/next", json={})
    assert on_screen(api) == a
    for pid in (a, b, c):
        api.post("/api/auction/show", json={"player_id": pid})
        api.post("/api/auction/unsold", json={"player_id": pid})
    assert api.post("/api/auction/next", json={}).status_code == 409
    api.post("/api/auction/requeue-unsold")
    assert api.post("/api/auction/next", json={"random": True}).status_code == 200


def test_reset_keeps_players(api):
    pid = add(api)
    api.post("/api/auction/show", json={"player_id": pid})
    sell(api, pid)
    api.post("/api/auction/reset")
    assert player(api, pid)["status"] == "available"
    assert on_screen(api) is None


def test_csv_import(api):
    data = "\ufeffName,Position,Base Price,Age\nJosé,Forward,\"1,500\",22\n\nLi,,,\n".encode()
    assert api.post("/api/players/import", content=data).json()["imported"] == 2
    players = api.get("/api/state").json()["players"]
    assert players[0]["name"] == "José" and players[0]["base_price"] == 1500
    semi = "name;base price\nZoë;20\n".encode("cp1252")
    assert api.post("/api/players/import", content=semi).json()["imported"] == 1


def test_bad_csv_imports_nothing(api):
    r = api.post("/api/players/import", content=b"name,age\nGood,20\nBad,abc\n")
    assert r.status_code == 422 and "Row 3" in r.json()["detail"]
    assert api.post("/api/players/import", content=b"foo,bar\n1,2\n").status_code == 422
    assert api.post("/api/players/import", content=b"").status_code == 422
    assert api.get("/api/state").json()["players"] == []


def test_photo_upload_replace_and_delete(api):
    pid = add(api)
    assert api.put(f"/api/players/{pid}/photo", content=b"<svg/>").status_code == 415
    api.put(f"/api/players/{pid}/photo", content=PNG)
    first = player(api, pid)["photo_url"]
    assert api.get(first).content == PNG
    api.put(f"/api/players/{pid}/photo", content=PNG)
    second = player(api, pid)["photo_url"]
    assert api.get(first).status_code == 404
    api.put(f"/api/players/{pid}", json={"name": "Ann", "photo_url": second})
    assert api.get(second).status_code == 200
    api.delete(f"/api/players/{pid}")
    assert api.get(second).status_code == 404


def test_photo_url_must_be_web_link(api):
    r = api.post("/api/players", json={"name": "X", "photo_url": "javascript:alert(1)"})
    assert r.status_code == 422


def test_state_says_when_nothing_changed(api):
    state = api.get("/api/state").json()
    since = f"{state['boot']}:{state['version']}"
    assert api.get(f"/api/state?since={since}").status_code == 204
    add(api)
    assert api.get(f"/api/state?since={since}").json()["version"] > state["version"]


# ---------- Manager logins ----------


def manager_login(client, team_id, password):
    return client.post("/api/manager/login", json={"team_id": team_id, "password": password})


def as_manager(token):
    return {"Authorization": f"Bearer {token}"}


def test_manager_signs_in_to_own_team(api, anon):
    assert api.put("/api/teams/2/password", json={"password": "lions-2026"}).status_code == 200
    teams = api.get("/api/state").json()["teams"]
    assert [t["has_login"] for t in teams] == [False, True, False, False]
    assert all("password_hash" not in t for t in teams)

    assert manager_login(anon, 2, "wrong-pass").status_code == 401
    assert manager_login(anon, 1, "lions-2026").status_code == 400  # team 1 has no login
    token = manager_login(anon, 2, "lions-2026").json()["token"]
    assert anon.get("/api/manager/me", headers=as_manager(token)).json() == {"team_id": 2}


def test_manager_cannot_run_the_auction(api, anon):
    api.put("/api/teams/3/password", json={"password": "secret-3"})
    token = manager_login(anon, 3, "secret-3").json()["token"]
    pid = add(api)
    api.post("/api/auction/show", json={"player_id": pid})
    sale = {"player_id": pid, "team_id": 3, "price": 1}
    assert anon.post("/api/auction/sell", json=sale, headers=as_manager(token)).status_code == 403
    assert anon.put("/api/teams/3/password", json={"password": "hijacked"}, headers=as_manager(token)).status_code == 403
    assert player(api, pid)["status"] == "available"


def test_admin_token_is_not_a_manager_token(api, anon):
    api.put("/api/teams/1/password", json={"password": "secret-1"})
    admin_token = api.headers["Authorization"]
    assert anon.get("/api/manager/me", headers={"Authorization": admin_token}).status_code == 401


def test_forged_team_number_refused(api, anon):
    api.put("/api/teams/1/password", json={"password": "secret-1"})
    api.put("/api/teams/2/password", json={"password": "secret-2"})
    token = manager_login(anon, 1, "secret-1").json()["token"]
    forged = token.replace("team-1.", "team-2.", 1)
    assert anon.get("/api/manager/me", headers=as_manager(forged)).status_code == 401


def test_password_change_or_removal_signs_manager_out(api, anon):
    api.put("/api/teams/4/password", json={"password": "first-pass"})
    token = manager_login(anon, 4, "first-pass").json()["token"]
    api.put("/api/teams/4/password", json={"password": "second-pass"})
    assert anon.get("/api/manager/me", headers=as_manager(token)).status_code == 401
    assert manager_login(anon, 4, "first-pass").status_code == 401

    token = manager_login(anon, 4, "second-pass").json()["token"]
    api.delete("/api/teams/4/password")
    assert anon.get("/api/manager/me", headers=as_manager(token)).status_code == 401
    assert manager_login(anon, 4, "second-pass").status_code == 400


def test_password_rules(api):
    assert api.put("/api/teams/1/password", json={"password": "short"}).status_code == 422
    assert api.put("/api/teams/9/password", json={"password": "long-enough"}).status_code == 404


def test_old_database_gets_new_columns(tmp_path):
    from sqlalchemy import create_engine, inspect, text

    from app.db import add_missing_columns

    old = create_engine(f"sqlite:///{(tmp_path / 'old.db').as_posix()}")
    with old.begin() as conn:
        conn.execute(text("CREATE TABLE teams (id INTEGER PRIMARY KEY, name VARCHAR(60), manager VARCHAR(60), color VARCHAR(7), budget BIGINT)"))
        conn.execute(text("INSERT INTO teams VALUES (1, 'A', 'B', '#000000', NULL)"))
    add_missing_columns(old)
    add_missing_columns(old)  # running again changes nothing
    assert {"password_hash", "photo_url"} <= {c["name"] for c in inspect(old).get_columns("teams")}
    with old.connect() as conn:
        assert conn.execute(text("SELECT name, password_hash, photo_url FROM teams")).all() == [("A", None, "")]


# ---------- Manager photos ----------


def team(client, team_id):
    return next(t for t in client.get("/api/state").json()["teams"] if t["id"] == team_id)


def test_manager_photo_upload_replace_and_remove(api):
    assert api.put("/api/teams/2/photo", content=b"<svg/>").status_code == 415
    assert api.put("/api/teams/9/photo", content=PNG).status_code == 404
    assert api.put("/api/teams/2/photo", content=PNG).status_code == 200
    first = team(api, 2)["photo_url"]
    assert api.get(first).content == PNG
    api.put("/api/teams/2/photo", content=PNG + b"2")
    second = team(api, 2)["photo_url"]
    assert api.get(first).status_code == 404 and api.get(second).content == PNG + b"2"
    api.delete("/api/teams/2/photo")
    assert team(api, 2)["photo_url"] == "" and api.get(second).status_code == 404


def test_manager_photo_survives_edits_and_player_clear_out(api):
    api.put("/api/teams/1/photo", content=PNG)
    url = team(api, 1)["photo_url"]
    pid = add(api)
    api.put(f"/api/players/{pid}/photo", content=PNG)
    player_photo = player(api, pid)["photo_url"]
    api.put("/api/teams/1", json={"name": "New", "manager": "New", "color": "#112233"})
    api.post("/api/auction/reset")
    api.delete("/api/players")
    assert team(api, 1)["photo_url"] == url and api.get(url).content == PNG
    assert api.get(player_photo).status_code == 404
    api.delete("/api/teams/1/photo")


def test_manager_photo_needs_admin(api, anon):
    api.put("/api/teams/3/password", json={"password": "secret-3"})
    token = manager_login(anon, 3, "secret-3").json()["token"]
    assert anon.put("/api/teams/3/photo", content=PNG).status_code == 401
    assert anon.put("/api/teams/3/photo", content=PNG, headers=as_manager(token)).status_code == 403
