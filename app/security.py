# app/security.py
import re
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException



ROOM_ID_RE = re.compile(r"^[a-z0-9_-]{4,32}$")



class RateLimiter:
    def __init__(self):
        self._lock = threading.Lock()
        self._buckets = defaultdict(deque)
        self._last_cleanup = time.monotonic()


    def allow(self, key, limit, window_seconds):
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            if now - self._last_cleanup > 300:
                self._cleanup(now, 3600)
                self._last_cleanup = now

            q = self._buckets[key]
            while q and q[0] <= cutoff:
                q.popleft()

            if len(q) >= limit:
                return False

            q.append(now)
            return True


    def _cleanup(self, now, max_age):
        stale = [k for k, q in self._buckets.items() if not q or (now - q[-1]) > max_age]
        for k in stale:
            del self._buckets[k]



limiter = RateLimiter()



def get_client_ip(request):
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def check_limit(request, bucket, limit, window_seconds):
    ip = get_client_ip(request)
    if not limiter.allow(f"{bucket}:{ip}", limit, window_seconds):
        raise HTTPException(status_code=429, detail="Too many requests. Try again later.")


def normalize_room_id(room_id):
    cleaned = room_id.strip().lower()
    if not ROOM_ID_RE.match(cleaned):
        raise HTTPException(status_code=404, detail="Room not found or deleted")
    return cleaned


def clean_title(raw):
    if not raw:
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", str(raw)).strip()
    return cleaned[:120]


def verify_origin(request):
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return True

    origin = request.headers.get("origin")
    if not origin:
        return True

    host = request.headers.get("host")
    if not host:
        return False

    origin_host = origin.split("://", 1)[-1].split("/", 1)[0].lower()
    return origin_host == host.lower()
