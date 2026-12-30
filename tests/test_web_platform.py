"""The browser uses the same authoritative session and API as Android."""

import re
import shutil
from concurrent.futures import ThreadPoolExecutor
from http.cookies import SimpleCookie
from urllib.parse import parse_qs, urlsplit

import pytest

pytest.importorskip("fastapi")

from tests.api_fixtures import (
    ADMIN_ROLL,
    AH_ROLL,
    HEAD_ROLL,
    NO_DISCORD_ROLL,
    VOLUNTEER2_ROLL,
    VOLUNTEER_ROLL,
    api_config,
    build_harness,
    count,
    google_id_token_for,
    make_task,
    seed_world,
)
from tests.test_api_approvals import _pending_task
from tests.test_api_festival_tasks import FC_ID, FC_ROLL, FCO_ID, FCO_ROLL, _global_person

ORIGIN = "https://asec.test"
PROXY_ORIGIN = "https://browser.asec.test"


def test_web_migration_preserves_a_preexisting_android_endpoint(tmp_path):
    from backend.db.connection import connect
    from backend.db.migrations import MIGRATIONS_DIR, apply_migrations
    from tests.notification_fixtures import CREATED_AT, seed_roster

    old_migrations = tmp_path / "before-web"
    old_migrations.mkdir()
    for migration in MIGRATIONS_DIR.glob("*.sql"):
        if int(migration.name.split("_", 1)[0]) <= 54:
            shutil.copyfile(migration, old_migrations / migration.name)
    connection = connect(tmp_path / "testing-copy.db")
    try:
        assert apply_migrations(connection, old_migrations)[-1] == 54
        seed_roster(connection)
        connection.execute(
            "INSERT INTO push_endpoint (person_id, provider, token, created_at)"
            " VALUES (3, 'FCM', 'synthetic-existing-android', ?)",
            (CREATED_AT,),
        )
        assert 55 in apply_migrations(connection)
        assert tuple(connection.execute(
            "SELECT person_id, active, web_session_id FROM push_endpoint",
        ).fetchone()) == (3, 1, None)
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
    finally:
        connection.close()


def test_browser_cookie_mutations_require_same_origin(tmp_path):
    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_DIST": str(tmp_path),
    }))
    token = harness.google_sign_in().json()["token"]
    cookie = {"cookie": f"__Host-asec-session={token}"}
    assert harness.call("GET", "/me", headers=cookie).status == 200
    assert harness.call("POST", "/auth/logout", headers=cookie).status == 403
    assert harness.call("POST", "/auth/logout", headers={
        **cookie, "origin": "https://unrelated.test", "x-asec-web": "1",
    }).status == 403
    result = harness.call("POST", "/auth/logout", headers={
        **cookie, "origin": ORIGIN, "x-asec-web": "1",
    })
    assert result.status == 204
    cleared = SimpleCookie(result.header("set-cookie"))["__Host-asec-session"]
    assert cleared["max-age"] == "0"
    assert harness.me(token).status == 401


def test_static_app_does_not_take_over_api_routes(tmp_path):
    (tmp_path / "index.html").write_text("<title>ASEC</title>", encoding="utf-8")
    (tmp_path / "sw.js").write_text("/* worker */", encoding="utf-8")
    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_DIST": str(tmp_path),
    }))
    page = harness.call("GET", "/app/task/42")
    assert page.status == 200 and b"<title>ASEC" in page.body
    assert "frame-ancestors 'none'" in page.header("content-security-policy")
    assert harness.call("GET", "/app/sw.js").header("cache-control") == "no-store"
    assert harness.call("GET", "/app/assets/missing.js").status == 404
    assert harness.call("GET", "/healthz").json() == {"status": "ok"}
    assert harness.call("GET", "/me").status == 401
    assert harness.call("GET", "/auth/nonexistent").status == 404
    assert harness.call("GET", "/app/auth/nonexistent").status == 404


def test_android_exchange_contract_remains_bearer(tmp_path):
    harness = build_harness(tmp_path)
    result = harness.call("POST", "/auth/google", json_body={
        "id_token": google_id_token_for("R-VOL"),
    })
    assert result.status == 200
    assert result.header("set-cookie") is None
    assert harness.me(result.json()["token"]).status == 200


def test_split_browser_origin_drives_csrf_and_google_callback(tmp_path):
    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_PUBLIC_URL": PROXY_ORIGIN,
        "ASEC_WEB_DIST": str(tmp_path),
        "ASEC_WEB_GOOGLE_CLIENT_ID": "synthetic.apps.googleusercontent.com",
        "ASEC_WEB_GOOGLE_CLIENT_SECRET": "synthetic",
        "ASEC_WEB_FIREBASE_API_KEY": "synthetic",
    }))
    path = "/app/auth/google/start"
    assert harness.call("POST", path, headers={
        "origin": ORIGIN, "x-forwarded-host": "browser.asec.test", "x-asec-web": "1",
    }).status == 403
    start = harness.call("POST", path, headers={"origin": PROXY_ORIGIN, "x-asec-web": "1"})
    assert start.status == 200
    query = parse_qs(urlsplit(start.json()["authorize_url"]).query)
    assert query["redirect_uri"] == [PROXY_ORIGIN + "/app/auth/google/callback"]
    assert harness.call("GET", "/app/auth/google/callback").header("location") == (
        PROXY_ORIGIN + "/app/?login=failed"
    )
    token = harness.google_sign_in().json()["token"]
    assert harness.me(token).status == 200
    browser = {"cookie": f"__Host-asec-session={token}", "x-asec-web": "1"}
    assert harness.call("POST", "/auth/logout", headers={**browser, "origin": ORIGIN}).status == 403
    assert harness.call("POST", "/auth/logout", headers={
        **browser, "origin": PROXY_ORIGIN,
    }).status == 204


def test_proxy_namespace_is_enabled_only_by_its_deployment(tmp_path):
    default = build_harness(tmp_path, database_name="native-only.db")
    assert default.call("GET", "/_testing_web/healthz").status == 404
    browser = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_PROXY_PATH": "/_testing_web",
    }))
    assert browser.call("GET", "/_testing_web/healthz").json() == {"status": "ok"}
    assert browser.call("GET", "/_testing_web/me").status == 401
    assert browser.call("GET", "/healthz").json() == {"status": "ok"}
    assert browser.call("GET", "/_testing_web2/healthz").status == 404


def test_google_callback_checks_state_and_sets_an_http_only_cookie(tmp_path, monkeypatch):
    from backend.api import web

    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_DIST": str(tmp_path),
        "ASEC_WEB_GOOGLE_CLIENT_ID": "synthetic.apps.googleusercontent.com",
        "ASEC_WEB_GOOGLE_CLIENT_SECRET": "synthetic",
        "ASEC_WEB_FIREBASE_API_KEY": "synthetic",
    }))
    calls = []

    def exchange(*args, **kwargs):
        calls.append((args, kwargs))
        return google_id_token_for("R-VOL")

    monkeypatch.setattr(web, "exchange_google_code", exchange)
    assert harness.call("POST", "/app/auth/google/start").status == 403
    start = harness.call("POST", "/app/auth/google/start", headers={
        "origin": ORIGIN, "x-asec-web": "1",
    })
    assert start.status == 200
    google = urlsplit(start.json()["authorize_url"])
    assert google.netloc == "accounts.google.com"
    state = parse_qs(google.query)["state"][0]
    assert "code_challenge" in parse_qs(google.query)
    cookie = start.header("set-cookie").split(";", 1)[0]
    callback = "/app/auth/google/callback?code=synthetic&state="
    rejected = harness.call("GET", callback + "different", headers={"cookie": cookie})
    assert rejected.header("location") == ORIGIN + "/app/?login=failed"
    assert calls == []
    result = harness.call("GET", callback + state, headers={"cookie": cookie})
    assert result.header("location") == ORIGIN + "/app/?login=ok"
    cookies = SimpleCookie()
    for key, value in result.headers:
        if key.lower() == "set-cookie":
            cookies.load(value)
    session = cookies["__Host-asec-session"]
    assert session["secure"] and session["httponly"] and session["samesite"] == "lax"
    assert session.value.encode() not in result.body
    headers = {"cookie": f"{session.key}={session.value}"}
    first = harness.call("GET", "/me", headers=headers)
    assert first.status == 200
    assert first.header("x-asec-session") != session.value
    assert harness.call("GET", "/me", headers={
        **headers, "x-asec-session": "obsolete-tab-binding",
    }).status == 401


def test_android_and_two_web_sessions_keep_separate_push_endpoints(tmp_path):
    from backend.db.connection import connect

    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_DIST": str(tmp_path),
    }))
    tokens = [harness.google_sign_in().json()["token"] for _ in range(3)]
    headers = [
        {"authorization": f"Bearer {tokens[0]}"},
        *[
            {"cookie": f"__Host-asec-session={token}", "origin": ORIGIN, "x-asec-web": "1"}
            for token in tokens[1:]
        ],
    ]
    for device, credentials in enumerate(headers):
        result = harness.call("POST", "/push-endpoints", headers=credentials, json_body={
            "provider": "FCM", "token": f"synthetic-device-{device}",
        })
        assert result.status == 201
    rotated = harness.call("POST", "/push-endpoints", headers=headers[1], json_body={
        "token": "synthetic-replacement",
    })
    assert rotated.status == 201
    connection = connect(harness.database)
    try:
        active = connection.execute("SELECT token FROM push_endpoint WHERE active = 1").fetchall()
        assert {row["token"] for row in active} == {
            "synthetic-device-0", "synthetic-device-2", "synthetic-replacement",
        }
    finally:
        connection.close()


def credentials(harness, roll, browser):
    token = harness.google_sign_in(roll).json()["token"]
    if browser:
        return {"cookie": f"__Host-asec-session={token}", "origin": ORIGIN, "x-asec-web": "1"}
    return {"authorization": f"Bearer {token}"}


@pytest.fixture
def mixed_harness(tmp_path):
    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_DIST": str(tmp_path),
    }))
    seed_world(harness.database)
    return harness


@pytest.mark.parametrize("browser_creates", [False, True])
def test_assignment_crosses_platforms(mixed_harness, browser_creates):
    harness = mixed_harness
    creator = credentials(harness, AH_ROLL, browser_creates)
    recipient = credentials(harness, VOLUNTEER_ROLL, not browser_creates)
    created = harness.call("POST", "/tasks", headers=creator, json_body={
        "source_vertical_id": 1,
        "task_type": "INTERNAL",
        "assignment_mode": "EXPLICIT",
        "description": "Prepare the synthetic venue",
        "assignee_person_ids": [4],
    })
    assert created.status == 201
    task_id = created.json()["task"]["id"]
    assert harness.call("GET", f"/tasks/{task_id}", headers=recipient).status == 200


@pytest.mark.parametrize("browser", [False, True], ids=["android", "pwa"])
def test_manual_task_authorization_matrix(mixed_harness, browser):
    harness = mixed_harness
    _global_person(harness, FC_ID, "FC", FC_ROLL, "Festival Chief")
    _global_person(harness, FCO_ID, "FCO", FCO_ROLL, "Festival Coordinator")
    cases = [
        # Actor, source, recipient(s), succeeds
        (ADMIN_ROLL, 1, [4], False),
        (VOLUNTEER_ROLL, 1, [4], False),
        (AH_ROLL, 1, [4], True),
        (AH_ROLL, 1, [2], False),
        (HEAD_ROLL, 1, [3, 4], True),
        (HEAD_ROLL, 1, [FCO_ID], False),
        (FCO_ROLL, 1, [2, 3, 4], True),
        (FCO_ROLL, 2, [2, 3, 4], False),
        (FC_ROLL, None, [2, FCO_ID], True),
        (FC_ROLL, None, [2, 3, 4], False),
    ]
    sessions = {roll: credentials(harness, roll, browser) for roll, *_ in cases}
    for roll, source, recipients, allowed in cases:
        before = count(harness.database, "task")
        result = harness.call("POST", "/tasks", headers=sessions[roll], json_body={
            "source_vertical_id": source,
            "task_type": "FESTIVAL" if source is None else "INTERNAL",
            "assignment_mode": "EXPLICIT",
            "description": "Prepare the synthetic venue",
            "assignee_person_ids": recipients,
        })
        assert result.status == 201 if allowed else result.status in {403, 409, 422}
        assert count(harness.database, "task") == before + int(allowed)


def test_concurrent_mixed_platform_claim_and_approval(mixed_harness):
    harness = mixed_harness
    task = make_task(harness.database, assignment_mode="OPEN", people_needed=1)
    volunteer_web = credentials(harness, VOLUNTEER_ROLL, True)
    volunteer_native = credentials(harness, VOLUNTEER2_ROLL, False)
    _, request_id = _pending_task(harness)
    web_approver = credentials(harness, AH_ROLL, True)
    native_approver = credentials(harness, ADMIN_ROLL, False)

    with ThreadPoolExecutor(max_workers=2) as pool:
        claims = [
            pool.submit(harness.call, "POST", f"/tasks/{task}/claims", headers=headers)
            for headers in (volunteer_web, volunteer_native)
        ]
        assert sorted(result.result().status for result in claims) == [201, 409]
        results = [
            pool.submit(
                harness.call, "POST", f"/approvals/{request_id}/decision",
                headers=headers, json_body={"decision": decision},
            )
            for headers, decision in ((web_approver, "APPROVED"), (native_approver, "DENIED"))
        ]
        decisions = [result.result() for result in results]
    assert [decision.status for decision in decisions] == [200, 200]
    assert sum(decision.json()["changed"] for decision in decisions) == 1
    assert count(harness.database, "task_assignee", "task_id = ?", (task,)) == 1
    assert count(harness.database, "approval_decision") == 1


def test_web_logout_does_not_revoke_an_android_session(mixed_harness):
    harness = mixed_harness
    android = credentials(harness, VOLUNTEER_ROLL, False)
    browser = credentials(harness, VOLUNTEER_ROLL, True)
    assert harness.call("GET", "/me", headers=android).json() == harness.call(
        "GET", "/me", headers=browser,
    ).json()
    assert harness.call("POST", "/auth/logout", headers=browser).status == 204
    assert harness.call("GET", "/me", headers=android).status == 200
    assert harness.call("GET", "/me", headers=browser).status == 401


@pytest.mark.parametrize("browser_origin", [ORIGIN, PROXY_ORIGIN])
def test_discord_web_callback_and_confirmation_require_the_originating_session(
    tmp_path, browser_origin,
):
    harness = build_harness(tmp_path, config=api_config({
        "PUBLIC_BASE_URL": ORIGIN,
        "ASEC_WEB_PUBLIC_URL": browser_origin,
        "ASEC_WEB_DIST": str(tmp_path),
        "DISCORD_CLIENT_ID": "1234",
        "DISCORD_CLIENT_SECRET": "synthetic-discord-secret",
        "DISCORD_BOT_TOKEN": "synthetic-discord-bot",
        "DISCORD_GUILD_ID": "1234",
    }))

    class Discord:
        def exchange_code(self, *, redirect_uri, **_kwargs):
            assert redirect_uri == browser_origin + "/app/auth/discord/callback"
            return "synthetic-discord-access"

        def get_user_id(self, **_kwargs):
            return "500000000000000001"

        def is_guild_member(self, **_kwargs):
            return True

    harness.app.state.discord_oauth_client = Discord()
    original = {**credentials(harness, NO_DISCORD_ROLL, True), "origin": browser_origin}
    other = {**credentials(harness, VOLUNTEER_ROLL, True), "origin": browser_origin}
    native = harness.call(
        "GET", "/auth/discord/start", headers=credentials(harness, NO_DISCORD_ROLL, False),
    )
    native_query = parse_qs(urlsplit(native.json()["authorize_url"]).query)
    assert native_query["redirect_uri"] == [ORIGIN + "/auth/discord/callback"]
    start = harness.call("GET", "/auth/discord/start", headers=original)
    assert start.status == 200
    query = parse_qs(urlsplit(start.json()["authorize_url"]).query)
    assert query["redirect_uri"] == [browser_origin + "/app/auth/discord/callback"]
    callback = "/app/auth/discord/callback?code=synthetic&state=" + query["state"][0]
    assert harness.call("GET", callback, headers=other).status == 422
    page = harness.call("GET", callback, headers=original)
    assert page.status == 200
    assert b"Confirm Discord Link" in page.body
    assert b"/app/auth/discord/confirm" in page.body
    token = re.search(rb"name='confirm_token' value='([^']+)'", page.body)
    assert token is not None
    confirm = {"confirm_token": token.group(1).decode()}
    route = "/app/auth/discord/confirm"
    assert harness.call("POST", route, headers=other, json_body=confirm).status == 422
    assert harness.call("POST", route, headers=original, json_body=confirm).status == 200
    assert harness.call("GET", "/me", headers=original).json()["person"]["discord_linked"]


def test_delivery_retries_only_the_browser_that_failed(mixed_harness):
    from backend.db.connection import connect
    from backend.notification_delivery import PushDeliveryError, deliver_pending

    harness = mixed_harness
    native = credentials(harness, VOLUNTEER_ROLL, False)
    first_web = credentials(harness, VOLUNTEER_ROLL, True)
    second_web = credentials(harness, VOLUNTEER_ROLL, True)
    devices = (("android", native), ("browser-first", first_web), ("browser-second", second_web))
    for key, headers in devices:
        assert harness.call(
            "POST", "/push-endpoints", headers=headers, json_body={"token": key},
        ).status == 201
    assert harness.call("POST", "/tasks", headers=credentials(harness, AH_ROLL, False), json_body={
        "source_vertical_id": 1, "task_type": "INTERNAL", "assignment_mode": "EXPLICIT",
        "description": "Prepare the synthetic venue", "assignee_person_ids": [4],
    }).status == 201

    deliveries = []

    class Sender:
        def send(self, *, token, **_kwargs):
            deliveries.append(token)

        def send_browser(self, *, token, session_binding, **_kwargs):
            assert len(session_binding) == 64
            deliveries.append(token)
            if token == "browser-second" and deliveries.count(token) == 1:
                raise PushDeliveryError(permanent=False, status_code=503)

    connection = connect(harness.database)
    try:
        assert deliver_pending(connection, push=Sender(), now=harness.clock()).retrying == 1
        harness.clock.advance(1800)
        assert deliver_pending(connection, push=Sender(), now=harness.clock()).sent == 1
    finally:
        connection.close()
    assert deliveries == ["android", "browser-first", "browser-second", "browser-second"]
