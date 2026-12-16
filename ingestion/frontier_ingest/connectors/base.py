"""Connector interface.

To add a connector:
  1. Add a Connector subclass (search_apis.py, remote_boards.py or ats.py, or a new module).
  2. Keep parsing in a pure function (parse_*) so it can be tested with a
     saved fixture in tests/fixtures.
  3. Register it in connectors/__init__.py.
  4. Allow the name in the sources.connector CHECK constraint (new migration)
     and add a catalogue row (disabled, terms 'unverified').
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass, field
from typing import Any, ClassVar

from ..employers import API_HOSTS, PriorityEmployer
from ..filters import Settings
from ..http import Http
from ..models import FetchResult, RawJob, RoleFamily, Source


class ConnectorConfigError(RuntimeError):
    """Raised when a source is missing config or secrets. Shown to admins."""


@dataclass
class Context:
    http: Http
    settings: Settings
    families: list[RoleFamily]
    log: logging.Logger
    env: dict[str, str] = field(default_factory=lambda: dict(os.environ))
    priority_employers: list[PriorityEmployer] = field(default_factory=list)
    # Most API calls this run may still make, per provider (None = no limit). Set from settings and
    # the calls already recorded today / this week / this month.
    call_allowance: dict[str, int] = field(default_factory=dict)

    def calls_made(self, provider: str) -> int:
        return sum(n for host, n in self.http.request_counts.items() if API_HOSTS.get(host) == provider)

    def calls_left(self, provider: str) -> int | None:
        allowance = self.call_allowance.get(provider)
        return None if allowance is None else max(0, allowance - self.calls_made(provider))

    def can_call(self, provider: str, retries: int = 2) -> bool:
        """True when one more request, with its possible retries, still fits the allowance."""
        left = self.calls_left(provider)
        return left is None or left >= 1 + retries

    def search_terms(self) -> list[str]:
        seen: list[str] = []
        for fam in sorted(self.families, key=lambda f: f.sort_order):
            for term in fam.search_terms:
                if term.lower() not in (s.lower() for s in seen):
                    seen.append(term)
        return seen

    def secret(self, name: str) -> str:
        value = self.env.get(name, "").strip()
        if not value:
            raise ConnectorConfigError(f"Missing secret {name}. Add it to the GitHub Actions repository secrets.")
        return value


class Connector:
    name: ClassVar[str] = "base"
    # Listings are the employer's whole board (enables missing-from-source expiry).
    complete_listing: ClassVar[bool] = False

    def __init__(self, source: Source, ctx: Context) -> None:
        self.source = source
        self.config: dict[str, Any] = source.config or {}
        self.ctx = ctx

    @property
    def cap(self) -> int:
        return int(self.ctx.settings.max_jobs_per_source)

    def fetch(self) -> FetchResult:  # pragma: no cover - interface
        raise NotImplementedError

    def enrich(self, jobs: list[RawJob]) -> None:
        """Optional: fill in details (e.g. descriptions) for jobs that passed the filters."""

    @staticmethod
    def dedupe(jobs: list[RawJob]) -> list[RawJob]:
        seen: set[str] = set()
        out: list[RawJob] = []
        for job in jobs:
            if job.source_job_id and job.source_job_id not in seen:
                seen.add(job.source_job_id)
                out.append(job)
        return out
