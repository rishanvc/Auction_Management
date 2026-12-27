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
    api.post("/api/auction/next")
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


def test_price_cannot_be_below_base_price(api):
    pid = add(api, base_price=5)
    api.post("/api/auction/show", json={"player_id": pid})
    for price in (0, 4):
        reply = sell(api, pid, price=price)
        assert reply.status_code == 409 and "base price of 5" in reply.json()["detail"]
    assert player(api, pid)["status"] == "available"
    assert sell(api, pid, price=5).status_code == 200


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
        api.post("/api/auction/next")
        seen.append(on_screen(api))
    assert seen == [a, b, c]
    api.post("/api/auction/next")
    assert on_screen(api) == a
    for pid in (a, b, c):
        api.post("/api/auction/show", json={"player_id": pid})
        api.post("/api/auction/unsold", json={"player_id": pid})
    assert api.post("/api/auction/next").status_code == 409
    api.post("/api/auction/requeue-unsold")
    assert api.post("/api/auction/next").status_code == 200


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
        conn.execute(text("CREATE TABLE players (id INTEGER PRIMARY KEY, name VARCHAR(80))"))
        conn.execute(text("INSERT INTO players VALUES (1, 'P')"))
        conn.execute(text("CREATE TABLE auction (id INTEGER PRIMARY KEY, title VARCHAR(80))"))
        conn.execute(text("INSERT INTO auction VALUES (1, 'T')"))
    add_missing_columns(old)
    add_missing_columns(old)  # running again changes nothing
    assert {"password_hash", "photo_url"} <= {c["name"] for c in inspect(old).get_columns("teams")}
    with old.connect() as conn:
        assert conn.execute(text("SELECT name, password_hash, photo_url FROM teams")).all() == [("A", None, "")]
        assert conn.execute(text("SELECT name, iconic, emergency, turn, skips FROM players")).all() == [("P", 0, 0, None, 0)]
        assert conn.execute(text("SELECT title, iconic_draw, emergency_show, squad_min, squad_max FROM auction")).all() == [("T", 0, 0, 10, 10)]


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


def draw(api):
    return api.post("/api/iconic/draw")


def test_iconic_players_are_not_auctioned(api):
    a, icon, c = add(api, "A"), add(api, "Icon", iconic=True), add(api, "C")
    seen = [api.post("/api/auction/next").json()["auction"]["current_player_id"] for _ in range(4)]
    assert seen == [a, c, a, c]
    assert api.post("/api/auction/show", json={"player_id": icon}).status_code == 409
    assert sell(api, icon).status_code == 409
    assert on_screen(api) == c


def test_one_draw_gives_every_team_one_iconic_player(api):
    assert api.post("/api/iconic/open").status_code == 409  # nobody is iconic yet
    icons = [add(api, f"Icon {n}", iconic=True, base_price=5) for n in range(4)]
    other = add(api, "Other")
    assert draw(api).status_code == 409  # not opened
    api.post("/api/auction/show", json={"player_id": other})
    auction = api.post("/api/iconic/open").json()["auction"]
    assert (auction["iconic_draw"], auction["current_player_id"]) == (True, None)

    results = set()
    for _ in range(12):
        assert draw(api).status_code == 200
        teams = tuple(player(api, icon)["team_id"] for icon in icons)
        assert draw(api).status_code == 409  # a second click changes nothing
        assert tuple(player(api, icon)["team_id"] for icon in icons) == teams
        assert sorted(teams) == [1, 2, 3, 4]
        assert player(api, icons[0])["sold_price"] == 0
        results.add(teams)
        state = api.post("/api/iconic/redo").json()
        assert {p["status"] for p in state["players"]} == {"available"}
    assert len(results) > 1  # 12 draws in the same order would be 1 in 24^11
    assert player(api, other)["status"] == "available"

    # One undone player goes back to the only team without one, and nobody else moves.
    draw(api)
    before = [player(api, icon)["team_id"] for icon in icons]
    api.post(f"/api/players/{icons[2]}/undo")
    draw(api)
    assert [player(api, icon)["team_id"] for icon in icons] == before
    assert api.post("/api/auction/next").json()["auction"]["iconic_draw"] is False


def test_more_iconic_players_than_teams_are_shared_out_evenly(api):
    icons = [add(api, f"Icon {n}", iconic=True) for n in range(6)]
    api.post("/api/iconic/open")
    draw(api)
    teams = [player(api, icon)["team_id"] for icon in icons]
    assert sorted(teams[:4]) == [1, 2, 3, 4] and len(set(teams[4:])) == 2


def test_marking_a_player_iconic(api):
    pid = add(api, "Ann")
    api.post("/api/auction/show", json={"player_id": pid})
    assert api.put(f"/api/players/{pid}", json={"name": "Ann", "iconic": True}).status_code == 200
    assert on_screen(api) is None and player(api, pid)["iconic"] is True
    api.post("/api/iconic/open")
    draw(api)
    assert api.put(f"/api/players/{pid}", json={"name": "Ann"}).status_code == 409
    assert api.put(f"/api/players/{pid}", json={"name": "Anna", "iconic": True}).status_code == 200
    state = api.post("/api/auction/reset").json()
    assert state["auction"]["iconic_draw"] is False and state["players"][0]["team_id"] is None


@pytest.mark.parametrize("path", ["open", "draw", "redo"])
def test_iconic_draw_needs_admin(anon, path):
    assert anon.post(f"/api/iconic/{path}").status_code == 401


# ---------- Emergency players ----------


def test_emergency_players_are_only_listed(api):
    a, spare, c = add(api, "A"), add(api, "Spare", emergency=True), add(api, "C")
    seen = [api.post("/api/auction/next").json()["auction"]["current_player_id"] for _ in range(4)]
    assert seen == [a, c, a, c]
    assert api.post("/api/auction/show", json={"player_id": spare}).status_code == 409
    assert sell(api, spare).status_code == 409
    api.post("/api/iconic/open")
    assert draw(api).status_code == 409
    api.post("/api/auction/reset")
    assert player(api, spare)["emergency"] is True and player(api, spare)["team_id"] is None


def test_marking_a_player_emergency(api):
    pid = add(api, "Ann")
    api.post("/api/auction/show", json={"player_id": pid})
    assert api.put(f"/api/players/{pid}", json={"name": "Ann", "emergency": True}).status_code == 200
    assert on_screen(api) is None and player(api, pid)["emergency"] is True
    both = api.put(f"/api/players/{pid}", json={"name": "Ann", "iconic": True, "emergency": True})
    assert both.status_code == 422 and "can't also be" in both.json()["detail"]
    api.put(f"/api/players/{pid}", json={"name": "Ann"})  # back in the auction
    api.post("/api/auction/show", json={"player_id": pid})
    assert sell(api, pid).status_code == 200
    assert api.put(f"/api/players/{pid}", json={"name": "Ann", "emergency": True}).status_code == 409


def test_emergency_players_on_screen(api):
    a = add(api, "A")
    assert api.post("/api/emergency/open").status_code == 409  # there are none
    add(api, "Spare", emergency=True)
    add(api, "Icon", iconic=True)

    def screen(path, **body):
        auction = api.post(path, json=body).json()["auction"]
        return auction["emergency_show"], auction["iconic_draw"], auction["current_player_id"]

    api.post("/api/auction/show", json={"player_id": a})
    assert screen("/api/emergency/open") == (True, False, None)
    assert screen("/api/iconic/open") == (False, True, None)
    assert screen("/api/emergency/open") == (True, False, None)
    assert screen("/api/auction/next") == (False, False, a)
    api.post("/api/emergency/open")
    assert screen("/api/auction/show", player_id=None) == (False, False, None)
    api.post("/api/emergency/open")
    assert screen("/api/auction/reset") == (False, False, None)


def test_showing_emergency_players_needs_admin(anon):
    assert anon.post("/api/emergency/open").status_code == 401


def test_import_emergency_column(api):
    csv = "name,emergency\nAnn,yes\nBob,\n"
    assert api.post("/api/players/import", content=csv).status_code == 200
    assert {p["name"]: p["emergency"] for p in api.get("/api/state").json()["players"]} == {"Ann": True, "Bob": False}


# ---------- Auction order ----------


def next_up(api):
    return api.post("/api/auction/next").json()["auction"]["current_player_id"]


def by_place(api):
    return [p["name"] for p in sorted(api.get("/api/state").json()["players"], key=lambda p: p["place"])]


def test_players_come_up_by_position_then_turn(api):
    for name, position, turn in [
        ("S other", "Striker", None), ("S1", "Forward", 1), ("M other", "Midfielder", None), ("D2", "Defender", 2),
        ("No position", "", None), ("D other", "Centre-back", None), ("G", "Goalkeeper", None), ("D1", "Defender", 1),
        ("M1", "Defensive midfielder", 1), ("WB", "Wing-back", 3), ("W", "Winger", None),
    ]:
        add(api, name, position=position, turn=turn)
    order = ["G", "D1", "D2", "WB", "D other", "M1", "M other", "S1", "S other", "W", "No position"]
    assert by_place(api) == order
    seen = []
    for n in range(len(order)):
        pid = next_up(api)
        seen.append(player(api, pid)["name"])
        assert sell(api, pid, team_id=1 + n % 2).status_code == 200
    assert seen == order


def test_skipped_and_unsold_players_come_back_last(api):
    keepers = [add(api, f"G{n}", position="Goalkeeper") for n in range(3)]
    striker = add(api, "S", position="Striker")
    assert next_up(api) == keepers[0]
    assert next_up(api) == keepers[1]  # G0 skipped
    api.post("/api/auction/unsold", json={"player_id": keepers[1]})
    api.post("/api/auction/requeue-unsold")
    assert next_up(api) == keepers[2]
    sell(api, keepers[2])
    assert next_up(api) == striker
    sell(api, striker)
    assert [next_up(api), next_up(api), next_up(api)] == [keepers[0], keepers[1], keepers[0]]
    api.post("/api/auction/reset")
    assert next_up(api) == keepers[0]


def test_order_carries_on_after_another_player_or_the_draw(api):
    keepers = [add(api, f"G{n}", position="Goalkeeper") for n in range(2)]
    striker, icon = add(api, "S", position="Striker"), add(api, "Icon", iconic=True)
    api.post("/api/auction/show", json={"player_id": striker})
    sell(api, striker)
    assert next_up(api) == keepers[0]
    api.post("/api/iconic/open")  # opening the draw is not a skip
    draw(api)
    assert next_up(api) == keepers[0]
    sell(api, keepers[0])
    api.post(f"/api/players/{keepers[0]}/undo")
    api.post("/api/auction/show", json={"player_id": None})
    assert next_up(api) == keepers[0]


def test_turn_rules(api):
    assert api.post("/api/players", json={"name": "A", "turn": 0}).status_code == 422
    pid = add(api, "A", turn=3)
    api.put(f"/api/players/{pid}", json={"name": "A"})
    assert player(api, pid)["turn"] is None
    assert api.post("/api/players/import", content="name,turn\nB,2\nC,\n").status_code == 200
    assert {p["name"]: p["turn"] for p in api.get("/api/state").json()["players"]} == {"A": None, "B": 2, "C": None}


# ---------- Selling a player back ----------


def buy(api, player_id, team_id=1, price=100):
    api.post("/api/auction/show", json={"player_id": player_id})
    return sell(api, player_id, team_id, price)


def sell_back(api, player_id):
    return api.post(f"/api/players/{player_id}/sell-back")


def set_budget(api, team_id, budget):
    body = {"name": f"Team {team_id}", "manager": f"Manager {team_id}", "color": "#112233", "budget": budget}
    assert api.put(f"/api/teams/{team_id}", json=body).status_code == 200


def test_selling_back_returns_the_money_and_bars_that_team(api):
    star, other = add(api, "Star"), add(api, "Other")
    set_budget(api, 1, 100)
    assert buy(api, star, 1, 100).status_code == 200
    assert buy(api, other, 1, 10).status_code == 409  # no money left
    assert sell_back(api, star).status_code == 200
    p = player(api, star)
    assert (p["status"], p["team_id"], p["sold_price"], p["barred"]) == ("available", None, None, [1])
    assert sell(api, other, 1, 10).status_code == 200  # the money is back
    refused = buy(api, star, 1, 10)
    assert refused.status_code == 409 and "again" in refused.json()["detail"]
    assert sell(api, star, 2, 10).status_code == 200


def test_every_team_that_sold_a_player_back_stays_barred(api):
    pid = add(api, "Star")
    for team_id in (1, 2):
        assert buy(api, pid, team_id).status_code == 200
        assert sell_back(api, pid).status_code == 200
    assert player(api, pid)["barred"] == [1, 2]
    assert [buy(api, pid, n).status_code for n in (1, 2, 3)] == [409, 409, 200]
    api.post(f"/api/players/{pid}/undo")  # undoing a sale is not selling back
    assert player(api, pid)["barred"] == [1, 2]
    assert buy(api, pid, 3).status_code == 200


def test_sold_back_player_comes_up_next(api):
    keepers = [add(api, f"G{n}", position="Goalkeeper") for n in range(3)]
    striker = add(api, "S", position="Striker")
    buy(api, striker)
    assert next_up(api) == keepers[0]
    sell_back(api, striker)
    assert on_screen(api) == keepers[0]  # the bidding going on is not disturbed
    sell(api, keepers[0])
    assert next_up(api) == striker
    assert [next_up(api) for _ in range(3)] == [keepers[1], keepers[2], striker]  # skipped, so now they're last


def test_skipped_player_goes_behind_players_skipped_before(api):
    a, b, c = (add(api, name) for name in "ABC")
    assert [next_up(api) for _ in range(5)] == [a, b, c, a, b]
    sell(api, b)
    api.post(f"/api/players/{b}/undo")
    assert [next_up(api) for _ in range(3)] == [c, a, b]


def test_who_can_be_sold_back(api):
    waiting, icon = add(api, "A"), add(api, "Icon", iconic=True)
    assert sell_back(api, waiting).status_code == 409
    assert sell_back(api, 9999).status_code == 404
    api.post("/api/iconic/open")
    draw(api)
    assert sell_back(api, icon).status_code == 409


def test_undo_selling_back(api):
    star, other = add(api, "Star"), add(api, "Other")
    set_budget(api, 1, 100)
    buy(api, star, 1, 100)
    before = player(api, star)
    record = sell_back(api, star).json()["sell_backs"][0]
    assert (record["player_id"], record["team_id"], record["price"]) == (star, 1, 100)
    undo = f"/api/sell-backs/{record['id']}/undo"
    buy(api, other, 1, 10)
    assert api.post(undo).status_code == 409  # the money is spent
    api.post(f"/api/players/{other}/undo")
    buy(api, star, 2, 10)
    assert api.post(undo).status_code == 409  # already with another team
    api.post(f"/api/players/{star}/undo")
    assert api.post(undo).status_code == 200
    after = player(api, star)
    assert all(after[k] == before[k] for k in ("status", "team_id", "sold_price", "sold_at", "barred"))
    assert on_screen(api) is None
    assert api.post(undo).status_code == 404


def test_sell_backs_are_cleared_with_the_auction_or_the_player(api):
    a, b = add(api, "A"), add(api, "B")
    for pid in (a, b):
        buy(api, pid)
        sell_back(api, pid)
    assert api.delete(f"/api/players/{b}").status_code == 200
    assert [s["player_id"] for s in api.get("/api/state").json()["sell_backs"]] == [a]
    api.post("/api/auction/reset")
    assert api.get("/api/state").json()["sell_backs"] == []
    assert buy(api, a, 1).status_code == 200
    sell_back(api, a)
    assert api.delete("/api/players").status_code == 200


def test_squad_minimum_setting(api):
    assert api.get("/api/state").json()["auction"]["squad_min"] == 10
    body = {"title": "Cup", "currency": ""}
    assert api.put("/api/settings", json={**body, "squad_min": 12, "squad_max": 12}).json()["auction"]["squad_min"] == 12
    assert api.put("/api/settings", json={**body, "squad_min": -1}).status_code == 422
    api.put("/api/settings", json={**body, "squad_min": 10})


@pytest.fixture
def three_at_most(api):
    body = {"title": "Cup", "currency": ""}
    assert api.put("/api/settings", json={**body, "squad_min": 2, "squad_max": 3}).json()["auction"]["squad_max"] == 3
    yield api
    api.put("/api/settings", json=body)


def test_a_full_team_cannot_buy(three_at_most):
    api = three_at_most
    ids = [add(api, f"P{n}") for n in range(5)]
    assert [buy(api, pid).status_code for pid in ids[:3]] == [200] * 3
    full = buy(api, ids[3])
    assert full.status_code == 409 and full.json()["detail"] == "Team 1 already has 3 players. A team can have 3 at most."
    assert player(api, ids[3])["status"] == "available"
    assert buy(api, ids[3], 2).status_code == 200  # another team still can
    api.post(f"/api/players/{ids[0]}/undo")
    assert buy(api, ids[4]).status_code == 200  # and so can Team 1 once it has a place again


def test_iconic_player_counts_and_a_place_is_kept_for_them(three_at_most):
    api = three_at_most
    stars = [add(api, f"Star {n}", iconic=True) for n in range(4)]
    ids = [add(api, f"P{n}") for n in range(4)]
    assert [buy(api, pid).status_code for pid in ids[:2]] == [200, 200]
    kept = buy(api, ids[2])
    assert kept.status_code == 409 and "kept for an iconic player" in kept.json()["detail"]
    api.post("/api/iconic/open")
    assert api.post("/api/iconic/draw").status_code == 200
    squad = [p for p in api.get("/api/state").json()["players"] if p["team_id"] == 1]
    assert len(squad) == 3 and sum(p["id"] in stars for p in squad) == 1
    assert "already has 3 players" in buy(api, ids[2]).json()["detail"]


def test_sell_back_cannot_be_undone_into_a_full_team(three_at_most):
    api = three_at_most
    ids = [add(api, f"P{n}") for n in range(4)]
    for pid in ids[:3]:
        buy(api, pid)
    sell_back(api, ids[0])
    assert buy(api, ids[3]).status_code == 200
    record = api.get("/api/state").json()["sell_backs"][0]["id"]
    assert api.post(f"/api/sell-backs/{record}/undo").status_code == 409
    api.post(f"/api/players/{ids[3]}/undo")
    assert api.post(f"/api/sell-backs/{record}/undo").status_code == 200


def test_squad_maximum_setting(api):
    body = {"title": "Cup", "currency": ""}
    assert api.get("/api/state").json()["auction"]["squad_max"] == 10
    assert api.put("/api/settings", json={**body, "squad_min": 11, "squad_max": 10}).status_code == 422
    assert api.put("/api/settings", json={**body, "squad_max": 0}).json()["auction"]["squad_max"] == 0  # no maximum
    ids = [add(api, f"P{n}") for n in range(11)]
    assert {buy(api, pid).status_code for pid in ids} == {200}
    api.put("/api/settings", json=body)
    assert buy(api, add(api, "One more")).status_code == 409


def test_selling_back_needs_admin(anon):
    assert anon.post("/api/players/1/sell-back").status_code == 401
    assert anon.post("/api/sell-backs/1/undo").status_code == 401
