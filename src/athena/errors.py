"""The one error shape: `{error, reason}` with an HTTP status."""

from __future__ import annotations

from starlette.responses import JSONResponse

from athena.codes import Said, sentence
from athena.contracts import ErrorBody, ErrorWord, Phrase

STATUS: dict[ErrorWord, int] = {
    "bad_request": 400,
    "unknown_ref": 404,
    "space_busy": 409,
    "unauthorized": 401,
    "engine_unavailable": 503,
    "space_closed": 409,  # the project is closed: nothing new starts in it (projects.md)
    "switch_held": 409,  # ADR 0055: the new engine has not passed a replay in a project that asks for one
    "not_signed": 403,  # ADR NEXT-in: this project has no signature to read it
    "not_built": 501,  # ADR 0080: a route the contract names before its track builds it
}


class ApiError(Exception):
    """A refusal in plain words. Said with `said()`, or in one of the registry's sentences word for word,
    it carries its code beside the words (`reason_code`), for the window to word (arabic.md, Decisions)."""

    def __init__(self, error: ErrorWord, reason: str | Said, status: int | None = None) -> None:
        text, code = (reason.text, reason.code) if isinstance(reason, Said) else (reason, sentence(reason))
        super().__init__(f"{error}: {text}")
        self.error: ErrorWord = error
        self.reason = text
        self.code: Phrase | None = code
        self.status = status if status is not None else STATUS[error]

    def body(self) -> ErrorBody:
        """The answer's body: the word, the reason, and its code when it has one."""
        body: ErrorBody = {"error": self.error, "reason": self.reason}
        if self.code is not None:
            body["reason_code"] = self.code
        return body

    def response(self) -> JSONResponse:
        return JSONResponse(self.body(), status_code=self.status)
