"""Circuit breaker, which stops sending requests to a provider that keeps failing."""

import threading
import time
from collections.abc import Callable


class CircuitBreaker:
    """Opens after several failures in a row, then lets one trial request through."""

    def __init__(
        self,
        *,
        failure_threshold: int = 3,
        open_seconds: float = 60.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._threshold = failure_threshold
        self._open_seconds = open_seconds
        self._clock = clock
        self._lock = threading.Lock()
        self._failures = 0
        self._open_until: float | None = None
        self._trial_started: float | None = None

    def allow(self) -> bool:
        """Whether a request may be sent now."""
        with self._lock:
            if self._open_until is None:
                return True
            now = self._clock()
            if now < self._open_until:
                return False
            # A trial whose result never arrived must not block the provider for good.
            if self._trial_started is not None and now - self._trial_started < self._open_seconds:
                return False
            self._trial_started = now
            return True

    def success(self) -> None:
        with self._lock:
            self._failures = 0
            self._open_until = self._trial_started = None

    def failure(self, retry_after: float | None = None) -> None:
        """Count a failure. A wait that the provider asked for opens the circuit at once."""
        with self._lock:
            self._failures += 1
            trial_failed = self._trial_started is not None
            self._trial_started = None
            if retry_after is not None:
                self._open_until = self._clock() + retry_after
            elif trial_failed or self._failures >= self._threshold:
                self._open_until = self._clock() + self._open_seconds

    def seconds_until_allowed(self) -> float:
        """How long until the next request may be sent."""
        with self._lock:
            return 0.0 if self._open_until is None else max(0.0, self._open_until - self._clock())
