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
        (["-Environment", "production", "-Action", "Reset"], "synthetic"),
        (["-Environment", "production", "-Action", "Start"], "AllowProduction"),
        (["-Environment", "production", "-Action", "Build", "-CompileOnly"], "staging"),
        (["-Environment", "staging", "-Action", "Install", "-CompileOnly"], "export or build"),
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
    profile = tmp_path / "deployments" / "asec-staging" / "deployment.toml"
    profile.parent.mkdir(parents=True)
    profile.write_text(
        '[festival]\nid = "asec-staging"\nenvironment = "staging"\n'
        '[modules]\ndev_login = true\n',
        encoding="utf-8",
    )
    completed = subprocess.run(
        [
            POWERSHELL, "-NoProfile", "-File", str(ROOT / "deploy/windows/Invoke-Asec.ps1"),
            "-LocalRoot", str(tmp_path), "-Environment", "staging", "-Action", "Build",
        ],
        capture_output=True, text=True, timeout=30,
    )
    assert completed.returncode != 0
    assert "dev login" in completed.stderr
    assert "Gradle" not in completed.stdout + completed.stderr
    assert list(profile.parent.glob("android-*.json")) == []
