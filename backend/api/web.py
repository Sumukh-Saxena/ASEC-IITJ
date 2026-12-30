"""Same-origin browser session and application shell."""

from __future__ import annotations

import json
import re
import secrets
from base64 import urlsafe_b64encode
from hashlib import sha256
from html import escape
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request as UrlRequest
from urllib.request import urlopen

from fastapi import FastAPI, Request, Response
from fastapi.responses import FileResponse, RedirectResponse

from backend.api.errors import ApiError
from backend.auth import browser_binding

SESSION_COOKIE = "__Host-asec-session"
GOOGLE_STATE_COOKIE = "__Host-asec-google"
GOOGLE_CALLBACK = "/app/auth/google/callback"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
SHELL_POLICY = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; font-src 'self'; connect-src 'self' "
    "https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com; "
    "manifest-src 'self'; worker-src 'self'; base-uri 'none'; "
    "frame-ancestors 'none'; form-action 'self'"
)
BUILD_ASSET = re.compile(r"assets/(?:app-[A-Z0-9]+\.(?:js|css)|shell-[a-f0-9]{16}\.html)")


def browser_base_url(request: Request) -> str | None:
    state = request.app.state
    return state.config.get("ASEC_WEB_PUBLIC_URL") or state.fest_settings.public_base_url


def configured_origin(request: Request) -> str | None:
    base = browser_base_url(request)
    if not base:
        return None
    url = urlsplit(base)
    return f"https://{url.netloc}" if url.scheme == "https" else None


def browser_session(request: Request) -> str | None:
    if not request.app.state.web_enabled or not configured_origin(request):
        return None
    return request.cookies.get(SESSION_COOKIE)


def session_binding(token: str) -> str:
    return browser_binding(sha256(token.encode()).hexdigest())


def guard_browser_session(request: Request) -> None:
    # Explicit native credentials never inherit or mutate a browser session.
    if "authorization" in request.headers or not (token := browser_session(request)):
        return
    binding = request.headers.get("x-asec-session")
    if binding is not None and binding != session_binding(token):
        raise ApiError("UNAUTHENTICATED")
    if request.method not in SAFE_METHODS:
        if request.headers.get("origin") != configured_origin(request):
            raise ApiError("FORBIDDEN")
        if (
            request.url.path not in {"/auth/discord/confirm", "/app/auth/discord/confirm"}
            and request.headers.get("x-asec-web") != "1"
        ):
            raise ApiError("FORBIDDEN")


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, secure=True, httponly=True, samesite="lax")


def google_config(request: Request) -> tuple[str, str, str, str]:
    config = request.app.state.config
    client_id = config.get("ASEC_WEB_GOOGLE_CLIENT_ID")
    client_secret = config.get("ASEC_WEB_GOOGLE_CLIENT_SECRET")
    api_key = config.get("ASEC_WEB_FIREBASE_API_KEY")
    base = browser_base_url(request)
    if (
        not request.app.state.web_enabled
        or not client_id or not client_secret or not api_key or not base
    ):
        raise ApiError("INTERNAL_ERROR")
    return client_id, client_secret, api_key, base.rstrip("/") + GOOGLE_CALLBACK


def require_web_origin(request: Request) -> None:
    if (
        not configured_origin(request)
        or request.headers.get("origin") != configured_origin(request)
        or request.headers.get("x-asec-web") != "1"
    ):
        raise ApiError("FORBIDDEN")


def google_start(request: Request, response: Response) -> dict[str, str]:
    require_web_origin(request)
    client_id, _, _, redirect = google_config(request)
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = urlsafe_b64encode(sha256(verifier.encode()).digest()).decode().rstrip("=")
    response.set_cookie(
        GOOGLE_STATE_COOKIE, f"{state}.{verifier}", max_age=600,
        secure=True, httponly=True, samesite="lax",
    )
    query = urlencode({
        "client_id": client_id, "response_type": "code", "scope": "openid email profile",
        "redirect_uri": redirect, "state": state, "code_challenge": challenge,
        "code_challenge_method": "S256", "prompt": "select_account",
    })
    return {"authorize_url": f"https://accounts.google.com/o/oauth2/v2/auth?{query}"}


def google_verifier(request: Request, state: str | None) -> str | None:
    actual, _, verifier = request.cookies.get(GOOGLE_STATE_COOKIE, "").partition(".")
    if state and state.isascii() and verifier and secrets.compare_digest(state, actual):
        return verifier
    return None


def google_result(request: Request, result: str, token: str | None = None) -> Response:
    base = browser_base_url(request) or ""
    response = RedirectResponse(f"{base.rstrip('/')}/app/?login={result}", status_code=303)
    response.delete_cookie(GOOGLE_STATE_COOKIE, secure=True, httponly=True, samesite="lax")
    if token:
        response.set_cookie(
            SESSION_COOKIE, token, max_age=request.app.state.auth_settings.session_lifetime_seconds,
            secure=True, httponly=True, samesite="lax",
        )
    return response


def exchange_google_code(
    code: str, verifier: str, client_id: str, client_secret: str, api_key: str, redirect: str,
) -> str:
    google = UrlRequest("https://oauth2.googleapis.com/token", data=urlencode({
        "code": code, "code_verifier": verifier, "client_id": client_id,
        "client_secret": client_secret, "redirect_uri": redirect,
        "grant_type": "authorization_code",
    }).encode())
    try:
        with urlopen(google, timeout=8) as response:
            google_id_token = json.load(response)["id_token"]
        firebase = UrlRequest(
            "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?"
            + urlencode({"key": api_key}),
            data=json.dumps({
                "requestUri": redirect,
                "postBody": urlencode({"id_token": google_id_token, "providerId": "google.com"}),
                "returnSecureToken": True,
            }).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urlopen(firebase, timeout=8) as response:
            token = json.load(response)["idToken"]
        if not isinstance(token, str) or not token:
            raise ValueError("missing ID token")
    except (OSError, URLError, ValueError, KeyError, TypeError) as error:
        raise ApiError("UNAUTHENTICATED") from error
    return token


def register_web(app: FastAPI, dist: Path) -> None:
    root = dist.resolve()

    def firebase_web() -> dict[str, str] | None:
        config = app.state.config
        values = {
            "apiKey": config.get("ASEC_WEB_FIREBASE_API_KEY"),
            "appId": config.get("ASEC_WEB_FIREBASE_APP_ID"),
            "messagingSenderId": config.get("ASEC_WEB_FIREBASE_SENDER_ID"),
            "projectId": app.state.fest_settings.firebase_project_id,
            "vapidKey": config.get("ASEC_WEB_FIREBASE_VAPID_KEY"),
        }
        if any(not value for value in values.values()):
            return None
        return {key: value for key, value in values.items() if isinstance(value, str)}

    @app.get("/app/runtime.json", include_in_schema=False)
    def web_runtime() -> dict[str, object]:
        return {"firebase": firebase_web()}

    @app.get("/app/push-config.js", include_in_schema=False)
    def web_push_config() -> Response:
        config = json.dumps(firebase_web(), ensure_ascii=True)
        return Response(f"self.ASEC_FIREBASE = {config};", media_type="text/javascript")

    @app.get("/app", include_in_schema=False)
    def redirect_to_app() -> Response:
        return RedirectResponse("/app/", status_code=308)

    @app.get("/app/{asset_path:path}", include_in_schema=False)
    @app.head("/app/{asset_path:path}", include_in_schema=False)
    def web_asset(asset_path: str, request: Request) -> Response:
        if asset_path == "auth" or asset_path.startswith("auth/"):
            raise ApiError("NOT_FOUND")
        if asset_path.startswith("assets/") and not BUILD_ASSET.fullmatch(asset_path):
            raise ApiError("NOT_FOUND")
        path = (root / asset_path).resolve()
        if not path.is_relative_to(root):
            raise ApiError("NOT_FOUND")
        if asset_path == "index.html":
            path = root / "index.html"
        elif not (
            asset_path.startswith("assets/")
            or asset_path in {"manifest.webmanifest", "sw.js", "icon-192.png", "icon-512.png"}
        ):
            if "." in asset_path or not asset_path.isascii():
                raise ApiError("NOT_FOUND")
            path = root / "index.html"
        if not path.is_file():
            raise ApiError("NOT_FOUND")
        headers = {"Content-Security-Policy": SHELL_POLICY}
        if path.suffix == ".html":
            base = browser_base_url(request) or ""
            prefix = escape(urlsplit(base).path.rstrip("/") + "/app/", quote=True)
            shell = path.read_bytes().replace(b"__ASEC_ROOT__", prefix.encode())
            if path.parent == root / "assets":
                request.state.web_asset_cache = "public, max-age=31536000, immutable"
            return Response(shell, headers=headers, media_type="text/html")
        if path.parent == root / "assets":
            request.state.web_asset_cache = "public, max-age=31536000, immutable"
        media_type = {
            ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
            ".webmanifest": "application/manifest+json",
        }.get(path.suffix)
        return FileResponse(path, headers=headers, media_type=media_type)
