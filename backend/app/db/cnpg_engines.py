d"""
CloudNativePG Read/Write PgBouncer Async Engine Factory
=======================================================
Provides PgBouncer transaction-mode-safe SQLAlchemy asyncpg engines for the
`beeyield-pg` CloudNativePG cluster:

- RW Pooler (`beeyield-pg-pooler-rw.beeyield-ai.svc:5432`): telemetry writes,
  comb-photo inserts, and active-learning ground-truth verification.
- RO Pooler (`beeyield-pg-pooler-ro.beeyield-ai.svc:5432`): read-only
  `date_bin` timeline and analytics queries routed to streaming replicas.
- Direct Primary (`beeyield-pg-rw.beeyield-ai.svc:5432`): Alembic DDL
  migrations so advisory locks stay pinned to a single backend session.

Prepared statement caching (`statement_cache_size=0`) is explicitly disabled on
PgBouncer pooler connections because transaction-mode pooling switches backend
connections between transactions.
"""

from __future__ import annotations

from typing import Any, Dict, Optional

from app.core.config import settings

_rw_engine: Any = None
_ro_engine: Any = None
_migration_engine: Any = None


def _normalize_asyncpg_dsn(raw_dsn: str) -> str:
    dsn = raw_dsn.strip()
    if dsn.startswith("postgresql://"):
        return "postgresql+asyncpg://" + dsn[len("postgresql://") :]
    if dsn.startswith("postgres://"):
        return "postgresql+asyncpg://" + dsn[len("postgres://") :]
    return dsn


def build_pgbouncer_connect_args(use_transaction_pooler: bool = True) -> Dict[str, Any]:
    """Return asyncpg connect_args safe for CNPG PgBouncer transaction-mode poolers."""
    if use_transaction_pooler:
        return {"statement_cache_size": 0}
    return {}


def _create_engine(dsn: str, *, use_transaction_pooler: bool, pool_size: int, max_overflow: int) -> Any:
    from sqlalchemy.ext.asyncio import create_async_engine

    return create_async_engine(
        _normalize_asyncpg_dsn(dsn),
        pool_pre_ping=True,
        pool_size=pool_size,
        max_overflow=max_overflow,
        connect_args=build_pgbouncer_connect_args(use_transaction_pooler=use_transaction_pooler),
    )


def get_rw_engine() -> Optional[Any]:
    """Return the lazy-initialized RW PgBouncer async engine (`statement_cache_size=0`)."""
    global _rw_engine
    if _rw_engine is not None:
        return _rw_engine
    dsn = settings.POSTGRES_RW_DSN or settings.POSTGRES_URL
    if not dsn:
        return None
    _rw_engine = _create_engine(dsn, use_transaction_pooler=True, pool_size=10, max_overflow=20)
    return _rw_engine


def get_ro_engine() -> Optional[Any]:
    """Return the lazy-initialized RO PgBouncer async engine (falls back to RW if RO unset)."""
    global _ro_engine
    if _ro_engine is not None:
        return _ro_engine
    dsn = settings.POSTGRES_RO_DSN or settings.POSTGRES_RW_DSN or settings.POSTGRES_URL
    if not dsn:
        return None
    _ro_engine = _create_engine(dsn, use_transaction_pooler=True, pool_size=15, max_overflow=25)
    return _ro_engine


def get_migration_engine() -> Optional[Any]:
    """Return a direct primary engine (`beeyield-pg-rw`) for Alembic DDL advisory locks."""
    global _migration_engine
    if _migration_engine is not None:
        return _migration_engine
    dsn = settings.POSTGRES_DIRECT_MIGRATION_DSN or settings.POSTGRES_URL or settings.POSTGRES_RW_DSN
    if not dsn:
        return None
    _migration_engine = _create_engine(dsn, use_transaction_pooler=False, pool_size=2, max_overflow=2)
    return _migration_engine


async def dispose_cnpg_engines() -> None:
    """Gracefully dispose all initialized async engines on FastAPI shutdown."""
    global _rw_engine, _ro_engine, _migration_engine
    for engine in (_rw_engine, _ro_engine, _migration_engine):
        if engine is not None:
            await engine.dispose()
    _rw_engine = None
    _ro_engine = None
    _migration_engine = None
