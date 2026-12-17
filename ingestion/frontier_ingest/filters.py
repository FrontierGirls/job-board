"""Turn a RawJob into a keep/drop decision plus a normalised, flagged job.

Rules come from the requirements workbook:
  * Role families: the title must match an agreed role family.
  * Geography: London, North West England, or remote roles that explicitly
    allow UK applicants. Ambiguous remote eligibility -> kept and flagged.
  * Seniority: entry to mid level (senior titles dropped).
  * Freshness: published within `freshness_days` (default 18). Unknown
    posting date -> kept and flagged. Update dates are never used instead.
  * Deadline: at least `deadline_buffer_days` (default 7) away when known.
    Unknown deadline -> kept and flagged. Dates are never invented.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone

from .classify import (
    classify_geography,
    classify_opportunity_type,
    classify_seniority,
    extract_deadline,
    extract_eligibility,
    match_role_family,
)
from .extract import employment_basis, experience_years, languages, qualifications, resolve_pay, working_hours
from .models import NormalisedJob, RawJob, RoleFamily, Source
from .scoring import fit_breakdown, fit_score

# Defaults = the agreed criteria. Admins can change both lists in Settings (app_settings);
# "outside_uk" can never be selected (the database rejects it).
DEFAULT_TARGET_REGIONS = ("london", "north_west", "uk_remote")
SELECTABLE_REGIONS = {"london", "north_west", "uk_remote", "uk_other"}
ALL_OPPORTUNITY_TYPES = ("job", "internship", "placement", "fellowship", "contract", "freelance",
                         "apprenticeship", "graduate")
ALLOWED_REGIONS = set(DEFAULT_TARGET_REGIONS)  # kept for backwards compatibility


@dataclass
class Settings:
    freshness_days: int = 18
    deadline_buffer_days: int = 7
    missing_runs_before_expiry: int = 2
    link_check_enabled: bool = True
    link_recheck_days: int = 3
    max_jobs_per_source: int = 500
    adzuna_calls_per_run: int = 60
    adzuna_calls_per_day: int = 250
    adzuna_calls_per_week: int = 1000
    adzuna_calls_per_month: int = 2500
    target_regions: tuple[str, ...] = DEFAULT_TARGET_REGIONS
    opportunity_types: tuple[str, ...] = ALL_OPPORTUNITY_TYPES

    @classmethod
    def from_rows(cls, rows: list[dict]) -> "Settings":
        s = cls()
        for row in rows:
            key, value = row.get("key"), row.get("value")
            if hasattr(s, key) and value is not None:
                current = getattr(s, key)
                if isinstance(current, tuple):
                    items = tuple(str(v) for v in value) if isinstance(value, list) else ()
                    if key == "target_regions":
                        items = tuple(v for v in items if v in SELECTABLE_REGIONS)
                    if items:  # never let a bad or empty value widen or empty the criteria
                        setattr(s, key, items)
                else:
                    setattr(s, key, type(current)(value))
        return s


@dataclass
class Decision:
    keep: bool
    reason: str | None = None          # why it was dropped (for run statistics)
    job: NormalisedJob | None = None
    flags: list[str] = field(default_factory=list)


def evaluate(
    raw: RawJob,
    families: list[RoleFamily],
    settings: Settings,
    source: Source,
    now: datetime | None = None,
) -> Decision:
    now = now or datetime.now(timezone.utc)
    today: date = now.date()

    if not raw.title or not raw.apply_url or not raw.apply_url.lower().startswith(("http://", "https://")):
        return Decision(False, "missing_title_or_link")

    family = match_role_family(raw.title, families)
    if family is None:
        return Decision(False, "role_family_not_matched")

    seniority = classify_seniority(raw)
    if seniority == "senior":
        return Decision(False, "too_senior")

    geo = classify_geography(raw)
    flags: list[str] = []
    if geo.from_advert and geo.uk_eligibility == "yes":
        flags.append("uk_eligibility_from_advert")
    if geo.region == "outside_uk" or geo.uk_eligibility == "no":
        return Decision(False, "outside_uk")
    if geo.region == "unknown":
        if geo.workplace_type == "remote":
            flags.append("uk_eligibility_unclear")
        else:
            flags.append("location_unclear")
    elif geo.region not in settings.target_regions:
        return Decision(False, "uk_outside_target_regions")

    if raw.posted_at is None:
        flags.append("unknown_posting_date")
    elif raw.posted_at < now - timedelta(days=settings.freshness_days):
        return Decision(False, "too_old")

    if raw.deadline is None:
        stated = extract_deadline(raw.description, (raw.posted_at or now).date())
        if stated is not None:
            # Read from the advert's own text: kept, but flagged so an admin checks it before approving.
            raw.deadline, raw.deadline_source = stated, "advert_text"
            flags.append("deadline_from_advert")
    if raw.deadline is None:
        flags.append("unknown_deadline")
    elif raw.deadline < today + timedelta(days=settings.deadline_buffer_days):
        return Decision(False, "deadline_too_soon")

    opportunity_type = classify_opportunity_type(raw)
    basis = employment_basis(raw.employment_type, raw.title, raw.description)
    # The advert's own wording ("day rate", "outside IR35") can show a plain "job" is a contract. Only
    # relabelled when that type is selected, so this never changes which roles discovery keeps.
    if opportunity_type == "job" and basis in ("contract", "freelance") and basis in settings.opportunity_types:
        opportunity_type = basis
    if opportunity_type not in settings.opportunity_types:
        return Decision(False, "opportunity_type_not_selected")

    eligibility_notes, sponsorship = extract_eligibility(raw.description)
    experience = experience_years(raw.description)
    pay, pay_flags = resolve_pay(raw.salary, raw.title, raw.description,
                                 basis if basis != "unknown" else opportunity_type)
    flags.extend(pay_flags)
    # Stated text without any figure ("Competitive", "DOE") is kept as the source wrote it.
    salary = pay.label if pay else (raw.salary if raw.salary and not re.search(r"\d", raw.salary) else None)

    job = NormalisedJob(
        source_job_id=raw.source_job_id,
        title=raw.title.strip(),
        apply_url=raw.apply_url.strip(),
        company=raw.company,
        location=raw.location,
        region=geo.region,
        workplace_type=geo.workplace_type,
        opportunity_type=opportunity_type,
        seniority=seniority,
        role_family=family.family,
        description=raw.description,
        salary=salary,
        source_url=raw.source_url,
        posted_at=raw.posted_at,
        source_updated_at=raw.source_updated_at,
        deadline=raw.deadline,
        deadline_source=raw.deadline_source if raw.deadline else None,
        uk_eligibility=geo.uk_eligibility,
        eligibility_notes=eligibility_notes,
        sponsorship=sponsorship,
        attribution=source.attribution,
        review_flags=flags,
        fit_score=None,
        employer_verified_hint="employer_ats" if raw.employer_ats else None,
        raw=raw.raw,
        experience_min_years=experience.min_years,
        experience_max_years=experience.max_years,
        qualifications=qualifications(raw.description),
        languages=languages(raw.description),
        working_hours=working_hours(raw.employment_type, raw.title, raw.description),
        employment_basis=basis,
        pay_min=pay.minimum if pay else None,
        pay_max=pay.maximum if pay else None,
        pay_currency=pay.currency if pay else None,
        pay_period=pay.period if pay else "unknown",
    )
    job.fit_breakdown = fit_breakdown(job, family)
    job.fit_score = max(0, min(100, sum(job.fit_breakdown.values())))
    return Decision(True, None, job, flags)
