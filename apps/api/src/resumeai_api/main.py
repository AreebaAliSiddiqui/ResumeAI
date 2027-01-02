"""FastAPI application factory for ResumeAI API."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from resumeai_api.core.config import Settings, load_settings
from resumeai_api.core.csrf import CsrfMiddleware
from resumeai_api.core.errors import add_error_handlers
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
from resumeai_api.routers.account import router as account_router
from resumeai_api.routers.admin import router as admin_router
from resumeai_api.routers.ai import router as ai_router
from resumeai_api.routers.applications import router as applications_router
from resumeai_api.routers.bullets import router as bullets_router
from resumeai_api.routers.extension import router as extension_router
from resumeai_api.routers.facts import router as facts_router
from resumeai_api.routers.feature_flags import router as feature_flags_router
from resumeai_api.routers.health import router as health_router
from resumeai_api.routers.jobs import router as jobs_router
from resumeai_api.routers.letters import router as letters_router
from resumeai_api.routers.metrics import MetricsCollector, MetricsMiddleware
from resumeai_api.routers.metrics import router as metrics_router
from resumeai_api.routers.notifications import router as notifications_router
from resumeai_api.routers.onboarding import router as onboarding_router
from resumeai_api.routers.resume_exports import router as resume_exports_router
from resumeai_api.routers.resumes import router as resumes_router
from resumeai_api.routers.resumes import templates_router
from resumeai_api.routers.share_links import router as share_links_router
from resumeai_api.routers.tailor import router as tailor_router
from resumeai_api.routers.tailor_runs import router as tailor_runs_router
from resumeai_api.routers.uploads import router as uploads_router
from resumeai_api.routers.version_tree import router as version_tree_router
from resumeai_api.services.health import check_database_engine, check_r2_endpoint, check_valkey
from resumeai_api.services.storage import create_storage_prefix_deleter


def create_app(
    settings: Settings | None = None,
    *,
    rate_limit_store: RateLimitStore | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved = settings if settings is not None else load_settings()

    configure_logging(level=resolved.log_level, environment=resolved.environment)
    init_sentry(resolved)

    engine = create_db_engine(resolved.database_url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title="ResumeAI API",
        version=resolved.release_version,
        description="Backend API for ResumeAI.",
        lifespan=lifespan,
    )
    app.state.settings = resolved
    app.state.db_engine = engine
    app.state.session_factory = create_session_factory(engine)
    app.state.db_check = check_database_engine
    app.state.valkey_check = check_valkey
    app.state.r2_check = check_r2_endpoint
    app.state.delete_storage_prefix = create_storage_prefix_deleter(resolved)
    metrics_collector = MetricsCollector()
    app.state.metrics = metrics_collector

    if rate_limit_store is not None:
        store: RateLimitStore = rate_limit_store
    elif resolved.environment in ("staging", "production"):
        store = RedisRateLimitStore(resolved.redis_url)
    else:
        store = InMemoryRateLimitStore()

    app.state.rate_limit_store = store

    origins = resolved.cors_origin_list
    # Starlette executes add_middleware in LIFO order (last added runs outermost).
    # Order from outer -> inner:
    # RequestId -> Metrics -> CORS -> RateLimit -> Csrf -> routes
    app.add_middleware(CsrfMiddleware)
    app.add_middleware(
        RateLimitMiddleware,
        store=store,
        config=RateLimitConfig(limit=resolved.rate_limit_requests_per_minute, window_seconds=60),
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials="*" not in origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(MetricsMiddleware, collector=metrics_collector)
    app.add_middleware(RequestIdMiddleware)

    add_error_handlers(app)

    app.include_router(health_router)
    app.include_router(metrics_router)
    app.include_router(feature_flags_router)
    app.include_router(account_router)
    app.include_router(ai_router)
    app.include_router(uploads_router)
    app.include_router(tailor_router)
    app.include_router(tailor_runs_router)
    app.include_router(resumes_router)
    app.include_router(version_tree_router)
    app.include_router(share_links_router)
    app.include_router(bullets_router)
    app.include_router(facts_router)
    app.include_router(letters_router)
    app.include_router(jobs_router)
    app.include_router(extension_router)
    app.include_router(applications_router)
    app.include_router(notifications_router)
    app.include_router(onboarding_router)
    app.include_router(admin_router)
    app.include_router(templates_router)
    app.include_router(resume_exports_router)
    return app
