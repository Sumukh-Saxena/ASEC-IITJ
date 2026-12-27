"""Admin-only volunteer removal CLI contract tests (FR-ROS-02/05)."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from backend import auth, leave_requests, review
from backend.__main__ import main
from backend.config import AuthSettings, Config
from backend.db.connection import connect
from backend.db.migrations import apply_migrations

NOW = "2026-12-27T10:00:00+00:00"
ADMIN_ROLL = "b22admin"
AH_ROLL = "b22ah001"
VOL_ROLL = "b22vol01"
VOL_NAME = "Vol One"
VOL_PHONE = "+919999000005"
VOL_DISCORD = "100000000000000005"


def _seed_db(tmp_path: Path) -> Path:
    db_path = tmp_path / "remove-volunteer.db"
    conn = connect(db_path)
    try:
        apply_migrations(conn)
        conn.execute("INSERT INTO vertical (id, name) VALUES (1, 'PR')")
        conn.execute("INSERT INTO vertical (id, name) VALUES (2, 'Logistics')")
        conn.execute(
            "INSERT INTO person (id, name, roll_number, phone, role, active, discord_user_id)"
            " VALUES (1, 'Admin User', ?, '+919999000001', 'Admin', 1,"
            " '100000000000000001')",
            (ADMIN_ROLL,),
        )
        conn.execute(
            "INSERT INTO person (id, name, roll_number, phone, role, active, discord_user_id)"
            " VALUES (2, 'Head PR', 'b22head1', '+919999000002', 'Head', 1,"
            " '100000000000000002')"
        )
        conn.execute(
            "INSERT INTO person (id, name, roll_number, phone, role, active, discord_user_id)"
            " VALUES (3, 'AH PR 1', ?, '+919999000003', 'AH', 1,"
            " '100000000000000003')",
            (AH_ROLL,),
        )
        conn.execute(
            "INSERT INTO person (id, name, roll_number, phone, role, active, discord_user_id)"
            " VALUES (4, 'AH Log 1', 'b22ah002', '+919999000004', 'AH', 1,"
            " '100000000000000004')"
        )
        conn.execute(
            "INSERT INTO person (id, name, roll_number, phone, role, active, discord_user_id)"
            " VALUES (5, ?, ?, ?, 'Volunteer', 1, ?)",
            (VOL_NAME, VOL_ROLL, VOL_PHONE, VOL_DISCORD),
        )
        conn.execute(
            "INSERT INTO person_vertical (person_id, vertical_id, reports_to, created_at)"
            " VALUES (2, 1, NULL, '2026-12-20T00:00:00+00:00')"
        )
        conn.execute(
            "INSERT INTO person_vertical (person_id, vertical_id, reports_to, created_at)"
            " VALUES (3, 1, 2, '2026-12-20T01:00:00+00:00')"
        )
        conn.execute(
            "INSERT INTO person_vertical (person_id, vertical_id, reports_to, created_at)"
            " VALUES (4, 2, NULL, '2026-12-20T02:00:00+00:00')"
        )
        conn.execute(
            "INSERT INTO person_vertical (person_id, vertical_id, reports_to, created_at)"
            " VALUES (5, 1, 3, '2026-12-20T03:00:00+00:00')"
        )
        conn.commit()
    finally:
        conn.close()
    return db_path


def _args(
    db_path: Path,
    *,
    admin: str = ADMIN_ROLL,
    roll: str = VOL_ROLL,
    vertical: str = "1",
    reason: str = "Left the team",
    commit: bool = False,
) -> list[str]:
    args = [
        "roster-remove-volunteer",
        "--db",
        str(db_path),
        "--roll-number",
        roll,
        "--vertical-id",
        vertical,
        "--admin-roll-number",
        admin,
        "--reason",
        reason,
    ]
    if commit:
        args.append("--commit")
    return args


def _count(conn: sqlite3.Connection, table: str) -> int:
    row = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()
    assert row is not None
    return int(row[0])


def test_dry_run_then_commit_preserves_audit_links_notifications_and_revocation(
    tmp_path: Path, capsys
) -> None:
    db_path = _seed_db(tmp_path)
    conn = connect(db_path)
    try:
        leave = leave_requests.create_leave_request(
            conn,
            actor_person_id=5,
            vertical_id=1,
            reason="Switching teams",
            now=NOW,
        )
        task = review.create_task(
            conn,
            actor_person_id=3,
            source_vertical_id=1,
            task_type="INTERNAL",
            assignment_mode="EXPLICIT",
            description="Carry speakers to the auditorium",
            assignee_person_ids=(5,),
        )
        session = auth.dev_login(
            conn,
            roll_number=VOL_ROLL,
            secret="abc",
            expected_secret="abc",
            now=NOW,
            settings=AuthSettings(),
        )
        before = {
            table: _count(conn, table)
            for table in (
                "task_history",
                "notification",
                "person_vertical",
                "authorization_denial",
            )
        }
    finally:
        conn.close()

    rc = main(_args(db_path), config=Config({}), now=lambda: NOW)
    assert rc == 0
    dry_output = capsys.readouterr()
    dry_text = dry_output.out + dry_output.err
    assert "mode=dry-run" in dry_text
    assert "action=REMOVE_VOLUNTEER" in dry_text
    assert "unassigned_tasks=1" in dry_text
    assert "notified_creators=1" in dry_text
    assert "closed_leave_requests=1" in dry_text
    assert "deactivated=true" in dry_text
    assert "sessions_revoked=1" in dry_text
    for private in (ADMIN_ROLL, AH_ROLL, VOL_ROLL, VOL_NAME, VOL_PHONE, VOL_DISCORD):
        assert private not in dry_text

    conn = connect(db_path)
    try:
        assert conn.execute(
            "SELECT 1 FROM person_vertical WHERE person_id = 5 AND vertical_id = 1"
        ).fetchone() is not None
        assert conn.execute(
            "SELECT active FROM person WHERE id = 5"
        ).fetchone()["active"] == 1
        assert conn.execute(
            "SELECT cancelled FROM task_assignee WHERE task_id = ? AND person_id = 5",
            (task.task_id,),
        ).fetchone()["cancelled"] == 0
        assert conn.execute(
            "SELECT status, decided_by FROM vertical_leave_request WHERE id = ?",
            (leave.id,),
        ).fetchone()["status"] == "PENDING"
        assert _count(conn, "task_history") == before["task_history"]
        assert _count(conn, "notification") == before["notification"]
        assert _count(conn, "authorization_denial") == before["authorization_denial"]
        auth.authenticate(conn, session.token, now=NOW)
    finally:
        conn.close()

    rc = main(_args(db_path, commit=True), config=Config({}), now=lambda: NOW)
    assert rc == 0
    commit_output = capsys.readouterr()
    commit_text = commit_output.out + commit_output.err
    assert "mode=committed" in commit_text
    assert "action=REMOVE_VOLUNTEER" in commit_text
    assert "updated=1" in commit_text
    assert "unassigned_tasks=1" in commit_text
    assert "notified_creators=1" in commit_text
    assert "closed_leave_requests=1" in commit_text
    assert "deactivated=true" in commit_text
    assert "sessions_revoked=1" in commit_text
    for private in (ADMIN_ROLL, AH_ROLL, VOL_ROLL, VOL_NAME, VOL_PHONE, VOL_DISCORD):
        assert private not in commit_text

    conn = connect(db_path)
    try:
        assert conn.execute(
            "SELECT 1 FROM person_vertical WHERE person_id = 5 AND vertical_id = 1"
        ).fetchone() is None
        person = conn.execute(
            "SELECT active, name, roll_number, phone, discord_user_id"
            " FROM person WHERE id = 5"
        ).fetchone()
        assert person["active"] == 0
        assert person["name"] == VOL_NAME
        assert person["roll_number"] == VOL_ROLL
        assert person["phone"] == VOL_PHONE
        assert person["discord_user_id"] == VOL_DISCORD
        assert conn.execute(
            "SELECT cancellation FROM task WHERE id = ?", (task.task_id,)
        ).fetchone()["cancellation"] == "ACTIVE"
        assignee = conn.execute(
            "SELECT cancelled FROM task_assignee WHERE task_id = ? AND person_id = 5",
            (task.task_id,),
        ).fetchone()
        assert assignee["cancelled"] == 1
        history = conn.execute(
            "SELECT actor_person_id, actor_role, actor_vertical_id, field_name, reason"
            " FROM task_history WHERE task_id = ? AND field_name = 'assignee_removed'",
            (task.task_id,),
        ).fetchall()
        assert len(history) == 1
        assert history[0]["actor_person_id"] == 1
        assert history[0]["actor_role"] == "Admin"
        assert history[0]["actor_vertical_id"] == 1
        assert history[0]["reason"] == "Left the team"
        notification = conn.execute(
            "SELECT recipient_person_id, event_type, task_id, subject_person_id"
            " FROM notification"
            " WHERE event_type = 'ASSIGNEE_REMOVED_FROM_VERTICAL' AND task_id = ?",
            (task.task_id,),
        ).fetchone()
        assert notification is not None
        assert notification["recipient_person_id"] == 3
        assert notification["subject_person_id"] is None
        closed = conn.execute(
            "SELECT status, decided_by, decided_at, decision_note"
            " FROM vertical_leave_request WHERE id = ?",
            (leave.id,),
        ).fetchone()
        assert closed["status"] == "CLOSED"
        assert closed["decided_by"] == 1
        assert closed["decided_at"] == NOW
        assert closed["decision_note"] == "Left the team"
        try:
            auth.authenticate(conn, session.token, now=NOW)
        except auth.AuthError:
            pass
        else:  # pragma: no cover - explicit failure if session survived
            raise AssertionError("volunteer session was not revoked")
    finally:
        conn.close()


def test_multi_membership_removal_keeps_the_person_active_and_other_work(
    tmp_path: Path, capsys
) -> None:
    db_path = _seed_db(tmp_path)
    conn = connect(db_path)
    try:
        conn.execute(
            "INSERT INTO person_vertical (person_id, vertical_id, reports_to, created_at)"
            " VALUES (5, 2, 4, '2026-12-20T04:00:00+00:00')"
        )
        conn.commit()
        other_task = review.create_task(
            conn,
            actor_person_id=4,
            source_vertical_id=2,
            task_type="INTERNAL",
            assignment_mode="EXPLICIT",
            description="Logistics inventory check",
            assignee_person_ids=(5,),
        )
        session = auth.dev_login(
            conn,
            roll_number=VOL_ROLL,
            secret="abc",
            expected_secret="abc",
            now=NOW,
            settings=AuthSettings(),
        )
    finally:
        conn.close()

    rc = main(_args(db_path, commit=True), config=Config({}), now=lambda: NOW)
    assert rc == 0
    text = capsys.readouterr().out
    assert "deactivated=false" in text
    assert "sessions_revoked=0" in text
    assert "unassigned_tasks=0" in text

    conn = connect(db_path)
    try:
        assert conn.execute(
            "SELECT active FROM person WHERE id = 5"
        ).fetchone()["active"] == 1
        assert conn.execute(
            "SELECT reports_to FROM person_vertical"
            " WHERE person_id = 5 AND vertical_id = 2"
        ).fetchone()["reports_to"] == 4
        assert conn.execute(
            "SELECT 1 FROM person_vertical WHERE person_id = 5 AND vertical_id = 1"
        ).fetchone() is None
        assert conn.execute(
            "SELECT cancelled FROM task_assignee WHERE task_id = ? AND person_id = 5",
            (other_task.task_id,),
        ).fetchone()["cancelled"] == 0
        auth.authenticate(conn, session.token, now=NOW)
    finally:
        conn.close()


def test_non_admin_is_audited_and_invalid_removals_leave_roster_unchanged(
    tmp_path: Path, capsys
) -> None:
    db_path = _seed_db(tmp_path)
    cases = [
        (_args(db_path, admin=AH_ROLL, commit=True), "NOT_ADMIN"),
        (
            _args(db_path, admin="b22missing", commit=True),
            "NOT_ADMIN",
        ),
        (_args(db_path, roll=AH_ROLL, commit=True), "NOT_VOLUNTEER"),
        (_args(db_path, roll="b22missing", commit=True), "UNKNOWN_ROLL_NUMBER"),
        (_args(db_path, vertical="2", commit=True), "NOT_FOUND"),
    ]
    for args, code in cases:
        rc = main(args, config=Config({}), now=lambda: NOW)
        assert rc != 0
        captured = capsys.readouterr()
        text = captured.out + captured.err
        assert code in text
        for private in (ADMIN_ROLL, AH_ROLL, VOL_ROLL, VOL_NAME, VOL_PHONE, VOL_DISCORD):
            assert private not in text

    conn = connect(db_path)
    try:
        assert conn.execute(
            "SELECT active FROM person WHERE id = 5"
        ).fetchone()["active"] == 1
        assert conn.execute(
            "SELECT 1 FROM person_vertical WHERE person_id = 5 AND vertical_id = 1"
        ).fetchone() is not None
        assert _count(conn, "task_history") == 0
        denials = conn.execute(
            "SELECT actor_person_id, operation, reason FROM authorization_denial ORDER BY id"
        ).fetchall()
        assert [tuple(row) for row in denials] == [
            (3, "VOLUNTEER_REMOVE", "NOT_ADMIN"),
            (None, "VOLUNTEER_REMOVE", "NOT_ADMIN"),
        ]
    finally:
        conn.close()

    # Inactive Admin is refused too.
    conn = connect(db_path)
    conn.execute("UPDATE person SET active = 0 WHERE id = 1")
    conn.commit()
    conn.close()
    rc = main(_args(db_path, commit=True), config=Config({}), now=lambda: NOW)
    assert rc != 0
    assert "NOT_ADMIN" in capsys.readouterr().err


def test_explicit_database_repository_path_pending_migrations_and_usage(
    monkeypatch, tmp_path: Path, capsys
) -> None:
    repo_db = Path(__file__).resolve().parents[1] / "roster-remove-should-not-exist.db"
    rc = main(
        [
            "roster-remove-volunteer",
            "--db",
            str(repo_db),
            "--roll-number",
            VOL_ROLL,
            "--vertical-id",
            "1",
            "--admin-roll-number",
            ADMIN_ROLL,
            "--reason",
            "bad path",
        ],
        config=Config({}),
        now=lambda: NOW,
    )
    assert rc == 2
    assert not repo_db.exists()

    db_path = _seed_db(tmp_path)
    # The explicit --db flag is required even if legacy ASEC_DB_PATH is configured.
    monkeypatch.setenv("ASEC_DB_PATH", str(db_path))
    rc = main(
        [
            "roster-remove-volunteer",
            "--roll-number",
            VOL_ROLL,
            "--vertical-id",
            "1",
            "--admin-roll-number",
            ADMIN_ROLL,
            "--reason",
            "missing db flag",
        ],
        config=Config({"ASEC_DB_PATH": str(db_path)}),
        now=lambda: NOW,
    )
    assert rc == 2
    assert capsys.readouterr().err

    # Missing confirmation flag is a dry run, not a usage error.
    omitted_reason = main(
        ["roster-remove-volunteer", "--db", str(db_path)],
        config=Config({}),
        now=lambda: NOW,
    )
    assert omitted_reason == 2

    unmigrated = tmp_path / "unmigrated-remove.db"
    conn = connect(unmigrated)
    try:
        tables_before = conn.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'"
        ).fetchone()[0]
    finally:
        conn.close()
    rc = main(
        _args(unmigrated, commit=True),
        config=Config({}),
        now=lambda: NOW,
    )
    assert rc == 2
    assert "pending migrations" in capsys.readouterr().err
    conn = connect(unmigrated)
    try:
        assert conn.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'"
        ).fetchone()[0] == tables_before
    finally:
        conn.close()

    rc = main(
        _args(db_path, vertical="not-a-number", commit=True),
        config=Config({}),
        now=lambda: NOW,
    )
    assert rc == 2
    assert "BAD_VERTICAL" in capsys.readouterr().err

    rc = main(
        _args(db_path, reason="   ", commit=True),
        config=Config({}),
        now=lambda: NOW,
    )
    assert rc == 2
    assert "usage:" in capsys.readouterr().err
