"""Public remote-job boards: Arbeitnow, Himalayas, Remotive, Remote OK, We Work Remotely.

Several of these require a link back to the board and naming it as the
source. For those, apply_url is the board's own listing page (which links on
to the employer) and the source attribution is shown to Fellows.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any

from ..models import FetchResult, RawJob
from ..text import clean, format_salary, html_to_text, parse_iso_datetime, parse_rfc822, parse_unix
from .base import Connector


# ---------------------------------------------------------------------------
# Arbeitnow  https://www.arbeitnow.com/api/job-board-api
# ---------------------------------------------------------------------------

def parse_arbeitnow(payload: dict[str, Any]) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("data") or []:
        slug, url, title = r.get("slug"), r.get("url"), clean(r.get("title"))
        if not slug or not url or not title:
            continue
        remote = bool(r.get("remote"))
        location = clean(r.get("location"))
        jobs.append(RawJob(
            source_job_id=str(slug),
            title=title,
            apply_url=url,
            source_url=url,
            company=clean(r.get("company_name")),
            location=location,
            description=html_to_text(r.get("description")),
            posted_at=parse_unix(r.get("created_at")),
            remote=remote,
            eligible_locations=[location] if (remote and location) else [],
            employment_type=", ".join(r.get("job_types") or []) or None,
            tags=[t for t in (r.get("tags") or []) if isinstance(t, str)],
            # Arbeitnow lists jobs in Europe (mainly Germany): unless a UK place is named, it is not UK.
            non_uk_unless_stated=True,
            raw={k: r.get(k) for k in ("slug", "created_at", "location", "remote", "job_types")},
        ))
    return jobs


class ArbeitnowConnector(Connector):
    name = "arbeitnow"
    BASE = "https://www.arbeitnow.com/api/job-board-api"

    def fetch(self) -> FetchResult:
        jobs: list[RawJob] = []
        for page in range(1, int(self.config.get("max_pages", 5)) + 1):
            self.ctx.http.pace("arbeitnow", 1.0)
            payload = self.ctx.http.get_json(self.BASE, params={"page": page})
            batch = parse_arbeitnow(payload)
            jobs.extend(batch)
            if not batch or not (payload.get("links") or {}).get("next") or len(jobs) >= self.cap:
                break
        return FetchResult(self.dedupe(jobs)[: self.cap], complete=False)


# ---------------------------------------------------------------------------
# Himalayas  https://himalayas.app/api
# ---------------------------------------------------------------------------

def parse_himalayas(payload: dict[str, Any]) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("jobs") or []:
        link = r.get("applicationLink")
        job_id = str(r.get("guid") or link or "").strip()
        title = clean(r.get("title"))
        if not job_id or not link or not title:
            continue
        restrictions = [x for x in (r.get("locationRestrictions") or []) if isinstance(x, str)]
        seniority = r.get("seniority")
        jobs.append(RawJob(
            source_job_id=job_id,
            title=title,
            apply_url=link,
            source_url=link,
            company=clean(r.get("companyName")),
            location=", ".join(restrictions) or None,
            description=html_to_text(r.get("description") or r.get("excerpt")),
            posted_at=parse_unix(r.get("pubDate")),
            # expiryDate is when Himalayas stops showing the listing, not an
            # application deadline, so it is NOT used as a deadline.
            salary=format_salary(r.get("minSalary"), r.get("maxSalary"), r.get("currency") or "USD"),
            remote=True,
            eligible_locations=restrictions,
            employment_type=clean(r.get("employmentType")),
            seniority_hint=", ".join(seniority) if isinstance(seniority, list) else clean(seniority),
            tags=[c for c in (r.get("categories") or []) if isinstance(c, str)],
            raw={k: r.get(k) for k in ("guid", "pubDate", "expiryDate", "locationRestrictions", "seniority",
                                       "employmentType", "companySlug")},
        ))
    return jobs


class HimalayasConnector(Connector):
    name = "himalayas"
    BASE = "https://himalayas.app/jobs/api"

    def fetch(self) -> FetchResult:
        cutoff = datetime.now(timezone.utc) - timedelta(days=self.ctx.settings.freshness_days)
        jobs: list[RawJob] = []
        limit = 20
        for page in range(int(self.config.get("max_pages", 10))):
            self.ctx.http.pace("himalayas", 1.0)
            payload = self.ctx.http.get_json(self.BASE, params={"limit": limit, "offset": page * limit})
            batch = parse_himalayas(payload)
            jobs.extend(batch)
            dated = [j.posted_at for j in batch if j.posted_at]
            if len(batch) < limit or len(jobs) >= self.cap or (dated and max(dated) < cutoff):
                break
        return FetchResult(self.dedupe(jobs)[: self.cap], complete=False)


# ---------------------------------------------------------------------------
# Remotive  https://remotive.com/api/remote-jobs
# ---------------------------------------------------------------------------

def parse_remotive(payload: dict[str, Any]) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("jobs") or []:
        job_id, url, title = r.get("id"), r.get("url"), clean(r.get("title"))
        if not job_id or not url or not title:
            continue
        loc = clean(r.get("candidate_required_location"))
        jobs.append(RawJob(
            source_job_id=str(job_id),
            title=title,
            apply_url=url,  # Remotive asks for a link back to its listing
            source_url=url,
            company=clean(r.get("company_name")),
            location=loc,
            description=html_to_text(r.get("description")),
            posted_at=parse_iso_datetime(r.get("publication_date")),
            salary=clean(r.get("salary")),
            remote=True,
            eligible_locations=[loc] if loc else [],
            employment_type=clean(r.get("job_type")),
            tags=[t for t in (r.get("tags") or []) if isinstance(t, str)],
            raw={k: r.get(k) for k in ("id", "publication_date", "candidate_required_location", "job_type", "category")},
        ))
    return jobs


class RemotiveConnector(Connector):
    name = "remotive"
    BASE = "https://remotive.com/api/remote-jobs"

    def fetch(self) -> FetchResult:
        params = {"limit": self.cap}
        if self.config.get("category"):
            params["category"] = self.config["category"]
        payload = self.ctx.http.get_json(self.BASE, params=params)
        return FetchResult(self.dedupe(parse_remotive(payload))[: self.cap], complete=False)


# ---------------------------------------------------------------------------
# Remote OK  https://remoteok.com/api
# ---------------------------------------------------------------------------

def parse_remoteok(payload: list[Any]) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload or []:
        if not isinstance(r, dict) or not r.get("id"):
            continue  # the first element is a legal notice
        url = r.get("url") or (f"https://remoteok.com/remote-jobs/{r['slug']}" if r.get("slug") else None)
        title = clean(r.get("position"))
        if not url or not title:
            continue
        loc = clean(r.get("location"))
        jobs.append(RawJob(
            source_job_id=str(r["id"]),
            title=title,
            apply_url=url,  # Remote OK terms: link back to the Remote OK listing
            source_url=url,
            company=clean(r.get("company")),
            location=loc,
            description=html_to_text(r.get("description")),
            posted_at=parse_iso_datetime(r.get("date")) or parse_unix(r.get("epoch")),
            salary=format_salary(r.get("salary_min"), r.get("salary_max"), "USD"),
            remote=True,
            eligible_locations=[loc] if loc else [],
            tags=[t for t in (r.get("tags") or []) if isinstance(t, str)],
            raw={k: r.get(k) for k in ("id", "slug", "date", "epoch", "location", "apply_url")},
        ))
    return jobs


class RemoteOkConnector(Connector):
    name = "remoteok"
    BASE = "https://remoteok.com/api"

    def fetch(self) -> FetchResult:
        payload = self.ctx.http.get_json(self.BASE)
        return FetchResult(self.dedupe(parse_remoteok(payload))[: self.cap], complete=False)


# ---------------------------------------------------------------------------
# We Work Remotely (RSS)  https://weworkremotely.com/remote-job-rss-feed
# ---------------------------------------------------------------------------

def parse_wwr(xml_text: str) -> list[RawJob]:
    jobs: list[RawJob] = []
    root = ET.fromstring(xml_text)
    for item in root.iter("item"):
        def text(tag: str) -> str | None:
            el = item.find(tag)
            return el.text.strip() if el is not None and el.text else None

        link = text("link")
        raw_title = clean(text("title"))
        guid = text("guid") or link
        if not link or not raw_title or not guid:
            continue
        company, _, title = raw_title.partition(": ")
        if not title:
            company, title = None, raw_title
        region = clean(text("region"))
        country = clean(text("country"))
        jobs.append(RawJob(
            source_job_id=guid,
            title=title.strip(),
            apply_url=link,
            source_url=link,
            company=(company or "").strip() or None,
            location=", ".join(filter(None, [region, country])) or None,
            description=html_to_text(text("description")),
            posted_at=parse_rfc822(text("pubDate")),
            remote=True,
            eligible_locations=[x for x in (region, country) if x],
            employment_type=clean(text("type")),
            tags=[x for x in [clean(text("category"))] if x],
            raw={"guid": guid, "pubDate": text("pubDate"), "region": region, "country": country},
        ))
    return jobs


class WeWorkRemotelyConnector(Connector):
    name = "weworkremotely"

    def fetch(self) -> FetchResult:
        feeds = self.config.get("feeds") or ["https://weworkremotely.com/remote-jobs.rss"]
        jobs: list[RawJob] = []
        for feed in feeds:
            self.ctx.http.pace("weworkremotely", 1.0)
            jobs.extend(parse_wwr(self.ctx.http.get_text(feed, headers={"Accept": "application/rss+xml, application/xml"})))
        return FetchResult(self.dedupe(jobs)[: self.cap], complete=False)
