"""Shared HTTP client: polite user agent, timeouts, retries, simple pacing."""

from __future__ import annotations

import time
from collections import Counter
from typing import Any
from urllib.parse import urlsplit

import httpx

USER_AGENT = "FrontierJobBoard/0.1 (+weekly job discovery for the Women into Frontier Tech fellowship)"
RETRY_STATUSES = {429, 500, 502, 503, 504}


class HttpError(RuntimeError):
    pass


class Http:
    def __init__(self, timeout: float = 25.0, client: httpx.Client | None = None) -> None:
        self.client = client or httpx.Client(
            timeout=timeout,
            follow_redirects=True,
            headers={"User-Agent": USER_AGENT, "Accept": "application/json, application/xml;q=0.9, */*;q=0.8"},
        )
        self._last_call: dict[str, float] = {}
        # Every request sent, by host (retries included), so API call limits can be respected.
        self.request_counts: Counter[str] = Counter()

    def pace(self, key: str, min_interval: float) -> None:
        """Wait so calls sharing `key` are at least `min_interval` seconds apart."""
        if min_interval <= 0:
            return
        last = self._last_call.get(key)
        if last is not None:
            wait = min_interval - (time.monotonic() - last)
            if wait > 0:
                time.sleep(wait)
        self._last_call[key] = time.monotonic()

    def get(self, url: str, *, params: dict | None = None, headers: dict | None = None,
            auth: tuple[str, str] | None = None, retries: int = 2) -> httpx.Response:
        delay = 2.0
        for attempt in range(retries + 1):
            self.request_counts[urlsplit(url).hostname or ""] += 1
            try:
                resp = self.client.get(url, params=params, headers=headers, auth=auth)
            except httpx.TransportError as exc:
                if attempt < retries:
                    time.sleep(delay)
                    delay *= 2
                    continue
                raise HttpError(f"GET {_safe(url)} failed: {exc.__class__.__name__}") from exc
            if resp.status_code in RETRY_STATUSES and attempt < retries:
                retry_after = resp.headers.get("Retry-After")
                time.sleep(min(30.0, float(retry_after)) if retry_after and retry_after.isdigit() else delay)
                delay *= 2
                continue
            if resp.status_code >= 400:
                raise HttpError(f"GET {_safe(url)} returned HTTP {resp.status_code}")
            return resp
        raise HttpError(f"GET {_safe(url)} failed after retries")  # pragma: no cover

    def get_json(self, url: str, **kwargs: Any) -> Any:
        resp = self.get(url, **kwargs)
        try:
            return resp.json()
        except ValueError as exc:
            raise HttpError(f"GET {_safe(url)} did not return JSON") from exc

    def get_text(self, url: str, **kwargs: Any) -> str:
        return self.get(url, **kwargs).text

    def close(self) -> None:
        self.client.close()


def _safe(url: str) -> str:
    """Never log query strings (they can carry API keys)."""
    return url.split("?", 1)[0]
