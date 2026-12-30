from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from backend.discord_interactions import handle_interaction
from scripts.register_discord_commands import build_command_payload
from tests.test_slices_2_to_8 import GUILD_ID, NOW, _make_db, _seed_org


def mention(person_id: int) -> str:
    return f"<@{100000000000000000 + person_id}>"


def invoke(conn: sqlite3.Connection, actor: int, interaction_id: str, **options: Any) -> str:
    payload = {
        "id": interaction_id,
        "type": 2,
        "guild_id": GUILD_ID,
        "member": {"user": {"id": str(100000000000000000 + actor)}},
        "data": {
            "name": "task",
            "options": [
                {"name": name, "value": value}
                for name, value in {"description": "Prepare stage", **options}.items()
            ],
        },
    }
    reply = handle_interaction(conn, payload=payload, configured_guild_id=GUILD_ID, now=NOW)
    assert reply["data"]["flags"] == 64
    return str(reply["data"]["content"])


@pytest.fixture
def roster(tmp_path: Path) -> Iterator[sqlite3.Connection]:
    conn = _make_db(tmp_path)
    _seed_org(conn)
    conn.execute(
        "INSERT INTO person (id, name, roll_number, role, active, discord_user_id)"
        " VALUES (7, 'FC Test', 'b22fc001', 'FC', 1, '100000000000000007'),"
        " (8, 'Inactive Head', 'b22head8', 'Head', 0, '100000000000000008')"
    )
    conn.commit()
    yield conn
    conn.close()


@pytest.mark.parametrize(
    ("actor", "recipient", "vertical", "allowed"),
    [
        (1, 3, None, False),  # Admin
        (2, 3, None, True),   # Head
        (2, 6, None, False),
        (2, 4, "2", True),    # Receiving AH
        (3, 5, None, True),   # AH
        (3, 2, None, False),
        (5, 3, None, False),  # Volunteer
        (6, 5, "1", True),    # FCO
        (6, 5, "2", False),
        (7, 2, None, True),   # FC
        (7, 6, None, True),
        (7, 3, None, False),
        (7, 5, None, False),
        (7, 8, None, False),
        (8, 3, None, False),  # Inactive caller
    ],
)
def test_role_matrix(
    roster: sqlite3.Connection, actor: int, recipient: int, vertical: str | None, allowed: bool
) -> None:
    options = {"vertical": vertical} if vertical is not None else {}
    reply = invoke(roster, actor, "matrix", assignees=mention(recipient), **options)
    assert reply.startswith("Task #") is allowed
    assert roster.execute("SELECT COUNT(*) FROM task").fetchone()[0] == int(allowed)
    if actor == 6 and not allowed:
        assert mention(recipient) in reply


def test_fc_requires_explicit_festival_assignment(roster: sqlite3.Connection) -> None:
    assert "assignees" in invoke(roster, 7, "open")
    assert "vertical" in invoke(roster, 7, "target", assignees=mention(2), vertical="1")
    assert "vertical" in invoke(roster, 7, "source", assignees=mention(2), source_vertical="1")
    mixed = invoke(roster, 7, "mixed", assignees=f"{mention(2)}, {mention(3)}, {mention(8)}")
    assert mention(3) in mixed and mention(8) in mixed
    assert roster.execute("SELECT COUNT(*) FROM task").fetchone()[0] == 0
    assignees = f"{mention(2)}, {mention(6)}, {mention(2)}"
    reply = invoke(roster, 7, "valid", assignees=assignees)
    assert " created" in reply
    assert invoke(roster, 7, "valid", assignees=assignees) == reply
    assert roster.execute("SELECT COUNT(*) FROM task").fetchone()[0] == 1
    assert roster.execute("SELECT COUNT(*) FROM task_assignee").fetchone()[0] == 2
    recipients = roster.execute(
        "SELECT recipient_person_id FROM notification WHERE event_type = 'FESTIVAL_TASK_ASSIGNED'"
        " ORDER BY recipient_person_id"
    ).fetchall()
    assert [row[0] for row in recipients] == [2, 6]
    task = roster.execute("SELECT * FROM task").fetchone()
    assert task["task_type"] == "FESTIVAL"
    assert task["source_vertical_id"] is None
    assert task["responsible_vertical_id"] is None


def test_ah_must_choose_source_even_when_also_in_target(roster: sqlite3.Connection) -> None:
    roster.execute(
        "INSERT INTO person_vertical (person_id, vertical_id, created_at) VALUES (3, 2, ?)",
        (NOW,),
    )
    roster.commit()
    assert "source_vertical" in invoke(roster, 3, "ambiguous", assignees=mention(4), vertical="2")
    assert "pending cross-vertical approval" in invoke(
        roster, 3, "cross", assignees=mention(4), source_vertical="1", vertical="2"
    )
    assert " created" in invoke(roster, 3, "internal", assignees=mention(5), source_vertical="1")
    tasks = roster.execute(
        "SELECT task_type, source_vertical_id, responsible_vertical_id FROM task ORDER BY id"
    ).fetchall()
    assert tuple(tasks[0]) == ("CROSS_VERTICAL", 1, 2)
    assert tasks[1]["task_type"] == "INTERNAL"


def test_registration_includes_distinct_source_and_target_choices() -> None:
    choices = [{"name": "Logistics", "value": "2"}]
    options = build_command_payload(choices)["options"]
    assert isinstance(options, list)
    assert [option["name"] for option in options] == [
        "description", "assignees", "people", "vertical", "source_vertical",
    ]
    assert options[-2]["choices"] == options[-1]["choices"] == choices
