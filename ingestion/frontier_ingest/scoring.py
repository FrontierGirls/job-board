"""Fit score (0-100): how closely a role fits a Women into Frontier Tech Fellow.

Admin-only: never shown to Fellows and never used to publish anything automatically. It orders the
review queue and the Fellow board's "Most relevant" sort (Fellows see the order, not the number).

It measures fit only. How fresh the advert is, its closing date, where it was found and its review
flags are shown separately and do not change the score. Each part is returned in `fit_breakdown` so
an administrator can see why a role scored what it did.

    Role match        20  title is one of the category's job titles (20) or matches its phrases (12)
    Category          15  one of the fellowship's core areas (15) or another target category (5)
    Skills overlap    20  training topics named in the title or advert (4 each)
    Level             15  entry/junior 15, mid 11, not stated 8, senior 0
    Experience asked  10  none stated 7, up to 2 years 10, 3 years 8, 4-5 years 4, more 0
    Location          10  London / North West / remote in the UK 10, elsewhere in the UK 4, unclear 3
    UK eligibility    10  confirmed 10, unclear 5
    Barriers         -15  security clearance, PhD, or a language other than English required (-5 each)
"""

from __future__ import annotations

from datetime import datetime

from .classify import FamilyMatch, has_phrase, norm
from .models import NormalisedJob

# Families closest to the fellowship's training (AI adoption, implementation,
# automation and digital transformation).
CORE_FAMILIES = {
    "AI Adoption & Implementation", "AI Operations", "Digital Transformation", "Automation", "No-Code & Low-Code",
}

TRAINING_KEYWORDS = [
    "ai adoption", "ai implementation", "implementation", "automation", "automate", "digital transformation",
    "no code", "low code", "power platform", "power automate", "workflow", "generative ai", "genai", "llm",
    "copilot", "chatgpt", "machine learning", "change management", "process improvement", "ai tools",
    "artificial intelligence", "zapier", "make com", "n8n", "rpa", "uipath",
]

# BPSS is a routine pre-employment check, so it is not a barrier.
_CLEARANCES = {"Security clearance (SC)", "Security clearance (DV)", "NPPV clearance"}


def fit_breakdown(job: NormalisedJob, family: FamilyMatch) -> dict[str, int]:
    parts: dict[str, int] = {}
    parts["role_match"] = 20 if family.exact_title else 12
    parts["category"] = 15 if family.family in CORE_FAMILIES else 5

    text = norm(f"{job.title} {(job.description or '')[:5000]}")
    hits = sum(1 for kw in TRAINING_KEYWORDS if has_phrase(text, kw))
    parts["skills"] = min(20, hits * 4)

    parts["level"] = {"entry": 15, "junior": 15, "mid": 11, "senior": 0}.get(job.seniority, 8)

    years = job.experience_min_years
    parts["experience"] = (
        7 if years is None else 10 if years <= 2 else 8 if years == 3 else 4 if years <= 5 else 0
    )
    parts["location"] = {"london": 10, "north_west": 10, "uk_remote": 10, "uk_other": 4}.get(job.region, 3)
    parts["uk_eligibility"] = {"yes": 10}.get(job.uk_eligibility, 5)

    barriers = 0
    if any(q in _CLEARANCES for q in job.qualifications):
        barriers += 5
    if "PhD" in job.qualifications:
        barriers += 5
    if any(lang != "English" for lang in job.languages):
        barriers += 5
    parts["barriers"] = -min(15, barriers)
    return parts


def fit_score(job: NormalisedJob, family: FamilyMatch, now: datetime | None = None) -> int:
    """`now` is accepted for compatibility; freshness is not part of fit."""
    return max(0, min(100, sum(fit_breakdown(job, family).values())))
