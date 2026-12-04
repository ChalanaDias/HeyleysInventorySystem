# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/core/rate_limit.py
# Purpose: In-memory sliding-window rate limiter to block brute-force and bot abuse.

import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import HTTPException, Request, status

_buckets: dict[str, deque[float]] = defaultdict(deque)
_lock = Lock()


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def rate_limit(max_requests: int, window_seconds: int, scope: str = "default"):
    """FastAPI dependency enforcing max_requests per client IP within window_seconds."""
    def _dependency(request: Request):
        client_ip = _get_client_ip(request)
        key = f"{scope}:{client_ip}"
        now = time.monotonic()
        cutoff = now - window_seconds

        with _lock:
            timestamps = _buckets[key]
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= max_requests:
                retry_after = max(1, int(timestamps[0] + window_seconds - now))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait and try again.",
                    headers={"Retry-After": str(retry_after)},
                )

            timestamps.append(now)

    return _dependency