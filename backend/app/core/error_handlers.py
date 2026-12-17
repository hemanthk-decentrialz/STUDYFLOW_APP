import logging
from typing import Any

from asyncpg import IntegrityConstraintViolationError  # type: ignore[import-untyped]
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy.exc import DBAPIError, IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.exc import TimeoutError as SQLAlchemyTimeoutError
from starlette.exceptions import HTTPException

from app.core.config import get_settings
from app.core.exceptions import ApiError
from app.schemas.api import ApiFailure

logger = logging.getLogger("studyflow.errors")
SERVICE_UNAVAILABLE = "Service is temporarily unavailable. Please try again shortly."

_FIELD_LABELS = {
    "email": "Email",
    "password": "Password",
    "name": "Name",
    "title": "Title",
    "content": "Note content",
    "description": "Description",
    "subject": "Course",
    "courseid": "Course",
    "goalid": "Goal",
    "time": "Study time",
    "scheduleddate": "Study date",
    "deadline": "Deadline",
    "durationminutes": "Duration",
    "progress": "Progress",
    "progressmin": "Minimum progress",
    "progressmax": "Maximum progress",
    "datefrom": "Start date",
    "dateto": "End date",
    "deadlinefrom": "Earliest deadline",
    "deadlineto": "Latest deadline",
    "page": "Page",
    "limit": "Items per page",
    "search": "Search",
    "sortby": "Sort order",
    "order": "Sort direction",
    "timezone": "Time zone",
    "timeformat": "Clock format",
    "weekstartson": "Week start",
    "focusminutes": "Focus duration",
    "shortbreakminutes": "Short break duration",
    "longbreakminutes": "Long break duration",
    "reminderleadminutes": "Reminder time",
    "mode": "Timer mode",
    "timeleft": "Time remaining",
    "priority": "Priority",
}


def validation_detail(error: dict[str, Any]) -> str:
    """Describe invalid input without returning parser messages, paths or submitted values."""
    location = error.get("loc") or ("",)
    field = str(location[-1]).replace("_", "").lower()
    kind = error["type"]
    context = error.get("ctx", {})
    if kind == "extra_forbidden":
        return "Some information was not recognised. Refresh the page and try again."
    if field in {"expectedversion", "expectedrevision"}:
        return "Refresh the page to get the latest changes before saving."
    if field.endswith("id"):
        message = "Choose a valid item from the list."
    elif field == "email":
        message = "Enter a valid email address."
    elif kind == "value_error" and isinstance(context.get("error"), ValueError):
        # Our schema validators provide safe, plain-language guidance.
        message = str(context["error"])
    elif kind == "missing":
        message = "Please complete this information."
    elif kind == "string_too_short":
        message = f"Enter at least {context['min_length']} characters."
    elif kind == "string_too_long":
        message = f"Use no more than {context['max_length']} characters."
    elif kind in {"greater_than", "greater_than_equal", "less_than", "less_than_equal"}:
        bound = {
            "greater_than": "gt",
            "greater_than_equal": "ge",
            "less_than": "lt",
            "less_than_equal": "le",
        }[kind]
        wording = {"gt": "greater than", "ge": "at least", "lt": "less than", "le": "no more than"}[
            bound
        ]
        message = f"Enter a number {wording} {context[bound]}."
    elif kind in {"int_type", "int_parsing", "int_from_float", "float_type", "float_parsing"}:
        message = "Enter a valid number."
    elif kind in {"bool_type", "bool_parsing", "literal_error", "enum"}:
        message = "Choose one of the available options."
    elif kind.startswith(("date", "time")) or field in {
        "time",
        "scheduleddate",
        "deadline",
        "datefrom",
        "dateto",
        "deadlinefrom",
        "deadlineto",
    }:
        message = "Choose a valid date or time."
    else:
        message = "Check this information and try again."
    label = _FIELD_LABELS.get(field)
    return f"{label}: {message}" if label else message


def failure(status: int, message: str, details: list[str] | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content=ApiFailure(error=message, details=details).model_dump(exclude_none=True),
        headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
        },
    )


async def api_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    logger.warning(
        "api_error method=%s path=%r status=%s",
        request.method,
        getattr(request.scope.get("route"), "path", "unmatched"),
        exc.status_code,
    )
    response = failure(exc.status_code, exc.message)
    if exc.status_code == 401:
        settings = get_settings()
        response.delete_cookie(
            settings.SESSION_COOKIE_NAME,
            path="/",
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite="lax",
        )
    return response


async def validation_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    logger.warning(
        "request_validation_failed method=%s path=%r",
        request.method,
        getattr(request.scope.get("route"), "path", "unmatched"),
    )
    details = list(dict.fromkeys(validation_detail(error) for error in exc.errors()))
    # Never log request bodies, invalid password input, or cookie values.
    return failure(422, "Please check the information you entered.", details)


async def http_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, HTTPException)
    logger.warning(
        "http_error method=%s path=%r status=%s",
        request.method,
        getattr(request.scope.get("route"), "path", "unmatched"),
        exc.status_code,
    )
    messages = {
        401: "Please log in to continue.",
        403: "You do not have permission to do that.",
        404: "The item you are looking for could not be found.",
        405: "This action is not available. Refresh the page and try again.",
        413: "Your entry is too large. Please shorten it and try again.",
    }
    response = failure(
        exc.status_code,
        SERVICE_UNAVAILABLE
        if exc.status_code >= 500
        else messages.get(exc.status_code, "We could not complete this action. Please try again."),
    )
    if exc.headers:
        response.headers.update(exc.headers)
    return response


async def integrity_error_handler(request: Request, exc: Exception) -> JSONResponse:
    original = exc.orig if isinstance(exc, IntegrityError) else exc
    state = getattr(original, "sqlstate", None)
    logger.warning(
        "integrity_conflict method=%s path=%r sqlstate=%s",
        request.method,
        getattr(request.scope.get("route"), "path", "unmatched"),
        state,
    )
    # get_db's transaction context has already rolled back before this handler runs.
    if state == "23505":
        return failure(
            409, "An item with these details already exists. Please check before adding it again."
        )
    if state == "23503":
        return failure(
            409, "A linked item is no longer available. Choose another item and try again."
        )
    return failure(409, "These changes could not be saved. Please check the details and try again.")


async def database_error_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "database_error method=%s path=%r kind=%s",
        request.method,
        getattr(request.scope.get("route"), "path", "unmatched"),
        type(exc).__name__,
    )
    return failure(503, SERVICE_UNAVAILABLE)


async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "unhandled_error method=%s path=%r",
        request.method,
        getattr(request.scope.get("route"), "path", "unmatched"),
        exc_info=(type(exc), exc, exc.__traceback__),
        extra={"request_id": request.scope.get("request_id", "-")},
    )
    response = failure(500, "Something went wrong. Please try again shortly.")
    response.headers["X-Request-ID"] = request.scope.get("request_id", "-")
    origin = request.headers.get("origin")
    if origin in get_settings().request_origins:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Vary"] = "Origin"
    return response


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, api_error_handler)
    app.add_exception_handler(RequestValidationError, validation_handler)
    app.add_exception_handler(HTTPException, http_error_handler)
    app.add_exception_handler(IntegrityError, integrity_error_handler)
    app.add_exception_handler(IntegrityConstraintViolationError, integrity_error_handler)
    for error_type in (OperationalError, SQLAlchemyTimeoutError, ConnectionError, TimeoutError):
        app.add_exception_handler(error_type, database_error_handler)
    for unhandled_type in (
        DBAPIError,
        SQLAlchemyError,
        ValidationError,
        ResponseValidationError,
        Exception,
    ):
        app.add_exception_handler(unhandled_type, unhandled_error_handler)
