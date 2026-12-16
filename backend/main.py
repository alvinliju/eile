"""Local development API. Run with synthetic dates only."""
from datetime import date
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, field_validator

from . import engine, experiment

app = FastAPI(title="Eile local experiments", docs_url=None, redoc_url=None)


def parse_day(value):
    if not isinstance(value, str) or date.fromisoformat(value).isoformat() != value:
        raise ValueError("Expected YYYY-MM-DD")
    return date.fromisoformat(value)


class Period(BaseModel, extra="forbid"):
    start: date
    end: date | None = None

    @field_validator("start", "end", mode="before")
    @classmethod
    def check_date(cls, value):
        return parse_day(value)


class History(BaseModel, extra="forbid"):
    as_of: date
    retention_days: Literal[0, 30, 90, 365]
    periods: list[Period]

    @field_validator("as_of", mode="before")
    @classmethod
    def check_today(cls, value):
        return parse_day(value)

    def retained(self):
        try:
            return engine.retained_periods(self.periods, self.as_of, self.retention_days)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error


@app.exception_handler(RequestValidationError)
async def invalid_request(request, error):
    # Avoid echoing submitted records in validation errors.
    return JSONResponse({"detail": "Invalid history or date format."}, status_code=422)


@app.post("/api/v1/forecast")
def forecast(history: History):
    return engine.forecast(history.retained(), history.as_of)


@app.post("/api/v1/backtest")
def backtest(history: History):
    return experiment.backtest(history.retained())
