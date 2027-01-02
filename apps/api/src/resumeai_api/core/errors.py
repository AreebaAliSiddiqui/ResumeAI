"""Answers for errors that no route expects."""

import logging

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError

logger = logging.getLogger("resumeai_api.errors")


def _invalid_value(request: Request, exc: Exception) -> JSONResponse:
    # The error itself quotes the value, which can be personal.
    cause = type(exc.orig).__name__ if isinstance(exc, DataError) else type(exc).__name__
    logger.warning("%s refused a value that cannot be saved: %s", request.method, cause)
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": "The request has a character or a value that cannot be saved. "
            "Remove it and try again."
        },
    )


def add_error_handlers(app: FastAPI) -> None:
    """PostgreSQL refuses some values that pass validation, such as text with a null character."""
    app.add_exception_handler(DataError, _invalid_value)
