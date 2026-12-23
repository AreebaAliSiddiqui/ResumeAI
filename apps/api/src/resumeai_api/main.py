"""FastAPI application factory for ResumeAI API."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from resumeai_api.core.config import Settings, load_settings
from resumeai_api.core.csrf import CsrfMiddleware
from resumeai_api.core.logging import RequestIdMiddleware, configure_logging
from resumeai_api.core.observability import init_sentry
from resumeai_api.core.rate_limit import (
    InMemoryRateLimitStore,
    RateLimitConfig,
    RateLimitMiddleware,
    RateLimitStore,
    RedisRateLimitStore,
)
from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.routers.feature_flags import router as feature_flags_router
from resumeai_api.routers.health import router as health_router
from resumeai_api.services.health import check_database, check_valkey


def create_app(
    settings: Settings | None = None,
    *,
    rate_limit_store: RateLimitStore | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved = settings if settings is not None else load_settings()

    configure_logging(level=resolved.log_level, environment=resolved.environment)
    init_sentry(resolved)

    app = FastAPI(
        title="ResumeAI API",
        version=resolved.release_version,
        description="Backend API for ResumeAI.",
    )
    app.state.settings = resolved
    engine = create_db_engine(resolved.database_url)
    app.state.db_engine = engine
    app.state.session_factory = create_session_factory(engine)
    app.state.db_check = check_database
    app.state.valkey_check = check_valkey

    if rate_limit_store is not None:
        store: RateLimitStore = rate_limit_store
    elif resolved.environment in ("staging", "production"):
        store = RedisRateLimitStore(resolved.redis_url)
    else:
        store = InMemoryRateLimitStore()

    origins = resolved.cors_origin_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials="*" not in origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(
        RateLimitMiddleware,
        store=store,
        config=RateLimitConfig(limit=resolved.rate_limit_requests_per_minute, window_seconds=60),
    )
    app.add_middleware(CsrfMiddleware)
    app.add_middleware(RequestIdMiddleware)

    app.include_router(health_router)
    app.include_router(feature_flags_router)
    return app
