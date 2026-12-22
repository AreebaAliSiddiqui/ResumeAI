"""Export the FastAPI OpenAPI schema to apps/api/openapi.json."""

import json
import os
from pathlib import Path

from resumeai_api.core.config import Settings
from resumeai_api.main import create_app


def export_openapi(output_path: Path) -> None:
    """Generate and write the OpenAPI JSON schema without requiring real secrets."""
    settings = Settings(
        environment="local",
        database_url=os.getenv("DATABASE_URL", "sqlite:///:memory:"),
    )
    app = create_app(settings)
    schema = app.openapi()
    output_path.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")


if __name__ == "__main__":
    target = Path(__file__).resolve().parent.parent / "openapi.json"
    export_openapi(target)
    print(f"Exported OpenAPI schema to {target}")
