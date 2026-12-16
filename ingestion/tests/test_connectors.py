from datetime import date

from conftest import load

from frontier_ingest.connectors.ats import (
    parse_ashby,
    parse_greenhouse,
    parse_lever,
    parse_smartrecruiters,
    parse_smartrecruiters_detail,
)
from frontier_ingest.connectors.remote_boards import (
    parse_arbeitnow,
    parse_himalayas,
    parse_remoteok,
    parse_remotive,
    parse_wwr,
)
from frontier_ingest.connectors.search_apis import parse_adzuna, parse_reed


def test_adzuna_strips_html_and_discards_predicted_salaries():
    jobs = parse_adzuna(load("adzuna.json"))
    assert [j.source_job_id for j in jobs] == ["4870001", "4870002", "4870003"]
    first, second = jobs[0], jobs[1]
    assert first.title == "AI Implementation Analyst"
    assert first.salary == "£32,000–£38,000"
    assert second.salary is None, "salary_is_predicted=1 must be discarded"
    assert first.posted_at.isoformat().startswith("2026-12-11")
    assert first.company == "Northwind Consulting"
    assert "<b>" not in first.description


def test_reed_parses_uk_dates_and_closing_date():
    jobs = parse_reed(load("reed.json"))
    j = jobs[0]
    assert j.posted_at.date() == date(2026, 12, 10)
    assert j.deadline == date(2027, 1, 4)
    assert j.deadline_source == "reed:expirationDate"
    assert j.salary == "£26,000–£29,000"
    assert jobs[1].salary is None


def test_arbeitnow():
    jobs = parse_arbeitnow(load("arbeitnow.json"))
    assert jobs[0].remote is False and jobs[0].location == "Berlin"
    assert jobs[1].remote is True and jobs[1].eligible_locations == ["United Kingdom"]


def test_himalayas_never_uses_expiry_as_deadline():
    jobs = parse_himalayas(load("himalayas.json"))
    assert all(j.deadline is None for j in jobs)
    assert jobs[0].eligible_locations == ["United Kingdom", "Ireland"]
    assert jobs[0].seniority_hint == "Mid-level"


def test_remotive_links_back_to_listing():
    jobs = parse_remotive(load("remotive.json"))
    assert jobs[0].apply_url.startswith("https://remotive.com/")
    assert jobs[0].eligible_locations == ["UK, Ireland"]
    assert jobs[0].salary == "£28k - £32k"


def test_remoteok_skips_legal_notice_and_links_back():
    jobs = parse_remoteok(load("remoteok.json"))
    assert len(jobs) == 1
    assert jobs[0].apply_url.startswith("https://remoteok.com/remote-jobs/")
    assert jobs[0].salary is None  # zero salaries are not real


def test_wwr_splits_company_and_title():
    jobs = parse_wwr(load("weworkremotely.xml"))
    assert jobs[0].company == "Brightline"
    assert jobs[0].title == "AI Enablement Specialist"
    assert jobs[0].eligible_locations == ["Anywhere in the World", "United Kingdom"]
    assert jobs[0].posted_at.date() == date(2026, 12, 11)


def test_greenhouse_never_uses_updated_at_as_posting_date():
    jobs = parse_greenhouse(load("greenhouse.json"), "Acme")
    assert jobs[0].posted_at.date() == date(2026, 12, 8)          # first_published
    assert jobs[0].source_updated_at.date() == date(2026, 12, 14)  # kept separately
    assert jobs[1].posted_at is None                               # no first_published -> unknown
    assert jobs[0].employer_ats is True
    assert "digital transformation" in jobs[0].description and "<" not in jobs[0].description


def test_lever():
    jobs = parse_lever(load("lever.json"), "Acme")
    j = jobs[0]
    assert j.apply_url.endswith("/apply")
    assert j.workplace_hint == "hybrid"
    assert j.country_codes == ["GB"]
    assert j.posted_at.date() == date(2026, 12, 10)
    assert "1-2 years of experience" in j.description
    assert j.salary == "£35,000–£42,000 per year"


def test_ashby_skips_unlisted():
    jobs = parse_ashby(load("ashby.json"), "Acme")
    assert [j.source_job_id for j in jobs] == ["f00-1"]
    assert jobs[0].workplace_hint == "hybrid"
    assert jobs[0].salary == "£40K – £48K"


def test_smartrecruiters():
    jobs = parse_smartrecruiters(load("smartrecruiters.json"), "Acme")
    j = jobs[0]
    assert j.apply_url == "https://jobs.smartrecruiters.com/Acme/744000012345678"
    assert j.country_codes == ["GB"]
    assert j.seniority_hint == "entry_level"
    detail = parse_smartrecruiters_detail(load("smartrecruiters_detail.json"))
    assert "MediaCity" in detail and "right to work" in detail


def test_greenhouse_offices_never_override_the_stated_location():
    # 16 Dec 2026: Greenhouse "offices" list every linked office; a Copenhagen role was classed as London.
    from frontier_ingest.classify import classify_geography
    payload = {"jobs": [
        {"id": 1, "title": "Data Analyst", "absolute_url": "https://x.example/1", "location": {"name": "Copenhagen"},
         "offices": [{"name": "Copenhagen"}, {"name": "London"}]},
        {"id": 2, "title": "Data Analyst", "absolute_url": "https://x.example/2", "location": {"name": "London"},
         "offices": [{"name": "Copenhagen"}, {"name": "London"}]},
        {"id": 3, "title": "CSM", "absolute_url": "https://x.example/3", "location": {"name": "Remote - France"},
         "offices": [{"name": "London - UK2"}]},
        {"id": 4, "title": "CSM", "absolute_url": "https://x.example/4", "location": {"name": "Remote - UK"},
         "offices": [{"name": "London - UK2"}]},
        {"id": 5, "title": "Consultant", "absolute_url": "https://x.example/5", "location": {"name": "Remote - US"},
         "offices": [{"name": "Remote - CA"}]},
        {"id": 6, "title": "Analyst", "absolute_url": "https://x.example/6", "location": {"name": ""},
         "offices": [{"name": "Manchester"}]},
        {"id": 7, "title": "Analyst", "absolute_url": "https://x.example/7", "location": {"name": "São Paulo"}},
    ]}
    regions = [classify_geography(j).region for j in parse_greenhouse(payload, "Acme")]
    assert regions == ["outside_uk", "london", "outside_uk", "uk_remote", "outside_uk", "north_west", "outside_uk"]
    assert all(j.eligible_locations == [] for j in parse_greenhouse(payload, "Acme"))
