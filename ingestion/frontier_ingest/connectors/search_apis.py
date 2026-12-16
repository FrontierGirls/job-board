"""Keyword-search job APIs: Adzuna and Reed.

Both first search each enabled priority employer (Adzuna by its documented `company` parameter, Reed by
keyword), keeping only adverts whose company name is one of that employer's names, then search once per
(role-family search term x configured location).
Search results are partial by nature, so complete_listing is False: a job
missing from this week's results is NOT treated as closed.
"""

from __future__ import annotations

from typing import Any

from ..employers import EmployerSearch, keyword_filter
from ..http import HttpError
from ..models import FetchResult, RawJob
from ..text import clean, format_salary, html_to_text, parse_iso_datetime, parse_uk_date
from .base import Connector


# ---------------------------------------------------------------------------
# Adzuna  https://developer.adzuna.com/
# ---------------------------------------------------------------------------

def parse_adzuna(payload: dict[str, Any]) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("results") or []:
        job_id = str(r.get("id") or "").strip()
        url = r.get("redirect_url")
        title = clean(r.get("title"))
        if not job_id or not url or not title:
            continue
        location = r.get("location") or {}
        area = [a for a in (location.get("area") or []) if isinstance(a, str)]
        display = clean(location.get("display_name"))
        # Adzuna predicts salaries for many adverts; only keep employer-stated ones.
        salary = None
        if str(r.get("salary_is_predicted", "1")) == "0":
            salary = format_salary(r.get("salary_min"), r.get("salary_max"), "GBP")
        jobs.append(RawJob(
            source_job_id=job_id,
            title=title,
            apply_url=url,
            source_url=url,
            company=clean((r.get("company") or {}).get("display_name")),
            location=display or (", ".join(reversed(area[1:])) or None),
            description=html_to_text(r.get("description")),
            posted_at=parse_iso_datetime(r.get("created")),
            salary=salary,
            country_codes=["GB"],
            eligible_locations=[", ".join(area)] if area else [],
            employment_type=" ".join(filter(None, [r.get("contract_type"), r.get("contract_time")])) or None,
            raw={k: r.get(k) for k in ("id", "created", "contract_type", "contract_time", "category", "location",
                                       "salary_min", "salary_max", "salary_is_predicted", "adref")},
        ))
    return jobs


class AdzunaConnector(Connector):
    name = "adzuna"
    BASE = "https://api.adzuna.com/v1/api/jobs/{country}/search/{page}"

    def fetch(self) -> FetchResult:
        app_id = self.ctx.secret("ADZUNA_APP_ID")
        app_key = self.ctx.secret("ADZUNA_APP_KEY")
        country = self.config.get("country", "gb")
        locations = self.config.get("locations") or ["London", "North West England"]
        per_page = int(self.config.get("results_per_page", 50))
        pages = int(self.config.get("max_pages_per_query", 1))
        interval = float(self.config.get("min_seconds_between_calls", 2.5))  # Adzuna: 25 calls/minute

        jobs: list[RawJob] = []
        notes: list[str] = []
        self.priority_searches: list[EmployerSearch] = []
        if self.config.get("priority_search", True):
            jobs.extend(self._search_priority_employers(app_id, app_key, country, interval))
        priority_count = len(jobs)  # priority adverts do not use up the keyword searches' listing cap

        errors = 0
        calls = 0
        for term in self.ctx.search_terms():
            for where in locations:
                for page in range(1, pages + 1):
                    if len(jobs) - priority_count >= self.cap:
                        notes.append(f"Stopped at the {self.cap}-listing cap")
                        return FetchResult(self.dedupe(jobs)[: self.cap + priority_count], complete=False, notes=notes)
                    if not self.ctx.can_call("adzuna"):
                        notes.append("Stopped: the Adzuna call allowance for this run was reached")
                        return FetchResult(self.dedupe(jobs), complete=False, notes=notes[:10])
                    self.ctx.http.pace("adzuna", interval)
                    calls += 1
                    try:
                        payload = self.ctx.http.get_json(
                            self.BASE.format(country=country, page=page),
                            params={
                                "app_id": app_id, "app_key": app_key, "what": term, "where": where,
                                "results_per_page": per_page, "max_days_old": self.ctx.settings.freshness_days,
                                "sort_by": "date",
                            },
                        )
                    except HttpError as exc:
                        errors += 1
                        notes.append(f"{term} / {where}: {exc}")
                        if errors >= 3 and errors == calls:
                            raise  # nothing is working (bad keys, outage): fail the source
                        break
                    batch = parse_adzuna(payload)
                    jobs.extend(batch)
                    if len(batch) < per_page:
                        break
        return FetchResult(self.dedupe(jobs), complete=False, notes=notes[:10])

    def _search_priority_employers(self, app_id: str, app_key: str, country: str, interval: float) -> list[RawJob]:
        """One search per enabled priority employer by Adzuna's `company` parameter (canonical company name).

        Adverts are kept only when their company verifies as that employer; with the keyword filter on,
        Adzuna's `what_or` narrows results to adverts using the role families' words.
        """
        per_page = int(self.config.get("priority_results_per_page", 50))
        pages = int(self.config.get("priority_max_pages", 2))
        what_or = keyword_filter(self.ctx.search_terms()) if self.config.get("priority_keyword_filter", True) else ""
        found: list[RawJob] = []
        for emp in self.ctx.priority_employers:
            if "adzuna" not in emp.methods or not emp.adzuna_company:
                continue
            search = EmployerSearch(emp.id, emp.name, "adzuna")
            self.priority_searches.append(search)
            pages_ok = 0
            for page in range(1, pages + 1):
                if not self.ctx.can_call("adzuna"):
                    if pages_ok == 0:
                        search.status = "budget_exhausted"
                    search.note = "Stopped: the Adzuna call allowance for this run was reached"
                    break
                self.ctx.http.pace("adzuna", interval)
                before = self.ctx.calls_made("adzuna")
                params: dict[str, Any] = {
                    "app_id": app_id, "app_key": app_key, "company": emp.adzuna_company,
                    "results_per_page": per_page, "max_days_old": self.ctx.settings.freshness_days,
                    "sort_by": "date",
                }
                if what_or:
                    params["what_or"] = what_or
                try:
                    payload = self.ctx.http.get_json(self.BASE.format(country=country, page=page), params=params)
                except HttpError as exc:
                    search.calls += self.ctx.calls_made("adzuna") - before
                    if pages_ok == 0:
                        search.status = "company_not_recognised" if "HTTP 400" in str(exc) else "error"
                    search.note = (f'Adzuna does not recognise the company "{emp.adzuna_company}"'
                                   if "HTTP 400" in str(exc) else str(exc))[:300]
                    break
                search.calls += self.ctx.calls_made("adzuna") - before
                pages_ok += 1
                batch = parse_adzuna(payload)
                for job in batch:
                    if emp.matches(job.company):
                        search.found += 1
                        search.job_ids.append(job.source_job_id)
                        found.append(job)
                    else:
                        search.mismatched += 1
                if len(batch) < per_page:
                    break
        return found


# ---------------------------------------------------------------------------
# Reed  https://www.reed.co.uk/developers/jobseeker
# ---------------------------------------------------------------------------

def parse_reed(payload: dict[str, Any]) -> list[RawJob]:
    jobs: list[RawJob] = []
    for r in payload.get("results") or []:
        job_id = str(r.get("jobId") or "").strip()
        url = r.get("jobUrl")
        title = clean(r.get("jobTitle"))
        if not job_id or not url or not title:
            continue
        posted = parse_uk_date(r.get("date"))
        deadline = parse_uk_date(r.get("expirationDate"))
        jobs.append(RawJob(
            source_job_id=job_id,
            title=title,
            apply_url=url,
            source_url=url,
            company=clean(r.get("employerName")),
            location=clean(r.get("locationName")),
            description=html_to_text(r.get("jobDescription")),
            posted_at=parse_iso_datetime(posted.isoformat()) if posted else None,
            deadline=deadline,
            deadline_source="reed:expirationDate" if deadline else None,
            salary=format_salary(r.get("minimumSalary"), r.get("maximumSalary"), r.get("currency") or "GBP"),
            country_codes=["GB"],
            raw={k: r.get(k) for k in ("jobId", "employerId", "date", "expirationDate", "locationName",
                                       "minimumSalary", "maximumSalary", "currency", "applications")},
        ))
    return jobs


class ReedConnector(Connector):
    name = "reed"
    BASE = "https://www.reed.co.uk/api/1.0/search"

    def fetch(self) -> FetchResult:
        key = self.ctx.secret("REED_API_KEY")
        locations = self.config.get("locations") or [{"name": "London", "distance": 15}]
        take = int(self.config.get("results_to_take", 100))
        interval = float(self.config.get("min_seconds_between_calls", 0.5))

        jobs: list[RawJob] = []
        notes: list[str] = []
        self.priority_searches: list[EmployerSearch] = []
        if self.config.get("priority_search", True):
            jobs.extend(self._search_priority_employers(key, interval))
        errors = 0
        calls = 0
        for term in self.ctx.search_terms():
            for loc in locations:
                if len(jobs) >= self.cap:
                    notes.append(f"Stopped at the {self.cap}-listing cap")
                    return FetchResult(self.dedupe(jobs)[: self.cap], complete=False, notes=notes)
                self.ctx.http.pace("reed", interval)
                calls += 1
                try:
                    payload = self.ctx.http.get_json(
                        self.BASE,
                        params={"keywords": term, "locationName": loc.get("name"),
                                "distanceFromLocation": loc.get("distance", 10), "resultsToTake": take},
                        auth=(key, ""),
                    )
                except HttpError as exc:
                    errors += 1
                    notes.append(f"{term} / {loc.get('name')}: {exc}")
                    if errors >= 3 and errors == calls:
                        raise
                    continue
                jobs.extend(parse_reed(payload))
        return FetchResult(self.dedupe(jobs), complete=False, notes=notes[:10])

    def _search_priority_employers(self, key: str, interval: float) -> list[RawJob]:
        """Reed has no company filter: search by keyword and keep only adverts whose employerName verifies."""
        take = int(self.config.get("priority_results_to_take", 100))
        found: list[RawJob] = []
        for emp in self.ctx.priority_employers:
            if "reed" not in emp.methods:
                continue
            search = EmployerSearch(emp.id, emp.name, "reed")
            self.priority_searches.append(search)
            if not self.ctx.can_call("reed"):
                search.status = "budget_exhausted"
                continue
            self.ctx.http.pace("reed", interval)
            before = self.ctx.calls_made("reed")
            try:
                payload = self.ctx.http.get_json(
                    self.BASE, params={"keywords": emp.reed_keywords or emp.name, "resultsToTake": take}, auth=(key, ""))
            except HttpError as exc:
                search.calls = self.ctx.calls_made("reed") - before
                search.status, search.note = "error", str(exc)[:300]
                continue
            search.calls = self.ctx.calls_made("reed") - before
            for job in parse_reed(payload):
                if emp.matches(job.company):
                    search.found += 1
                    search.job_ids.append(job.source_job_id)
                    found.append(job)
                else:
                    search.mismatched += 1
        return found
