"""Priority employers: the client's named employers, searched by company on Adzuna (and Reed when a key exists).

Name matching is exact after normalising, never a substring: "Deloitte LLP" is Deloitte, "Snap Surveys" is
not Snap Inc., and an agency advert that merely mentions an employer in its text is not that employer.
normalise_employer_name() mirrors public.normalise_employer_name() in the database; keep them identical.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

_SUFFIX = re.compile(
    r"( (ltd|limited|plc|llp|llc|inc|incorporated|corp|corporation|co|company|group|holdings|uk|gb))+$"
)

# Providers whose API calls are counted (host -> provider).
API_HOSTS = {"api.adzuna.com": "adzuna", "www.reed.co.uk": "reed"}


def normalise_employer_name(name: str | None) -> str | None:
    text = (name or "").lower().replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    text = _SUFFIX.sub("", text).strip()
    return text or None


@dataclass
class PriorityEmployer:
    id: str
    name: str
    aliases: list[str] = field(default_factory=list)
    methods: list[str] = field(default_factory=list)
    adzuna_company: str | None = None
    reed_keywords: str | None = None
    match_keys: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        if not self.match_keys:
            self.match_keys = {k for k in (normalise_employer_name(n) for n in [self.name, *self.aliases]) if k}

    def matches(self, company: str | None) -> bool:
        key = normalise_employer_name(company)
        return key is not None and key in self.match_keys

    @classmethod
    def from_row(cls, row: dict[str, Any]) -> "PriorityEmployer":
        return cls(id=row["id"], name=row["name"], aliases=list(row.get("aliases") or []),
                   methods=list(row.get("methods") or []), adzuna_company=row.get("adzuna_company"),
                   reed_keywords=row.get("reed_keywords"), match_keys=set(row.get("match_keys") or []))


@dataclass
class EmployerSearch:
    """What one provider's search for one employer actually returned (stored for coverage reporting)."""

    employer_id: str
    employer: str
    provider: str
    status: str = "ok"   # ok | company_not_recognised | error | budget_exhausted | not_configured
    calls: int = 0
    found: int = 0       # adverts returned whose company verified as this employer
    mismatched: int = 0  # adverts returned under another company name (dropped)
    matched: int = 0     # of `found`, how many passed the board's rules (set after filtering)
    note: str | None = None
    job_ids: list[str] = field(default_factory=list)

    def to_payload(self) -> dict[str, Any]:
        return {"employer_id": self.employer_id, "provider": self.provider, "status": self.status,
                "calls": self.calls, "found": self.found, "matched": self.matched,
                "mismatched": self.mismatched, "note": self.note}


def keyword_filter(search_terms: list[str]) -> str:
    """Distinct words from the role families' search terms, for Adzuna's documented `what_or` parameter."""
    stop = {"and", "or", "of", "the", "in", "for", "to", "with", "a", "an", "on"}
    words: list[str] = []
    for term in search_terms:
        for word in re.findall(r"[a-z0-9]+", term.lower()):
            if len(word) >= 2 and word not in stop and word not in words:
                words.append(word)
    return " ".join(words)
