"""Generate public Android settings from a managed deployment profile."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

from backend.config import PUBLIC_BASE_URL_KEY, Config, load_fest_settings
from backend.db.identity import check_profile_database, read_identity
from backend.deployment import (
    ANDROID_PACKAGES,
    ANDROID_TEST_API_URL,
    ENVIRONMENT_STAGING,
    ENVIRONMENT_TESTING,
    DeploymentError,
    DeploymentProfile,
    _boolean,
    _load_toml,
    _table,
    _text,
    load_deployment_profile,
    require_isolated_firebase_project,
    resolve_profile_path,
    validate_google_services,
)
from backend.lifecycle import verify_profile_database

COMPILE_ONLY_URL = "https://asec-staging-compile.invalid"


def _testing_settings(profile: DeploymentProfile) -> dict[str, object]:
    api_url = load_fest_settings(profile.config).public_base_url
    if not profile.dev_login or api_url != ANDROID_TEST_API_URL:
        raise ValueError("Android testing requires localhost:8765 and managed dev login")
    if profile.notifications != "simulated":
        raise ValueError("Android testing requires simulated notifications")
    verify_profile_database(profile.config, profile.database_path)
    with closing(sqlite3.connect(profile.database_path.as_uri() + "?mode=ro", uri=True)) as db:
        check_profile_database(profile, read_identity(db))
        rows = db.execute(
            "SELECT p.roll_number, p.name, p.role, v.name"
            " FROM person p LEFT JOIN person_vertical pv ON pv.person_id = p.id"
            " LEFT JOIN vertical v ON v.id = pv.vertical_id"
            " WHERE p.active = 1 AND lower(p.roll_number) LIKE 'fake-%'"
            " ORDER BY p.role, v.name, p.roll_number"
        ).fetchall()
    identities: dict[str, tuple[str, str, list[str]]] = {}
    for roll_number, name, role, vertical in rows:
        record = identities.setdefault(roll_number, (name, role, []))
        if vertical is not None:
            record[2].append(vertical)
    return {
        "apiBaseUrl": api_url,
        "notifications": "simulated",
        "identities": [
            {"rollNumber": roll, "name": name, "role": role, "verticals": verticals}
            for roll, (name, role, verticals) in identities.items()
        ],
        "festivalName": profile.festival_name,
        "festivalId": profile.festival_id,
    }


def _digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _deployed_settings(
    data: dict[str, object], path: Path, environment: str, package: str, *, compile_only: bool
) -> dict[str, object]:
    modules = _table(data, "modules", required=True)
    if _boolean(modules, "modules", "dev_login", False):
        raise DeploymentError("Android release builds refuse managed dev login")
    notifications = _text(modules, "modules", "notifications") or "fcm"
    if notifications.lower() != "fcm":
        raise DeploymentError("Android release profiles require FCM notification routing")
    if compile_only:
        return {"apiBaseUrl": COMPILE_ONLY_URL, "notifications": "off"}

    backend = _table(data, "backend", required=True)
    url = _text(backend, "backend", "public_url", required=True) or ""
    api_url = load_fest_settings(Config({PUBLIC_BASE_URL_KEY: url})).public_base_url or ""
    parsed = urlsplit(api_url)
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or not hostname or hostname.endswith(".invalid"):
        raise DeploymentError("Android release profiles require a non-placeholder HTTPS URL")

    firebase = _table(data, "firebase", required=True)
    project = _text(firebase, "firebase", "project_id", required=True) or ""
    require_isolated_firebase_project(path, environment, project)
    web_client = _text(firebase, "firebase", "google_web_client_id", required=True) or ""
    if not re.fullmatch(r"[a-zA-Z0-9-]+\.apps\.googleusercontent\.com", web_client):
        raise DeploymentError("Android requires a valid Google web OAuth client ID")
    config_path = _text(firebase, "firebase", "client_config", required=True) or ""
    client_config = resolve_profile_path(config_path, base=path.parent)
    firebase_digest = _digest(client_config)
    validate_google_services(
        client_config, expected_project_id=project,
        expected_web_client_id=web_client, expected_package=package,
    )
    if _digest(client_config) != firebase_digest:
        raise DeploymentError("Firebase Android config changed during export")
    return {
        "apiBaseUrl": api_url,
        "notifications": "fcm",
        "firebaseProjectId": project,
        "googleWebClientId": web_client,
        "googleServicesPath": str(client_config),
        "googleServicesSha256": firebase_digest,
    }


def export_android_config(
    profile_path: str | Path, destination: Path, *, compile_only: bool = False
) -> None:
    """Export public build inputs while leaving deployment checks on the server path."""
    path = Path(profile_path).resolve()
    profile_digest = _digest(path)
    data = _load_toml(path)
    festival = _table(data, "festival", required=True)
    environment = _text(festival, "festival", "environment", required=True) or ""
    package = ANDROID_PACKAGES.get(environment)
    if package is None:
        raise DeploymentError("Unknown Android profile environment")
    if compile_only and environment != ENVIRONMENT_STAGING:
        raise DeploymentError("Compile-only configuration is limited to staging")
    testing = environment == ENVIRONMENT_TESTING
    settings: dict[str, object] = {
        "environment": environment,
        "applicationId": package,
        "profilePath": str(path),
        "profileSha256": profile_digest,
        "testing": testing,
        "compileOnly": compile_only,
    }
    if testing:
        settings.update(_testing_settings(load_deployment_profile(path)))
    else:
        settings.update(
            _deployed_settings(data, path, environment, package, compile_only=compile_only)
        )
    if _digest(path) != profile_digest:
        raise DeploymentError("Deployment profile changed during Android export")

    with destination.open("x", encoding="utf-8", newline="\n") as exported:
        json.dump(settings, exported, indent=2)
        exported.write("\n")
