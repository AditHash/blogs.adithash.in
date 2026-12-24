"""Request logging and response headers that apply to every endpoint."""

import json
import logging
import time
import uuid

from fastapi import FastAPI, Request

from app.errors import ApiError

logger = logging.getLogger("app.requests")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=63072000",
}
# The API returns data, never pages, so nothing in a response may load or run.
API_CSP = "default-src 'none'; frame-ancestors 'none'"
DOCS_PATHS = ("/docs", "/redoc")
EXTRA_FIELDS = ("request_id", "method", "path", "status", "duration_ms")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        entry |= {key: getattr(record, key) for key in EXTRA_FIELDS if hasattr(record, key)}
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry)


def configure_logging() -> None:
    root = logging.getLogger("app")
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonFormatter())
        root.addHandler(handler)
        root.setLevel(logging.INFO)
        root.propagate = False


def add_request_middleware(app: FastAPI) -> None:
    @app.middleware("http")
    async def observe(request: Request, call_next):
        request_id, started = str(uuid.uuid4()), time.perf_counter()
        # The path only. Query strings can hold sign-in codes and search terms.
        details = {"request_id": request_id, "method": request.method, "path": request.url.path}
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("request crashed", extra=details)
            response = ApiError(
                500, "internal_error", "Something went wrong", {"request_id": request_id}
            ).response()

        response.headers.update(SECURITY_HEADERS)
        response.headers["X-Request-ID"] = request_id
        if request.url.path not in DOCS_PATHS:
            response.headers["Content-Security-Policy"] = API_CSP
        # The website caches published pages itself and knows when to drop them.
        response.headers.setdefault("Cache-Control", "no-store")

        duration = round((time.perf_counter() - started) * 1000)
        logger.info(
            "request", extra=details | {"status": response.status_code, "duration_ms": duration}
        )
        return response
