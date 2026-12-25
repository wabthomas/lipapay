"""Vercel Python WSGI entrypoint for LIPAPay."""
from http import HTTPStatus
import json
import os
from pathlib import Path
import secrets
import tempfile
import threading

from server import App, PORTAL_ROUTES, ROOT, STATIC

_app = None
_init_lock = threading.Lock()


def get_app():
    global _app
    if _app is not None:
        return _app
    with _init_lock:
        if _app is not None:
            return _app
        online = os.environ.get("DATABASE_URL", "")
        staff_pin = os.environ.get("LIPA_STAFF_PIN") or f"{secrets.randbelow(10_000):04d}"
        admin_phone = os.environ.get("LIPA_ADMIN_PHONE", "+243990000001")
        admin_name = os.environ.get("LIPA_ADMIN_NAME", "Operations Admin")
        db_target = online or os.environ.get("LIPA_DB", str(Path(tempfile.gettempdir()) / "lipapay.db"))
        instance = App(
            db_target,
            demo=False,
            open_demo=False,
            staff_pin=staff_pin,
            admin_phone=admin_phone,
            admin_name=admin_name,
        )

        def refresh_once():
            try:
                instance.refresh_rate()
            except Exception:
                pass

        threading.Thread(target=refresh_once, daemon=True).start()
        _app = instance
        return _app


def _status_line(code):
    try:
        phrase = HTTPStatus(code).phrase
    except ValueError:
        phrase = "OK"
    return f"{code} {phrase}"


def _respond(start_response, status, data, ctype="application/json", head_only=False):
    headers = [
        ("Content-Type", f"{ctype}; charset=utf-8"),
        ("Content-Length", str(len(data))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
    ]
    start_response(_status_line(status), headers)
    return [b"" if head_only else data]


def _handle_api(lipa, method, path, environ, start_response):
    try:
        size = int(environ.get("CONTENT_LENGTH") or 0)
        max_size = {"/api/profile": 100_000, "/api/kyc": 700_000}.get(path, 10_000)
        if not 0 <= size <= max_size:
            return _respond(start_response, 413, b'{"error":"Request too large."}')
        raw = environ["wsgi.input"].read(size) if size > 0 else b""
        body = json.loads(raw or b"{}")
        if not isinstance(body, dict):
            raise ValueError
    except ValueError:
        return _respond(start_response, 400, b'{"error":"Invalid request."}')

    token = (environ.get("HTTP_AUTHORIZATION") or "").removeprefix("Bearer ")
    try:
        status, out = lipa.handle(method, path, body, token)
    except Exception as exc:
        print(f"API error on {method} {path}: {exc!r}", flush=True)
        status, out = 500, {"error": "Something went wrong."}
    return _respond(start_response, status, json.dumps(out).encode("utf-8"))


def app(environ, start_response):
    lipa = get_app()
    method = (environ.get("REQUEST_METHOD") or "GET").upper()
    path = (environ.get("PATH_INFO") or "/").split("?", 1)[0]

    if path == "/api/demo":
        return _respond(start_response, 404, b'{"error":"Not found."}')

    if path.startswith("/api/"):
        if method in ("GET", "POST"):
            return _handle_api(lipa, method, path, environ, start_response)
        return _respond(start_response, 405, b'{"error":"Method not allowed."}')

    if method not in ("GET", "HEAD"):
        return _respond(start_response, 405, b"Method not allowed", "text/plain")

    hit = STATIC.get(path)
    if not hit:
        return _respond(start_response, 404, b"Not found", "text/plain", head_only=method == "HEAD")

    body = (ROOT / "web" / hit[0]).read_bytes()
    if path in PORTAL_ROUTES:
        kind, title = PORTAL_ROUTES[path]
        body = body.replace(b"<title>LIPAPay Administrator</title>", b"<title>" + title + b"</title>", 1)
        body = body.replace(b"<head>", f'<head>\n<script>window.__PORTAL__="{kind}"</script>'.encode(), 1)
    if hit[0] in ("index.html", "admin.html") and not lipa.open_demo:
        body = body.replace(b"<head>", b"<head>\n<script>window.__LOCKED__=1</script>", 1)

    return _respond(start_response, 200, body, hit[1], head_only=method == "HEAD")
