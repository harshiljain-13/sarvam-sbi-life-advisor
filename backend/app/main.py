import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from . import models
from .config import get_settings
from .db import Base, SessionLocal, engine
from .routers import customer, staff

log = logging.getLogger("backend")


def init_db() -> None:
    """Create tables if missing (dev and tests). Deployed databases use `alembic upgrade head`."""
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        for stmt in models.AUDIT_TRIGGERS.get(engine.dialect.name, []):
            conn.execute(text(stmt))


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    if get_settings().seed_on_start:
        from .seed import seed_if_empty

        with SessionLocal() as db:
            if seed_if_empty(db):
                log.info("Seeded demo data")
    yield


app = FastAPI(
    title="Disha advisor backend",
    version="0.1.0",
    description="Customer API for the Disha chatbot and staff API for the underwriting portal. Synthetic data only.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(customer.router)
app.include_router(staff.router)


@app.get("/health", tags=["meta"])
def health():
    return {"ok": True}
