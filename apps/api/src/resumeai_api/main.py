"""FastAPI application factory for ResumeAI API."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from resumeai_api.core.config import Settings, load_settings
from resumeai_api.routers.health import router as health_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved = settings if settings is not None else load_settings()

    app = FastAPI(
        title="ResumeAI API",
        version="0.1.0",
        description="Backend API for ResumeAI.",
    )
    app.state.settings = resolved

    origins = resolved.cors_origin_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials="*" not in origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router)
    return app
