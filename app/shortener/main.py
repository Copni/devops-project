import asyncio
import logging
import random
import secrets
import string
import time
import uuid
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Path, Request, status
from fastapi.responses import JSONResponse, RedirectResponse
from prometheus_fastapi_instrumentator import Instrumentator
from sqlalchemy import select, text, update
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from . import __version__
from .config import get_settings
from .db import Base, Link, engine, get_session
from .logging_config import configure_logging
from .metrics import LINKS_CREATED, REDIRECTS
from .schemas import LinkStats, ShortenRequest, ShortenResponse

settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger("shortener")

ALPHABET = string.ascii_letters + string.digits
CODE_PATTERN = r"^[A-Za-z0-9]{4,16}$"
MAX_CODE_ATTEMPTS = 5

SessionDep = Annotated[Session, Depends(get_session)]
CodeParam = Annotated[str, Path(pattern=CODE_PATTERN)]


def init_db(retries: int = 10, delay: float = 2.0) -> None:
    """Create tables, waiting for the database to accept connections."""
    for attempt in range(1, retries + 1):
        try:
            Base.metadata.create_all(engine)
            logger.info("database ready", extra={"attempt": attempt})
            return
        except OperationalError:
            logger.warning("database not ready, retrying", extra={"attempt": attempt})
            time.sleep(delay)
    raise RuntimeError("database unreachable after retries")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    logger.info("service started", extra={"version": settings.app_version})
    yield
    logger.info("service stopping")


app = FastAPI(title="URL Shortener", version=__version__, lifespan=lifespan)


OPS_PATHS = ("/health", "/ready", "/metrics")


# Registered before log_requests, so it runs inside it: injected faults are
# logged and counted in the metrics like real ones.
@app.middleware("http")
async def inject_faults(request: Request, call_next):
    if request.url.path in OPS_PATHS:
        return await call_next(request)
    if settings.fault_delay_max_seconds > 0:
        await asyncio.sleep(random.uniform(0, settings.fault_delay_max_seconds))  # noqa: S311
    if settings.fault_error_ratio > 0 and random.random() < settings.fault_error_ratio:  # noqa: S311
        logger.warning("injected fault", extra={"path": request.url.path})
        return JSONResponse({"detail": "injected fault"}, status_code=500)
    return await call_next(request)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    request_id = request.headers.get("x-request-id", uuid.uuid4().hex)
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        logger.exception(
            "unhandled error",
            extra={"request_id": request_id, "method": request.method, "path": request.url.path},
        )
        response = JSONResponse({"detail": "internal error"}, status_code=500)
    duration_ms = round((time.perf_counter() - start) * 1000, 2)
    response.headers["x-request-id"] = request_id
    if request.url.path not in OPS_PATHS:
        logger.info(
            "request",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": duration_ms,
            },
        )
    return response


# --- Operational endpoints (registered before the /{code} catch-all) ---


@app.get("/health", tags=["ops"])
def health():
    """Liveness: the process is up. Does not depend on the database."""
    return {"status": "ok", "version": settings.app_version}


@app.get("/ready", tags=["ops"])
def ready(session: SessionDep):
    """Readiness: the service can reach its database."""
    try:
        session.execute(text("SELECT 1"))
    except OperationalError as exc:
        logger.error("readiness check failed: database unreachable")
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "database unreachable") from exc
    return {"status": "ready"}


Instrumentator(excluded_handlers=["/metrics", "/health", "/ready"]).instrument(app).expose(
    app, include_in_schema=False
)


# --- API ---


def _generate_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(settings.code_length))


@app.post(
    "/api/shorten",
    response_model=ShortenResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["links"],
)
def shorten(payload: ShortenRequest, session: SessionDep):
    target = str(payload.url)
    for _ in range(MAX_CODE_ATTEMPTS):
        link = Link(code=_generate_code(), target_url=target)
        session.add(link)
        try:
            session.commit()
        except IntegrityError:  # code collision: try another one
            session.rollback()
            continue
        LINKS_CREATED.inc()
        logger.info("link created", extra={"code": link.code, "target_url": target})
        return ShortenResponse(
            code=link.code,
            short_url=f"{settings.base_url.rstrip('/')}/{link.code}",
            target_url=target,
        )
    logger.error("could not generate a unique code")
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "could not generate a unique code")


@app.get("/api/links/{code}", response_model=LinkStats, tags=["links"])
def link_stats(code: CodeParam, session: SessionDep):
    link = session.scalar(select(Link).where(Link.code == code))
    if link is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "link not found")
    return LinkStats.model_validate(link, from_attributes=True)


@app.get("/{code}", tags=["links"])
def redirect(code: CodeParam, session: SessionDep):
    target = session.scalar(
        update(Link)
        .where(Link.code == code)
        .values(clicks=Link.clicks + 1)
        .returning(Link.target_url)
    )
    if target is None:
        REDIRECTS.labels(result="not_found").inc()
        raise HTTPException(status.HTTP_404_NOT_FOUND, "link not found")
    session.commit()
    REDIRECTS.labels(result="found").inc()
    # 302 rather than 301: browsers do not cache it, so every click is counted.
    return RedirectResponse(target, status_code=status.HTTP_302_FOUND)
