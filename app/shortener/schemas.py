from datetime import datetime

from pydantic import BaseModel, HttpUrl


class ShortenRequest(BaseModel):
    url: HttpUrl


class ShortenResponse(BaseModel):
    code: str
    short_url: str
    target_url: str


class LinkStats(BaseModel):
    code: str
    target_url: str
    clicks: int
    created_at: datetime
