"""Worker process entrypoint serving /healthz and /readyz alongside arq."""

import logging
import signal
import threading

from resumeai_worker.cleanup import run_cleanup_loop
from resumeai_worker.export import run_export_loop
from resumeai_worker.health import start_background_health_server
from resumeai_worker.logging import configure_worker_logging
from resumeai_worker.observability import init_worker_sentry
from resumeai_worker.reminders import run_reminder_loop
from resumeai_worker.resume_export import run_resume_export_loop
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.tailor import run_tailor_loop
from resumeai_worker.tailor_run import run_tailor_run_loop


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

    export_thread = threading.Thread(
        target=run_export_loop, args=(settings, resolved_stop), name="exports", daemon=True
    )
    tailor_thread = threading.Thread(
        target=run_tailor_loop, args=(settings, resolved_stop), name="tailor", daemon=True
    )
    tailor_run_thread = threading.Thread(
        target=run_tailor_run_loop, args=(settings, resolved_stop), name="tailor-runs", daemon=True
    )
    resume_export_thread = threading.Thread(
        target=run_resume_export_loop,
        args=(settings, resolved_stop),
        name="resume-exports",
        daemon=True,
    )
    cleanup_thread = threading.Thread(
        target=run_cleanup_loop, args=(settings, resolved_stop), name="cleanup", daemon=True
    )
    reminder_thread = threading.Thread(
        target=run_reminder_loop, args=(settings, resolved_stop), name="reminders", daemon=True
    )
    export_thread.start()
    tailor_thread.start()
    tailor_run_thread.start()
    resume_export_thread.start()
    cleanup_thread.start()
    reminder_thread.start()

    try:
        # A timeout keeps the main thread responsive to signals on Windows.
        while not resolved_stop.wait(timeout=1.0):
            pass
    finally:
        export_thread.join(timeout=30)
        tailor_thread.join(timeout=30)
        tailor_run_thread.join(timeout=30)
        resume_export_thread.join(timeout=30)
        cleanup_thread.join(timeout=10)
        reminder_thread.join(timeout=30)
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
