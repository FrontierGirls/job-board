"""Minimal Supabase (PostgREST) client for the ingestion engine.

Uses the service_role / secret key, which must only ever live in GitHub
Actions secrets or a local .env file, never in the browser or in Git.
"""

from __future__ import annotations

from typing import Any

import httpx


class DbError(RuntimeError):
    pass


class Supabase:
    def __init__(self, url: str, key: str, client: httpx.Client | None = None) -> None:
        if not url or not key:
            raise DbError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) must be set")
        self.base = url.rstrip("/") + "/rest/v1"
        headers = {"apikey": key, "Content-Type": "application/json", "Accept": "application/json"}
        # Legacy service_role keys are JWTs and go in Authorization too. New
        # sb_secret_ keys are sent only as the apikey header.
        if key.startswith("eyJ"):
            headers["Authorization"] = f"Bearer {key}"
        self.client = client or httpx.Client(timeout=60.0, headers=headers)
        if client is not None:
            self.client.headers.update(headers)

    def _check(self, resp: httpx.Response, what: str) -> Any:
        if resp.status_code >= 400:
            try:
                detail = resp.json().get("message") or resp.text
            except ValueError:
                detail = resp.text
            raise DbError(f"{what} failed (HTTP {resp.status_code}): {detail[:500]}")
        if not resp.content:
            return None
        return resp.json()

    def rpc(self, fn: str, args: dict[str, Any] | None = None) -> Any:
        resp = self.client.post(f"{self.base}/rpc/{fn}", json=args or {})
        return self._check(resp, f"rpc {fn}")

    def select(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        resp = self.client.get(f"{self.base}/{table}", params=params)
        return self._check(resp, f"select {table}") or []

    def close(self) -> None:
        self.client.close()
