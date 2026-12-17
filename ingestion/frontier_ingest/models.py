"""Data shapes passed between connectors, filters and the database."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any


@dataclass
class RawJob:
    """A listing exactly as a connector understood it from the source.

    Connectors fill in only what the source actually states. Anything the
    source does not provide stays None; nothing is guessed here.
    """

    source_job_id: str
    title: str
    apply_url: str
    company: str | None = None
    location: str | None = None              # free text as given by the source
    description: str | None = None           # plain text (HTML already stripped)
    source_url: str | None = None
    posted_at: datetime | None = None        # publication date ONLY (never an update date)
    source_updated_at: datetime | None = None
    deadline: date | None = None             # closing date stated by the source
    deadline_source: str | None = None       # e.g. "reed:expirationDate"
    salary: str | None = None                # stated salary only; never predicted
    remote: bool | None = None               # explicit remote flag from the source
    workplace_hint: str | None = None        # "remote" | "hybrid" | "onsite" if the source says so
    country_codes: list[str] = field(default_factory=list)       # ISO-2 codes the source gives (e.g. ["GB"])
    eligible_locations: list[str] = field(default_factory=list)  # remote location restrictions as text
    employment_type: str | None = None       # source wording, e.g. "Full Time", "contract", "Intern"
    seniority_hint: str | None = None        # source wording, e.g. "Entry-level", "mid_senior_level"
    tags: list[str] = field(default_factory=list)
    employer_ats: bool = False               # listed on the employer's own ATS board
    # The source only lists jobs outside the UK unless a UK place is named (e.g. Arbeitnow, a European
    # board). Unclear locations from such sources are treated as outside the UK instead of going to review.
    non_uk_unless_stated: bool = False
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class FetchResult:
    jobs: list[RawJob]
    # True only when `jobs` is the source's ENTIRE current listing (e.g. an
    # employer's Greenhouse board fetched in full). Enables "missing from the
    # source" expiry. Search APIs and capped/partial fetches must be False.
    complete: bool = False
    notes: list[str] = field(default_factory=list)


@dataclass
class NormalisedJob:
    """The payload sent to public.ingest_upsert_jobs (see the SQL migration)."""

    source_job_id: str
    title: str
    apply_url: str
    company: str | None
    location: str | None
    region: str
    workplace_type: str
    opportunity_type: str
    seniority: str
    role_family: str | None
    description: str | None
    salary: str | None
    source_url: str | None
    posted_at: datetime | None
    source_updated_at: datetime | None
    deadline: date | None
    deadline_source: str | None
    uk_eligibility: str
    eligibility_notes: str | None
    sponsorship: str
    attribution: str | None
    review_flags: list[str]
    fit_score: int | None
    employer_verified_hint: str | None
    raw: dict[str, Any]
    # Read from the advert's own words (frontier_ingest.extract); None / "unknown" / [] when not stated.
    experience_min_years: int | None = None
    experience_max_years: int | None = None
    qualifications: list[str] = field(default_factory=list)
    languages: list[str] = field(default_factory=list)
    working_hours: str = "unknown"          # full_time | part_time | unknown
    employment_basis: str = "unknown"       # permanent | fixed_term | contract | temporary | freelance | unknown
    pay_min: float | None = None
    pay_max: float | None = None
    pay_currency: str | None = None
    pay_period: str = "unknown"             # year | month | week | day | hour | unknown
    fit_breakdown: dict[str, int] = field(default_factory=dict)
    link_status: str | None = None
    link_http_status: int | None = None
    link_checked_at: datetime | None = None

    def to_payload(self) -> dict[str, Any]:
        def iso(v: Any) -> Any:
            if isinstance(v, (datetime, date)):
                return v.isoformat()
            return v

        return {k: iso(v) for k, v in self.__dict__.items()}


@dataclass
class RoleFamily:
    name: str
    job_titles: list[str]
    match_terms: list[str]
    search_terms: list[str]
    sort_order: int = 0


@dataclass
class Source:
    id: str | None
    key: str
    name: str
    connector: str
    config: dict[str, Any]
    attribution: str | None = None
