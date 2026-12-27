"""Operational entry point refuses ambiguous and unsafe Windows commands."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
POWERSHELL = shutil.which("pwsh") or shutil.which("powershell")
pytestmark = pytest.mark.skipif(
    sys.platform != "win32" or POWERSHELL is None, reason="Requires Windows PowerShell tooling"
)


@pytest.mark.parametrize(
    ("arguments", "message"),
    [
        (["-Environment", "production", "-Action", "Reset"], "only testing"),
        (["-Environment", "production", "-Action", "Start"], "AllowProduction"),
        (["-Environment", "staging", "-Action", "Build"], "validateset"),
        (["-Environment", "production", "-Action", "Health", "-Edition", ".."], "edition"),
        (["-Environment", "testing", "-Action", "Start", "-DryRun"], "dry-run"),
    ],
)
def test_operations_refuse_unsafe_combinations(
    tmp_path: Path, arguments: list[str], message: str
) -> None:
    assert POWERSHELL is not None
    script = ROOT / "deploy/windows/Invoke-Asec.ps1"
    completed = subprocess.run(
        [POWERSHELL, "-NoProfile", "-File", str(script), "-LocalRoot", str(tmp_path), *arguments],
        capture_output=True, text=True, timeout=30,
    )
    assert completed.returncode != 0
    assert message.lower() in completed.stderr.lower()
    assert list(tmp_path.iterdir()) == []


def test_operations_do_not_build_after_failed_config_export(tmp_path: Path) -> None:
    assert POWERSHELL is not None
    shared = tmp_path / "shared/providers.toml"
    shared.parent.mkdir()
    shared.write_text("[backend]\n", encoding="utf-8")
    profile = tmp_path / "deployments" / "testing" / "deployment.toml"
    profile.parent.mkdir(parents=True)
    profile.write_text(
        '[festival]\nid = "testing"\nenvironment = "testing"\n'
        'shared_config = "../../shared/providers.toml"\n'
        '[modules]\ndev_login = true\n',
        encoding="utf-8",
    )
    completed = subprocess.run(
        [
            POWERSHELL, "-NoProfile", "-File", str(ROOT / "deploy/windows/Invoke-Asec.ps1"),
            "-LocalRoot", str(tmp_path), "-Environment", "testing", "-Action", "Build",
        ],
        capture_output=True, text=True, timeout=30,
    )
    assert completed.returncode != 0
    assert "dev login" in completed.stderr
    assert "Gradle" not in completed.stdout + completed.stderr
    assert list(profile.parent.glob("android-*.json")) == []


@pytest.mark.parametrize(
    ("production_database", "production_guild", "error"),
    [
        ("../testing/data.db", "123456789012345679", "database paths must be distinct"),
        ("data.db", "123456789012345678", "must use different discord guilds"),
    ],
)
def test_switch_refuses_colliding_mode_settings(
    tmp_path: Path, production_database: str, production_guild: str, error: str,
) -> None:
    assert POWERSHELL is not None
    shared = tmp_path / "shared/providers.toml"
    shared.parent.mkdir()
    shared.write_text("[backend]\n", encoding="utf-8")
    for edition, mode, database, guild in (
        ("testing", "testing", "data.db", "123456789012345678"),
        ("fest2027", "production", production_database, production_guild),
    ):
        profile = tmp_path / "deployments" / edition / "deployment.toml"
        profile.parent.mkdir(parents=True)
        profile.write_text(
            f'[festival]\nid = "{edition}"\nenvironment = "{mode}"\n'
            'shared_config = "../../shared/providers.toml"\n'
            f'[database]\npath = "{database}"\n[discord]\nguild_id = "{guild}"\n',
            encoding="utf-8",
        )
    completed = subprocess.run(
        [
            POWERSHELL, "-NoProfile", "-File", str(ROOT / "deploy/windows/Invoke-Asec.ps1"),
            "-LocalRoot", str(tmp_path), "-Environment", "Production", "-Action", "Switch",
            "-AllowProduction",
        ],
        capture_output=True, text=True, timeout=30,
    )
    assert completed.returncode != 0
    assert error in completed.stderr.lower()
    assert not list(tmp_path.rglob("*.db"))
