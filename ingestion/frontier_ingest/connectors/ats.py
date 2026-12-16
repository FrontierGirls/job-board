"""Employer applicant-tracking-system boards: Greenhouse, Lever, Ashby, SmartRecruiters.

One source row per employer (added in the admin portal). These boards return
the employer's whole current listing, so complete_listing is True and a job
that disappears for `missing_runs_before_expiry` consecutive successful runs
is expired. Listings come straight from the employer, so employer_ats=True.
"""

from __future__ import annotations

from typing import Any

from ..models import FetchResult, RawJob
from ..text import clean, format_salary, html_to_text, parse_iso_datetime, parse_unix
from .base import Connector, ConnectorConfigError


def _require(config: dict[str, Any], key: str, connector: str) -> str:
    value = str(config.get(key) or "").strip()
    if not value:
        raise ConnectorConfigError(f"{connector} source is missing '{key}' in its config")
    return value


# ---------------------------------------------------------------------------
# Greenhouse  https://developers.greenhouse.io/job-board.html
# ---------------------------------------------------------------------------

def parse_greenhouse(payload: dict[str, Any], company: str | None) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("jobs") or []:
        job_id, url, title = r.get("id"), r.get("absolute_url"), clean(r.get("title"))
        if not job_id or not url or not title:
            continue
        offices = [o for o in (clean(x.get("name")) for x in (r.get("offices") or []) if isinstance(x, dict)) if o]
        # The job's own location decides where it is. Greenhouse "offices" are often every office linked to the
        # role (sometimes the whole company), so they are only a fallback when no location is stated, and are
        # never read as the places a remote role is open to (16 Dec 2026: a Copenhagen job with a London office
        # was being classed as London).
        location = clean((r.get("location") or {}).get("name")) or (", ".join(offices) or None)
        jobs.append(RawJob(
            source_job_id=str(job_id),
            title=title,
            apply_url=url,
            source_url=url,
            company=clean(r.get("company_name")) or company,
            location=location,
            description=html_to_text(r.get("content"), unescape_first=True),
            # Greenhouse's updated_at changes on any edit, so it is never used as
            # the posting date. first_published is used when the board provides it.
            posted_at=parse_iso_datetime(r.get("first_published")),
            source_updated_at=parse_iso_datetime(r.get("updated_at")),
            employer_ats=True,
            raw={**{k: r.get(k) for k in ("id", "internal_job_id", "first_published", "updated_at", "location",
                                          "requisition_id")}, "offices": offices},
        ))
    return jobs


class GreenhouseConnector(Connector):
    name = "greenhouse"
    complete_listing = True

    def fetch(self) -> FetchResult:
        token = _require(self.config, "board_token", "Greenhouse")
        payload = self.ctx.http.get_json(
            f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs", params={"content": "true"})
        jobs = self.dedupe(parse_greenhouse(payload, self.config.get("company_name") or self.source.name))
        return FetchResult(jobs[: self.cap], complete=len(jobs) <= self.cap)


# ---------------------------------------------------------------------------
# Lever  https://github.com/lever/postings-api
# ---------------------------------------------------------------------------

def parse_lever(payload: list[Any], company: str | None) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload or []:
        if not isinstance(r, dict):
            continue
        job_id, title = r.get("id"), clean(r.get("text"))
        url = r.get("applyUrl") or r.get("hostedUrl")
        if not job_id or not url or not title:
            continue
        cats = r.get("categories") or {}
        all_locations = [clean(x) for x in (cats.get("allLocations") or []) if x]
        description = "\n\n".join(filter(None, [
            r.get("descriptionPlain"),
            *[f"{lst.get('text', '')}\n{html_to_text(lst.get('content')) or ''}" for lst in (r.get("lists") or [])
              if isinstance(lst, dict)],
            r.get("additionalPlain"),
        ])) or None
        sr = r.get("salaryRange") or {}
        workplace = {"remote": "remote", "hybrid": "hybrid", "on-site": "onsite", "onsite": "onsite"}.get(
            str(r.get("workplaceType") or "").lower())
        jobs.append(RawJob(
            source_job_id=str(job_id),
            title=title,
            apply_url=url,
            source_url=r.get("hostedUrl") or url,
            company=company,
            location=clean(cats.get("location")),
            description=html_to_text(description) if description and "<" in description else description,
            posted_at=parse_unix(r.get("createdAt"), millis=True),
            salary=format_salary(sr.get("min"), sr.get("max"), sr.get("currency"),
                                 _lever_period(sr.get("interval"))) if sr else None,
            workplace_hint=workplace,
            country_codes=[r["country"]] if r.get("country") else [],
            eligible_locations=[x for x in all_locations if x],
            employment_type=clean(cats.get("commitment")),
            employer_ats=True,
            raw={k: r.get(k) for k in ("id", "createdAt", "workplaceType", "country", "categories")},
        ))
    return jobs


def _lever_period(interval: object) -> str | None:
    text = str(interval or "").lower()
    for period in ("year", "month", "week", "day", "hour"):
        if period in text:
            return period
    return None


class LeverConnector(Connector):
    name = "lever"
    complete_listing = True

    def fetch(self) -> FetchResult:
        company = _require(self.config, "company", "Lever")
        host = "api.eu.lever.co" if str(self.config.get("region", "")).lower() == "eu" else "api.lever.co"
        payload = self.ctx.http.get_json(f"https://{host}/v0/postings/{company}", params={"mode": "json"})
        jobs = self.dedupe(parse_lever(payload, self.config.get("company_name") or self.source.name))
        return FetchResult(jobs[: self.cap], complete=len(jobs) <= self.cap)


# ---------------------------------------------------------------------------
# Ashby  https://developers.ashbyhq.com/docs/public-job-posting-api
# ---------------------------------------------------------------------------

def parse_ashby(payload: dict[str, Any], company: str | None) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("jobs") or []:
        if r.get("isListed") is False:
            continue
        job_id, title = r.get("id"), clean(r.get("title"))
        url = r.get("applyUrl") or r.get("jobUrl")
        if not job_id or not url or not title:
            continue
        address = ((r.get("address") or {}).get("postalAddress") or {})
        secondary = [clean(s.get("location")) for s in (r.get("secondaryLocations") or []) if isinstance(s, dict)]
        workplace = {"remote": "remote", "hybrid": "hybrid", "onsite": "onsite"}.get(
            str(r.get("workplaceType") or "").lower())
        comp = r.get("compensation") or {}
        location = ", ".join(filter(None, [clean(r.get("location")), clean(address.get("addressLocality")),
                                           clean(address.get("addressCountry"))]))
        jobs.append(RawJob(
            source_job_id=str(job_id),
            title=title,
            apply_url=url,
            source_url=r.get("jobUrl") or url,
            company=company,
            location=location or None,
            description=r.get("descriptionPlain") or html_to_text(r.get("descriptionHtml")),
            posted_at=parse_iso_datetime(r.get("publishedAt")),
            salary=clean(comp.get("scrapeableCompensationSalarySummary") or comp.get("compensationTierSummary")),
            remote=bool(r.get("isRemote")) if r.get("isRemote") is not None else None,
            workplace_hint=workplace,
            eligible_locations=[x for x in [clean(r.get("location"))] + secondary if x],
            employment_type=clean(r.get("employmentType")),
            employer_ats=True,
            raw={k: r.get(k) for k in ("id", "publishedAt", "employmentType", "workplaceType", "isRemote", "location")},
        ))
    return jobs


class AshbyConnector(Connector):
    name = "ashby"
    complete_listing = True

    def fetch(self) -> FetchResult:
        org = _require(self.config, "organization", "Ashby")
        payload = self.ctx.http.get_json(
            f"https://api.ashbyhq.com/posting-api/job-board/{org}", params={"includeCompensation": "true"})
        jobs = self.dedupe(parse_ashby(payload, self.config.get("company_name") or self.source.name))
        return FetchResult(jobs[: self.cap], complete=len(jobs) <= self.cap)


# ---------------------------------------------------------------------------
# SmartRecruiters  https://developers.smartrecruiters.com/docs/posting-api
# ---------------------------------------------------------------------------

def parse_smartrecruiters(payload: dict[str, Any], company_id: str) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("content") or []:
        job_id, title = r.get("id"), clean(r.get("name"))
        if not job_id or not title:
            continue
        loc = r.get("location") or {}
        country = str(loc.get("country") or "").upper()
        location = clean(loc.get("fullLocation")) or ", ".join(
            filter(None, [clean(loc.get("city")), clean(loc.get("region")), country or None])) or None
        workplace = "remote" if loc.get("remote") else ("hybrid" if loc.get("hybrid") else None)
        url = f"https://jobs.smartrecruiters.com/{company_id}/{job_id}"
        jobs.append(RawJob(
            source_job_id=str(job_id),
            title=title,
            apply_url=url,
            source_url=url,
            company=clean((r.get("company") or {}).get("name")),
            location=location,
            posted_at=parse_iso_datetime(r.get("releasedDate")),
            workplace_hint=workplace,
            country_codes=[country] if country else [],
            eligible_locations=[location] if (workplace == "remote" and location) else [],
            employment_type=clean((r.get("typeOfEmployment") or {}).get("label")),
            seniority_hint=clean((r.get("experienceLevel") or {}).get("id")),
            employer_ats=True,
            raw={"id": job_id, "ref": r.get("ref"), "releasedDate": r.get("releasedDate"), "location": loc},
        ))
    return jobs


def parse_smartrecruiters_detail(payload: dict[str, Any]) -> str | None:
    sections = ((payload.get("jobAd") or {}).get("sections") or {})
    parts = []
    for key in ("jobDescription", "qualifications", "additionalInformation"):
        sec = sections.get(key) or {}
        body = html_to_text(sec.get("text"))
        if body:
            parts.append(f"{sec.get('title') or ''}\n{body}".strip())
    return "\n\n".join(parts) or None


class SmartRecruitersConnector(Connector):
    name = "smartrecruiters"
    complete_listing = True

    def fetch(self) -> FetchResult:
        company_id = _require(self.config, "company_id", "SmartRecruiters")
        jobs: list[RawJob] = []
        offset, limit, complete = 0, 100, True
        while True:
            self.ctx.http.pace("smartrecruiters", 0.5)
            payload = self.ctx.http.get_json(
                f"https://api.smartrecruiters.com/v1/companies/{company_id}/postings",
                params={"limit": limit, "offset": offset})
            batch = parse_smartrecruiters(payload, company_id)
            jobs.extend(batch)
            offset += limit
            total = int(payload.get("totalFound") or 0)
            if len(jobs) >= self.cap:
                complete = total <= self.cap
                break
            if not batch or offset >= total:
                break
        return FetchResult(self.dedupe(jobs)[: self.cap], complete=complete)

    def enrich(self, jobs: list[RawJob]) -> None:
        """Descriptions need one call per posting; only fetched for jobs that passed the filters."""
        for job in jobs[:60]:
            ref = (job.raw or {}).get("ref")
            if job.description or not ref:
                continue
            try:
                self.ctx.http.pace("smartrecruiters", 0.5)
                job.description = parse_smartrecruiters_detail(self.ctx.http.get_json(ref))
            except Exception as exc:  # a missing description must not fail the source
                self.ctx.log.warning("SmartRecruiters detail failed for %s: %s", job.source_job_id, exc)
