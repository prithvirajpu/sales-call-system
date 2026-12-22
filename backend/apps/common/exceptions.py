"""Shared domain exceptions and DRF exception handler for consistent JSON errors."""

from __future__ import annotations

from http import HTTPStatus
from typing import Any

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler


class AppError(Exception):
    """Base application exception rendered as a structured JSON error response."""

    status_code: int = status.HTTP_400_BAD_REQUEST
    default_code: str = "application_error"

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code or self.default_code
        if status_code is not None:
            self.status_code = status_code
        self.details = details


class ValidationAppError(AppError):
    """Raised when domain-level input validation fails."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "validation_error"


class NotFoundError(AppError):
    """Raised when a requested domain entity does not exist."""

    status_code = status.HTTP_404_NOT_FOUND
    default_code = "not_found"


class ConflictError(AppError):
    """Raised when an operation conflicts with existing domain state."""

    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"


def _status_code_slug(status_code: int) -> str:
    try:
        return HTTPStatus(status_code).name.lower()
    except ValueError:
        return "error"


def _build_error_payload(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details,
        }
    }


def _extract_error_code(exc: Exception, response: Response) -> str:
    default_code = getattr(exc, "default_code", None)
    if isinstance(default_code, str) and default_code:
        return default_code
    return _status_code_slug(response.status_code)


def _extract_message_and_details(data: Any, status_code: int) -> tuple[str, Any]:
    if isinstance(data, dict):
        if "detail" in data and len(data) == 1:
            detail = data["detail"]
            return str(detail), None
        return "Validation failed." if status_code == 400 else _status_code_slug(status_code).replace("_", " ").capitalize() + ".", data
    if isinstance(data, list):
        message = str(data[0]) if len(data) == 1 else "Request failed."
        return message, data
    return str(data), None


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """Wrap DRF and AppError exceptions in a consistent JSON error envelope.

    Response format::

        {
            "error": {
                "code": "<machine-readable-code>",
                "message": "<human-readable summary>",
                "details": <optional field-level errors or null>
            }
        }
    """
    if isinstance(exc, AppError):
        return Response(
            _build_error_payload(exc.code, exc.message, exc.details),
            status=exc.status_code,
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    code = _extract_error_code(exc, response)
    message, details = _extract_message_and_details(response.data, response.status_code)
    response.data = _build_error_payload(code, message, details)
    return response
