"""Structured error types for resume import failures."""


class ResumeImportError(Exception):
    """User-facing error raised when a resume upload cannot be parsed."""

    def __init__(
        self,
        message: str,
        *,
        code: str = "import_error",
        status_code: int = 400,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
