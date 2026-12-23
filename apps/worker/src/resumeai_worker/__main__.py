"""Worker process entrypoint serving /healthz and /readyz alongside arq."""

import logging
import signal
import threading

from resumeai_worker.health import start_background_health_server
from resumeai_worker.logging import configure_worker_logging
from resumeai_worker.observability import init_worker_sentry
from resumeai_worker.settings import WorkerSettings


def main(stop_event: threading.Event | None = None) -> None:
    """Initialise logging, Sentry, and the health server, then block until stopped."""
    settings = WorkerSettings()
    configure_worker_logging(level=settings.log_level, environment=settings.environment)
    init_worker_sentry(settings)

    server = start_background_health_server(settings)
    logger = logging.getLogger("resumeai_worker")
    logger.info("Worker health server listening on port %d", server.server_address[1])

    resolved_stop = stop_event if stop_event is not None else threading.Event()

    if stop_event is None:

        def _handle_signal(_signum: int, _frame: object) -> None:
            resolved_stop.set()

        signal.signal(signal.SIGINT, _handle_signal)
        signal.signal(signal.SIGTERM, _handle_signal)

    try:
        resolved_stop.wait()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
