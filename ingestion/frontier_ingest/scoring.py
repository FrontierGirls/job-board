"""Internal fit score (0-100). Admin-only: never shown to Fellows and never
used to publish anything automatically. It only orders the review queue."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from .classify import FamilyMatch, any_phrase, norm, has_phrase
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


def fit_score(job: NormalisedJob, family: FamilyMatch, now: datetime) -> int:
    score = 0
    score += 35 if family.exact_title else 25
    score += 10 if family.family in CORE_FAMILIES else 5
    score += {"entry": 10, "junior": 10, "mid": 6}.get(job.seniority, 4)
    score += {"london": 10, "north_west": 10, "uk_remote": 10}.get(job.region, 2)

    if job.posted_at is None:
        score += 2
    elif job.posted_at >= now - timedelta(days=7):
        score += 10
    else:
        score += 6

    if job.deadline is not None:
        today: date = now.date()
        score += 5 if job.deadline >= today + timedelta(days=14) else 3

    text = norm(f"{job.title} {(job.description or '')[:5000]}")
    hits = sum(1 for kw in TRAINING_KEYWORDS if has_phrase(text, kw))
    score += min(15, hits * 3)

    if job.employer_verified_hint == "employer_ats":
        score += 5
    if any_phrase(norm(job.description), ["no experience required", "no experience needed", "training provided"]):
        score += 3

    score -= min(12, 3 * len(job.review_flags))
    return max(0, min(100, score))
