import threading
import time
from collections import defaultdict, deque

from fastapi import Request


def extract_client_ip(request: Request) -> str:
    """Extract client IP, honoring X-Forwarded-For when behind a proxy."""
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",", 1)[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class IpRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client IP."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune_and_check_locked(self, ip: str, current: float) -> tuple[deque[float], bool]:
        cutoff = current - self._window_seconds
        bucket = self._hits[ip]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket, len(bucket) >= self._max_requests

    def is_limited(self, ip: str) -> bool:
        """Return True if ip has already reached the rate limit without recording a hit."""
        current = time.monotonic()
        with self._lock:
            _, limited = self._prune_and_check_locked(ip, current)
            return limited

    def allow(self, ip: str) -> bool:
        """Record a request for ip if under limit; return False when limit exceeded."""
        current = time.monotonic()
        with self._lock:
            bucket, limited = self._prune_and_check_locked(ip, current)
            if limited:
                return False
            bucket.append(current)
            return True
