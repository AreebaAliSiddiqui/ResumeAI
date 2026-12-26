"""Client for Gotenberg, the service that prints HTML with headless Chromium."""

from typing import Any

import httpx

from resumeai_worker.settings import WorkerSettings

CSS_PX_PER_MM = 96 / 25.4
MM_PER_INCH = 25.4
FONTS_READY = "document.fonts.status === 'loaded'"


class RenderError(Exception):
    """Raised with a message that is safe to show to the user."""


def _post(
    settings: WorkerSettings, route: str, html: str, form: dict[str, str], client: httpx.Client
) -> bytes:
    try:
        response = client.post(
            f"{settings.gotenberg_url.rstrip('/')}/forms/chromium/{route}",
            data=form,
            files={"files": ("index.html", html.encode("utf-8"), "text/html")},
        )
        response.raise_for_status()
    except httpx.TimeoutException as exc:
        raise RenderError("Creating the file took too long. Please try again.") from exc
    except httpx.HTTPError as exc:
        raise RenderError("The export service is busy. Please try again in a minute.") from exc
    return response.content


def html_to_pdf(
    settings: WorkerSettings, html: str, style: dict[str, Any], client: httpx.Client
) -> bytes:
    margin = str(round(float(style["margin_mm"]) / MM_PER_INCH, 4))
    form = {
        "paperWidth": str(round(float(style["page_width_mm"]) / MM_PER_INCH, 4)),
        "paperHeight": str(round(float(style["page_height_mm"]) / MM_PER_INCH, 4)),
        "marginTop": margin,
        "marginBottom": margin,
        "marginLeft": margin,
        "marginRight": margin,
        "preferCssPageSize": "true",
        "printBackground": "true",
        "generateDocumentOutline": "false",
        "waitForExpression": FONTS_READY,
    }
    return _post(settings, "convert/html", html, form, client)


def html_to_thumbnail(
    settings: WorkerSettings, html: str, style: dict[str, Any], client: httpx.Client
) -> bytes:
    """Capture the first page as a PNG."""
    form = {
        "width": str(round(float(style["page_width_mm"]) * CSS_PX_PER_MM)),
        "height": str(round(float(style["page_height_mm"]) * CSS_PX_PER_MM)),
        "clip": "true",
        "format": "png",
        "waitForExpression": FONTS_READY,
    }
    return _post(settings, "screenshot/html", html, form, client)
