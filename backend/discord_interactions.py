"""Discord guild command handling (OD-F-6, EIR-06)."""

from __future__ import annotations

import json
import re
import sqlite3
from collections.abc import Mapping
from typing import Any

from backend import review
from backend.db.connection import transaction

DISCORD_MESSAGE_LIMIT = 2000
EPHEMERAL_FLAG = 64
_USER_MENTION_RE = re.compile(r"^<@!?(\d+)>$")


def verify_discord_signature(
    *,
    public_key_hex: str,
    signature_hex: str,
    timestamp: str,
    body: bytes,
) -> bool:
    """Verify Discord's Ed25519 interaction signature."""
    try:
        from cryptography.exceptions import InvalidSignature
        from cryptography.hazmat.primitives.asymmetric.ed25519 import (
            Ed25519PublicKey,
        )
    except ImportError:
        return False

    try:
        key = Ed25519PublicKey.from_public_bytes(bytes.fromhex(public_key_hex))
        signature = bytes.fromhex(signature_hex)
        key.verify(signature, timestamp.encode("utf-8") + body)
        return True
    except (ValueError, InvalidSignature):
        return False


def _ephemeral_reply(content: str) -> dict[str, Any]:
    text = content
    if len(text) > DISCORD_MESSAGE_LIMIT:
        text = text[: DISCORD_MESSAGE_LIMIT - 3] + "..."
    return {
        "type": 4,
        "data": {
            "content": text,
            "flags": EPHEMERAL_FLAG,
        },
    }


def _extract_options(
    data: Mapping[str, Any],
) -> dict[str, Any]:
    raw_options = data.get("options")
    if not isinstance(raw_options, list):
        return {}
    result: dict[str, Any] = {}
    for item in raw_options:
        if isinstance(item, Mapping) and isinstance(item.get("name"), str):
            result[item["name"]] = item.get("value")
    return result


def handle_interaction(
    connection: sqlite3.Connection,
    *,
    payload: Mapping[str, Any],
    configured_guild_id: str | None,
    now: str,
) -> dict[str, Any]:
    """Process one verified Discord interaction payload idempotently."""
    interaction_type = payload.get("type")
    if interaction_type == 1:
        return {"type": 1}

    interaction_id = str(payload.get("id") or "").strip()
    with transaction(connection):
        if interaction_id:
            cached = connection.execute(
                "SELECT response_json FROM discord_interaction WHERE interaction_id = ?",
                (interaction_id,),
            ).fetchone()
            if cached is not None:
                parsed = json.loads(str(cached["response_json"]))
                if isinstance(parsed, dict):
                    return parsed

        reply = _dispatch_command(
            connection, payload=payload, configured_guild_id=configured_guild_id, now=now
        )
        if interaction_id:
            connection.execute(
                "INSERT INTO discord_interaction"
                " (interaction_id, response_json, created_at)"
                " VALUES (?, ?, ?)",
                (interaction_id, json.dumps(reply), now),
            )
    return reply


def _resolve_vertical(connection: sqlite3.Connection, value: object) -> int | None:
    text = str(value).strip()
    if text.isascii() and text.isdigit():
        row = connection.execute("SELECT id FROM vertical WHERE id = ?", (text,)).fetchone()
    else:
        row = connection.execute(
            "SELECT id FROM vertical WHERE lower(name) = lower(?)", (text,)
        ).fetchone()
    return int(row["id"]) if row is not None else None


def _dispatch_command(
    connection: sqlite3.Connection,
    *,
    payload: Mapping[str, Any],
    configured_guild_id: str | None,
    now: str,
) -> dict[str, Any]:
    if not configured_guild_id or str(payload.get("guild_id") or "") != configured_guild_id:
        return _ephemeral_reply("This command is only allowed in the configured festival server.")

    data = payload.get("data")
    if not isinstance(data, Mapping) or data.get("name") != "task":
        return _ephemeral_reply("Unknown command.")

    member = payload.get("member")
    user = member.get("user") if isinstance(member, Mapping) else payload.get("user")
    discord_id = str(user.get("id") or "") if isinstance(user, Mapping) else ""
    if not discord_id:
        return _ephemeral_reply("Could not identify your Discord account.")

    caller = connection.execute(
        "SELECT id, name, role, active FROM person WHERE discord_user_id = ?",
        (discord_id,),
    ).fetchone()
    if caller is None or int(caller["active"]) != 1:
        return _ephemeral_reply(
            "Your Discord account is not linked to an active ASEC profile."
        )

    caller_id = int(caller["id"])
    caller_role = str(caller["role"]).strip()
    if caller_role.casefold() not in review.MANUAL_TASK_ROLES:
        return _ephemeral_reply("Only AH, Head, FCO, and FC can use /task.")

    options = _extract_options(data)
    description = str(options.get("description") or "").strip()
    if not description:
        return _ephemeral_reply("A task description is required.")

    raw_assignees = options.get("assignees")
    assignees_text = raw_assignees.strip() if isinstance(raw_assignees, str) else ""
    raw_people = options.get("people")
    raw_vertical = options.get("vertical")
    raw_source = options.get("source_vertical")

    if assignees_text and raw_people is not None:
        return _ephemeral_reply(
            f"Do not specify both assignees and people.\nDescription: {description}"
        )

    source_vertical_id: int | None = None
    target_vertical_id: int | None = None
    if caller_role == "FC":
        if raw_vertical is not None or raw_source is not None:
            return _ephemeral_reply("FC festival tasks do not take a vertical.")
        if not assignees_text or raw_people is not None:
            return _ephemeral_reply("FC festival tasks require explicit assignees.")
        task_type = "FESTIVAL"
    else:
        if raw_vertical is not None:
            target_vertical_id = _resolve_vertical(connection, raw_vertical)
            if target_vertical_id is None:
                return _ephemeral_reply(
                    f"Invalid vertical.\nDescription: {description}"
                )
        if caller_role == "FCO":
            if raw_source is not None or target_vertical_id is None:
                return _ephemeral_reply(
                    "FCO must select vertical and leave source_vertical blank."
                    f"\nDescription: {description}"
                )
            source_vertical_id = target_vertical_id
        else:
            caller_verticals = {
                int(row["vertical_id"])
                for row in connection.execute(
                    "SELECT vertical_id FROM person_vertical WHERE person_id = ?",
                    (caller_id,),
                )
            }
            if raw_source is not None:
                source_vertical_id = _resolve_vertical(connection, raw_source)
                if source_vertical_id not in caller_verticals:
                    return _ephemeral_reply(
                        "source_vertical must be one of your roster verticals."
                        f"\nDescription: {description}"
                    )
            elif len(caller_verticals) == 1:
                (source_vertical_id,) = caller_verticals
            else:
                return _ephemeral_reply(
                    "Select a source_vertical from your roster memberships."
                    f"\nDescription: {description}"
                )
            if target_vertical_id is None:
                target_vertical_id = source_vertical_id
        task_type = "INTERNAL" if source_vertical_id == target_vertical_id else "CROSS_VERTICAL"

    # Parse assignees string (strict mention-only, duplicates ignored).
    invalid_items: list[str] = []
    assignee_ids: list[int] = []
    seen_ids: set[int] = set()
    if assignees_text:
        tokens = [t.strip() for t in assignees_text.split(",") if t.strip()]
        for token in tokens:
            match = _USER_MENTION_RE.match(token)
            if match is None:
                invalid_items.append(f"{token} (must be a user @mention)")
                continue
            mentioned_discord_id = match.group(1)
            person_row = connection.execute(
                "SELECT id, active FROM person WHERE discord_user_id = ?",
                (mentioned_discord_id,),
            ).fetchone()
            if person_row is None or int(person_row["active"]) != 1:
                invalid_items.append(
                    f"{token} (not linked; unlinked people can be assigned in the app)"
                )
                continue
            pid = int(person_row["id"])
            if pid in seen_ids:
                continue
            seen_ids.add(pid)
            try:
                review.validate_task_assignee(
                    connection,
                    pid,
                    sender_role=caller_role,
                    task_type=task_type,
                    pool_vertical=target_vertical_id,
                    sender_person_id=caller_id,
                )
            except review.AcceptanceBlockedError:
                invalid_items.append(f"{token} (ineligible for this task/vertical)")
                continue
            assignee_ids.append(pid)

        if invalid_items:
            bullets = "\n".join(f"- {item}" for item in invalid_items)
            return _ephemeral_reply(
                f"Task not created. Invalid assignees:\n{bullets}\n"
                f"Description: {description}"
            )
        assignment_mode = "EXPLICIT"
        people_needed: int | None = None
        unlimited = False
    else:
        assignment_mode = "OPEN"
        if raw_people is None:
            people_needed = None
            unlimited = True
        else:
            try:
                count = int(raw_people)
            except (TypeError, ValueError):
                return _ephemeral_reply(
                    f"Invalid people count: {raw_people}.\nDescription: {description}"
                )
            if count < 1:
                return _ephemeral_reply(
                    f"Invalid people count: {count} (must be >= 1).\nDescription: {description}"
                )
            people_needed = count
            unlimited = False

    try:
        result = review.create_task(
            connection,
            actor_person_id=caller_id,
            source_vertical_id=source_vertical_id,
            task_type=task_type,
            assignment_mode=assignment_mode,
            description=description,
            assignee_person_ids=tuple(assignee_ids),
            people_needed=people_needed,
            people_needed_unlimited=unlimited,
            responsible_vertical_id=target_vertical_id,
            now=now,
        )
    except review.ReviewError as error:
        return _ephemeral_reply(
            f"Task not created: {error}\nDescription: {description}"
        )

    status_note = (
        " (pending cross-vertical approval)"
        if result.approval_state == "PENDING"
        else ""
    )
    return _ephemeral_reply(
        f"Task #{result.task_id} created{status_note}.\nDescription: {description}"
    )
