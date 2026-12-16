"""Application link checks.

Result meanings
  ok      the link responded with a non-error status
  broken  HTTP 404 or 410: the page is gone (the only result that can expire a job)
  error   anything else (403/429 bot protection, 5xx, timeouts): unverified, needs a human
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone

import httpx

from .http import USER_AGENT

GONE = {404, 410}


@dataclass
class LinkResult:
    status: str
    http_status: int | None
    checked_at: datetime


def check_link(client: httpx.Client, url: str) -> LinkResult:
    now = datetime.now(timezone.utc)
    try:
        resp = client.head(url)
        if resp.status_code in (403, 405, 501) or resp.status_code >= 500:
            # Many sites reject HEAD; try a small GET.
            resp = client.get(url, headers={"Range": "bytes=0-2048"})
        code = resp.status_code
    except httpx.HTTPError:
        return LinkResult("error", None, now)
    if code in GONE:
        return LinkResult("broken", code, now)
    if code < 400:
        return LinkResult("ok", code, now)
    return LinkResult("error", code, now)


def check_links(urls: list[str], *, workers: int = 8, timeout: float = 12.0) -> dict[str, LinkResult]:
    unique = list(dict.fromkeys(u for u in urls if u))
    if not unique:
        return {}
    with httpx.Client(timeout=timeout, follow_redirects=True,
                      headers={"User-Agent": USER_AGENT, "Accept": "text/html,*/*;q=0.8"}) as client:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(lambda u: check_link(client, u), unique))
    return dict(zip(unique, results))
