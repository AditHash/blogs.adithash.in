"""Errors leave the API in one shape: {"error": {"code", "message", "details"}}.

The exception is a request body over the size limit, which FastAPI refuses in plain text.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException
from vercel.blob import BlobError

logger = logging.getLogger("app.errors")

HTTP_CODES = {404: "not_found", 405: "method_not_allowed", 413: "too_large"}


class ApiError(Exception):
    """An expected failure. `code` is for programs and `message` is for people."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ):
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message
        self.details = details or {}
        self.headers = headers

    def response(self) -> JSONResponse:
        error = {"code": self.code, "message": self.message, "details": self.details}
        return JSONResponse({"error": error}, self.status, headers=self.headers)


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    def api_error(_: Request, error: ApiError) -> JSONResponse:
        return error.response()

    @app.exception_handler(HTTPException)
    def http_error(_: Request, error: HTTPException) -> JSONResponse:
        code = HTTP_CODES.get(error.status_code, "request_failed")
        return ApiError(error.status_code, code, str(error.detail), headers=error.headers).response()

    @app.exception_handler(RequestValidationError)
    def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
        # Leave out the submitted values, which may be private.
        fields = [
            {"field": ".".join(str(part) for part in item["loc"][1:]), "message": item["msg"]}
            for item in error.errors()
        ]
        return ApiError(
            422, "invalid_request", "Some fields are not valid", {"fields": fields}
        ).response()

    @app.exception_handler(OperationalError)
    def database_unavailable(_: Request, error: OperationalError) -> JSONResponse:
        logger.error("database unavailable: %s", type(error.orig).__name__)
        return ApiError(
            503,
            "temporarily_unavailable",
            "The database is not responding. Try again shortly",
            headers={"Retry-After": "5"},
        ).response()

    @app.exception_handler(BlobError)
    def storage_unavailable(_: Request, error: BlobError) -> JSONResponse:
        logger.error("image storage failed: %s", type(error).__name__)
        return ApiError(
            503,
            "temporarily_unavailable",
            "Image storage is not responding. Try again shortly",
            headers={"Retry-After": "5"},
        ).response()
