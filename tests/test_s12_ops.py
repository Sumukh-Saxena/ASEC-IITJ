"""Contract tests for Sprint 2 S12 deployment and CI assets."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


def test_linux_units_restart_harden_and_keep_sqlite_paths_writable() -> None:
    expected = {
        "api": "python -m backend serve-api",
        "deliver": "python -m backend deliver",
    }
    for name, command in expected.items():
        unit = _read(f"deploy/linux/asec-{name}.service")
        assert "User=asec" in unit
        assert "Group=asec" in unit
        assert "Restart=on-failure" in unit
        assert "EnvironmentFile=/etc/asec/asec.env" in unit
        assert "NoNewPrivileges=true" in unit
        assert "ProtectSystem=strict" in unit
        assert "ProtectHome=true" in unit
        assert "PrivateTmp=true" in unit
        assert "ReadWritePaths=/var/lib/asec" in unit
        assert command in unit
    assert not (ROOT / "deploy/linux/asec-worker.service").exists()


def test_linux_units_enable_expected_readiness_processes() -> None:
    api = _read("deploy/linux/asec-api.service")
    delivery = _read("deploy/linux/asec-deliver.service")
    assert "READYZ_EXPECT_WORKER" not in api
    assert "READYZ_EXPECT_DELIVERY=true" in api
    assert "READYZ_EXPECT_WORKER" not in delivery
    assert "READYZ_EXPECT_DELIVERY=true" in delivery


def test_fcm_wrapper_loads_root_only_json_without_echoing_it() -> None:
    wrapper = _read("deploy/linux/with-fcm-service-account")
    assert "FCM_SERVICE_ACCOUNT_FILE" in wrapper
    assert "LoadCredential=" in _read("deploy/linux/asec-deliver.service")
    assert "FCM_SERVICE_ACCOUNT_JSON" in wrapper
    assert "chmod" not in wrapper.lower()
    assert "set -x" not in wrapper
    assert "cat \"$FCM_SERVICE_ACCOUNT_FILE\"" in wrapper
    assert "exec \"$@\"" in wrapper


def test_environment_example_contains_keys_only() -> None:
    example = _read("deploy/asec.env.example")
    lines = [
        line.strip()
        for line in example.splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]
    assert lines
    assert all(re.fullmatch(r"[A-Z][A-Z0-9_]*=", line) for line in lines)
    required = {
        "ASEC_PRODUCTION",
        "ASEC_DB_PATH",
        "API_HOST",
        "API_PORT",
        "API_RATE_LIMIT_HMAC_KEY",
        "API_TRUSTED_PROXY_CIDRS",
        "READYZ_EXPECT_DELIVERY",
        "PRIVACY_NOTICE_VERSION",
        "PRIVACY_NOTICE_FILE",
        "FCM_PROJECT_ID",
        "AUTH_SOURCE_RATE_WINDOW_SECONDS",
        "API_SOURCE_RATE_MAX_RECORDS",
        "ALERT_HEALTH_WINDOW_MINUTES",
        "ALERT_OLDEST_BUCKET_SECONDS",
        "ALERT_UNKNOWN_SENDER_COUNT",
        "ALERT_UNMAPPED_COUNT",
        "ALERT_SILENT_GROUP_MINUTES",
        "ALERT_DELIVERY_FAILURE_COUNT",
        "ALERT_EVENT_HOURS_START",
        "ALERT_EVENT_HOURS_END",
        "ALERT_TIME_ZONE",
        "NOTIFICATION_CLAIM_LEASE_SECONDS",
        "MODEL_SERVICE_MODE",
        "MODEL_SERVICE_HOST",
        "MODEL_SERVICE_PORT",
        "MODEL_SERVICE_API_KEY",
        "MODEL_SERVICE_PROMPT_VERSION",
        "MODEL_SERVICE_OLLAMA_URL",
        "MODEL_SERVICE_OLLAMA_MODEL",
        "MODEL_SERVICE_OLLAMA_NUM_CTX",
        "MODEL_SERVICE_OLLAMA_NUM_PREDICT",
        "MODEL_SERVICE_OLLAMA_KEEP_ALIVE",
        "MODEL_SERVICE_OLLAMA_TIMEOUT_SECONDS",
        "MODEL_SERVICE_FAKE_MODEL_ID",
        "MODEL_SERVICE_MAX_BODY_BYTES",
    }
    assert required <= {line.split("=", maxsplit=1)[0] for line in lines}
    assert "FCM_SERVICE_ACCOUNT_JSON=" in example


@pytest.mark.skipif(
    not (ROOT / "deploy/linux/asec-model.service").is_file(),
    reason="standalone service template is available only with the local AI sources",
)
def test_model_service_unit_is_stateless_hardened_and_not_public() -> None:
    unit = _read("deploy/linux/asec-model.service")
    assert "User=asec" in unit
    assert "Group=asec" in unit
    assert "EnvironmentFile=/etc/asec/asec.env" in unit
    assert "WorkingDirectory=/opt/asec" in unit
    assert "ExecStart=/opt/asec/.venv/bin/python -m model_service serve" in unit
    assert "Restart=on-failure" in unit
    assert "TimeoutStopSec=" in unit
    assert "NoNewPrivileges=true" in unit
    assert "ProtectSystem=strict" in unit
    assert "ProtectHome=true" in unit
    assert "PrivateTmp=true" in unit
    assert "ReadWritePaths" not in unit


def test_windows_tasks_cover_all_processes_with_restart_and_safe_preview() -> None:
    script = _read("deploy/windows/Register-AsecTasks.ps1")
    for command in ("serve-api", "deliver"):
        assert command in script
    assert "run-live" not in script
    assert "RestartCount" in script
    assert "RestartInterval" in script
    assert "SupportsShouldProcess" in script
    assert "EnvironmentFile" in script or "asec.env" in script


def test_caddy_example_uses_https_and_forwards_to_loopback_api() -> None:
    caddy = _read("deploy/Caddyfile.example")
    assert "https://" in caddy.lower()
    assert "reverse_proxy 127.0.0.1:8765" in caddy
    assert caddy.count("reverse_proxy ") == 1
    assert "127.0.0.1:8766" not in caddy
    assert "header_up X-Forwarded-For" in caddy
    assert 'Strict-Transport-Security "max-age=31536000"' in caddy


def test_operations_guide_covers_current_managed_operating_requirements() -> None:
    runbook = _read("docs/OPERATIONS.md").lower()
    for phrase in (
        "readiness",
        "restart",
        "recovery",
        "backup",
        "migration",
        "restore",
        "troubleshooting",
        "/readyz",
        "never",
        "deployment switch",
    ):
        assert phrase in runbook


def test_consolidated_docs_describe_dormant_ai_and_current_sandbox() -> None:
    deployment = _read("docs/DEPLOYMENT.md").lower()
    developer_tests = _read("docs/TESTING.md").lower()
    ai_doc = _read("docs/AI.md").lower()
    known_gaps = _read("docs/KNOWN_GAPS.md").lower()

    assert "ai stays dormant" in deployment
    assert "test-setup --root" in developer_tests
    assert "loopback binding and simulated delivery" in developer_tests
    assert "optional loopback sandbox" in developer_tests
    assert "it is dormant in the current active deployment" in ai_doc
    assert "stateless" in ai_doc
    assert "off-host cleanup is not implemented" in known_gaps
    assert "notification" in known_gaps
    assert "production hostname" in known_gaps


def test_cleanup_is_fail_closed_and_includes_consent_record() -> None:
    from backend.cleanup import FESTIVAL_TABLES, OFF_HOST_CLEANUP_IMPLEMENTED

    assert OFF_HOST_CLEANUP_IMPLEMENTED is False
    assert "consent_record" in FESTIVAL_TABLES


def test_ci_pins_every_action_to_a_full_sha() -> None:
    workflow = _read(".github/workflows/ci.yml")
    action_refs = re.findall(r"^\s*-?\s*uses:\s*([^\s#]+)", workflow, re.MULTILINE)
    assert action_refs
    assert all(re.search(r"@[0-9a-f]{40}$", reference) for reference in action_refs)


def test_ci_type_checks_the_tracked_backend_without_local_ai_sources() -> None:
    workflow = _read(".github/workflows/ci.yml")
    config = _read("pyproject.toml")
    assert re.search(r"(?m)^\s*- run: mypy backend\s*$", workflow)
    assert 'files = ["backend"]' in config


def test_ci_runs_app_checks_and_secret_scan_without_publishing_findings() -> None:
    workflow = _read(".github/workflows/ci.yml")
    assert "npm ci" in workflow
    assert "npm run typecheck" in workflow
    assert "npm run lint" in workflow
    assert "npm test -- --runInBand" in workflow
    assert "gitleaks/gitleaks-action@" in workflow
    assert "GITLEAKS_ENABLE_COMMENTS: false" in workflow
    assert "GITLEAKS_ENABLE_UPLOAD_ARTIFACT: false" in workflow
    assert "redact" in workflow.lower()


def test_ci_uses_the_isolated_android_profile_and_runs_both_browser_projects() -> None:
    workflow = _read(".github/workflows/ci.yml")
    assert re.findall(r"(?m)^    runs-on: (\S+)$", workflow) == ["ubuntu-24.04"] * 3
    assert "backend test-setup --root" in workflow
    assert "ASEC_ANDROID_CONFIG=" in workflow
    assert "assembleSyntheticDebug" in workflow
    assert "playwright install --with-deps chromium webkit" in workflow
    assert re.search(r"(?m)^\s*- working-directory: app/web\s*\n\s+run: npm test$", workflow)


def test_ci_provisions_the_android_toolchain_before_running_the_build() -> None:
    workflow = _read(".github/workflows/ci.yml")
    app_job = workflow.split("\n  app:\n")[1].split("\n  secret-scan:")[0]
    assert "actions/setup-java@" in app_job
    assert "java-version: '17'" in app_job
    assert "android-actions/setup-android@" in app_job
    packages = re.search(r"(?m)^\s+packages: (.+)$", app_job)
    assert packages is not None
    assert set(packages[1].split()) >= {
        "platform-tools",
        "platforms;android-37.0",
        "build-tools;37.0.0",
        "ndk;27.1.12297006",
        "cmake;3.22.1",
    }
    build = app_job.split("- name: Build Android synthetic debug APK\n")[1]
    assert re.search(
        r"(?m)^ {10}ASEC_ANDROID_CONFIG=.* bash \./gradlew assembleSyntheticDebug$", build
    )
    assert "if:" not in app_job
    assert "continue-on-error:" not in app_job

