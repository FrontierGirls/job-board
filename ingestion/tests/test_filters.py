from datetime import date, timedelta

from conftest import NOW, load

from frontier_ingest.connectors.ats import parse_greenhouse
from frontier_ingest.connectors.remote_boards import parse_himalayas, parse_remotive, parse_wwr
from frontier_ingest.connectors.search_apis import parse_adzuna, parse_reed
from frontier_ingest.filters import Settings, evaluate
from frontier_ingest.models import RawJob, Source

SRC = Source("src-1", "test", "Test", "test", {}, "Jobs by Test")
SETTINGS = Settings()


def decide(job, families):
    return evaluate(job, families, SETTINGS, SRC, NOW)


def raw(**kw) -> RawJob:
    base = dict(source_job_id="1", title="Business Analyst", apply_url="https://x.example/1",
                location="London", posted_at=NOW - timedelta(days=2))
    base.update(kw)
    return RawJob(**base)


def test_keeps_matching_london_role_and_flags_unknown_deadline(families):
    d = decide(raw(), families)
    assert d.keep
    assert d.job.region == "london"
    assert d.job.review_flags == ["unknown_deadline"]
    assert d.job.attribution == "Jobs by Test"
    assert 0 <= d.job.fit_score <= 100


def test_drop_reasons(families):
    assert decide(raw(title="Software Engineer"), families).reason == "role_family_not_matched"
    assert decide(raw(title="Senior Business Analyst"), families).reason == "too_senior"
    assert decide(raw(location="Birmingham"), families).reason == "uk_outside_target_regions"
    assert decide(raw(location="Berlin, Germany"), families).reason == "outside_uk"
    assert decide(raw(posted_at=NOW - timedelta(days=19)), families).reason == "too_old"
    assert decide(raw(deadline=NOW.date() + timedelta(days=6)), families).reason == "deadline_too_soon"
    assert decide(raw(apply_url="mailto:jobs@x.example"), families).reason == "missing_title_or_link"
    assert decide(raw(remote=True, eligible_locations=["USA Only"], location="USA Only"), families).reason == "outside_uk"


def test_boundaries(families):
    assert decide(raw(posted_at=NOW - timedelta(days=18) + timedelta(minutes=1)), families).keep
    assert decide(raw(deadline=NOW.date() + timedelta(days=7)), families).keep


def test_unknowns_are_flagged_not_invented(families):
    d = decide(raw(posted_at=None, location="Remote", remote=True, eligible_locations=["Europe"]), families)
    assert d.keep
    assert set(d.job.review_flags) == {"unknown_posting_date", "unknown_deadline", "uk_eligibility_unclear"}
    assert d.job.posted_at is None and d.job.deadline is None
    assert d.job.uk_eligibility == "unknown"
    d = decide(raw(location=None), families)
    assert "location_unclear" in d.job.review_flags


def test_fixture_end_to_end(families):
    adz = {j.source_job_id: decide(j, families) for j in parse_adzuna(load("adzuna.json"))}
    assert adz["4870001"].keep and adz["4870001"].job.sponsorship == "not_offered"
    assert adz["4870001"].job.workplace_type == "hybrid"
    assert adz["4870002"].keep and adz["4870002"].job.region == "north_west"
    assert adz["4870003"].reason == "too_senior"

    reed = {j.source_job_id: decide(j, families) for j in parse_reed(load("reed.json"))}
    assert reed["51000001"].keep and reed["51000001"].job.deadline == date(2027, 1, 4)
    assert reed["51000002"].reason == "deadline_too_soon"

    him = {j.title: decide(j, families) for j in parse_himalayas(load("himalayas.json"))}
    assert him["AI Operations Analyst"].keep and him["AI Operations Analyst"].job.region == "uk_remote"
    assert him["Product Analyst"].keep and "uk_eligibility_unclear" in him["Product Analyst"].job.review_flags

    rem = {j.title: decide(j, families) for j in parse_remotive(load("remotive.json"))}
    assert rem["Customer Success Associate"].keep
    assert rem["Data Analyst"].reason == "outside_uk"
    assert rem["Junior Product Manager"].reason == "too_old"

    wwr = {j.title: decide(j, families) for j in parse_wwr(load("weworkremotely.xml"))}
    assert wwr["AI Enablement Specialist"].keep
    assert wwr["Business Systems Analyst"].reason == "outside_uk"

    gh = {j.title: decide(j, families) for j in parse_greenhouse(load("greenhouse.json"), "Acme")}
    dta = gh["Digital Transformation Analyst"]
    assert dta.keep and dta.job.sponsorship == "offered" and dta.job.employer_verified_hint == "employer_ats"
    assert "unknown_posting_date" in gh["Business Analyst"].job.review_flags
    assert gh["Software Engineer"].reason == "role_family_not_matched"


def test_score_orders_better_fitting_roles_higher(families):
    core = decide(raw(title="AI Implementation Analyst", description="AI adoption and automation"), families).job
    weak = decide(raw(title="Data Analyst - Marketing", posted_at=None), families).job
    assert core.fit_score > weak.fit_score


def test_admin_region_and_type_settings(families):
    # Defaults are the agreed criteria.
    assert Settings().target_regions == ("london", "north_west", "uk_remote")
    # Admin adds the rest of the UK: Birmingham is kept; outside the UK still never is.
    wider = Settings.from_rows([{"key": "target_regions", "value": ["london", "north_west", "uk_remote", "uk_other"]}])
    assert evaluate(raw(location="Birmingham"), families, wider, SRC, NOW).keep
    assert evaluate(raw(location="Berlin, Germany"), families, wider, SRC, NOW).reason == "outside_uk"
    # Admin narrows to the North West only.
    nw = Settings.from_rows([{"key": "target_regions", "value": ["north_west"]}])
    assert evaluate(raw(location="London"), families, nw, SRC, NOW).reason == "uk_outside_target_regions"
    assert evaluate(raw(location="Manchester"), families, nw, SRC, NOW).keep
    # Unclear locations still go to review whatever is selected.
    assert evaluate(raw(location=None), families, nw, SRC, NOW).keep
    # A bad stored value can never widen the criteria (outside_uk ignored; empty keeps defaults).
    assert Settings.from_rows([{"key": "target_regions", "value": ["outside_uk"]}]).target_regions == \
        ("london", "north_west", "uk_remote")
    assert Settings.from_rows([{"key": "target_regions", "value": []}]).target_regions == \
        ("london", "north_west", "uk_remote")
    # Opportunity types.
    jobs_only = Settings.from_rows([{"key": "opportunity_types", "value": ["job"]}])
    assert evaluate(raw(title="Business Analyst Intern"), families, jobs_only, SRC, NOW).reason == \
        "opportunity_type_not_selected"
    assert evaluate(raw(), families, jobs_only, SRC, NOW).keep


def test_closing_date_in_advert_text_is_kept_and_flagged(families):
    d = decide(raw(description="Great role. Closing Date: Monday 4 January 2027. Interviews w/c 11 January."), families)
    assert d.keep
    assert d.job.deadline == date(2027, 1, 4)
    assert d.job.deadline_source == "advert_text"
    assert d.job.review_flags == ["deadline_from_advert"]


def test_closing_date_from_text_still_obeys_the_deadline_buffer(families):
    soon = (NOW + timedelta(days=3)).date()
    d = decide(raw(description=f"Applications close on {soon:%d/%m/%Y}."), families)
    assert not d.keep and d.reason == "deadline_too_soon"


def test_api_deadline_wins_over_text(families):
    d = decide(raw(deadline=date(2027, 2, 1), deadline_source="reed:expirationDate",
                   description="Closing date: 4 January 2027"), families)
    assert d.job.deadline == date(2027, 2, 1) and "deadline_from_advert" not in d.job.review_flags


def test_day_rate_contract_keeps_its_day_rate_and_extracted_details(families):
    # Adzuna-style feed: the day rate arrives annualised; the advert states the real rate.
    d = decide(raw(
        title="Automation Consultant",
        salary="£156,000",
        description=(
            "We are hiring an Automation Consultant on a 6 month initial contract at £600 per day outside IR35. "
            "You will have 3+ years of experience automating business processes. "
            "Must hold PRINCE2 Practitioner. Fluent Welsh speaker essential. "
            "AWS certification would be a bonus. Full-time, Monday to Friday."
        ),
    ), families)
    assert d.keep
    j = d.job
    assert j.salary == "£600 per day"
    assert (j.pay_min, j.pay_max, j.pay_currency, j.pay_period) == (600, None, "GBP", "day")
    assert j.opportunity_type == "contract" and j.employment_basis == "contract"
    assert j.working_hours == "full_time"
    assert (j.experience_min_years, j.experience_max_years) == (3, None)
    assert j.qualifications == ["PRINCE2"]
    assert j.languages == ["Welsh"]
    payload = j.to_payload()
    for key in ("pay_period", "qualifications", "languages", "experience_min_years", "employment_basis"):
        assert key in payload


def test_remote_role_uk_eligibility_from_the_advert_is_flagged_for_review(families):
    d = decide(raw(location="Remote", remote=True,
                   description="Fully remote. You must be based in the UK to apply."), families)
    assert d.keep and d.job.uk_eligibility == "yes" and d.job.region == "uk_remote"
    assert "uk_eligibility_from_advert" in d.job.review_flags
    assert decide(raw(location="Remote", remote=True,
                      description="Remote role. US residents only."), families).reason == "outside_uk"


def test_text_only_salary_is_kept_and_numbers_are_normalised(families):
    assert decide(raw(salary="Competitive"), families).job.salary == "Competitive"
    assert decide(raw(salary="£30,000–£35,000"), families).job.salary == "£30,000–£35,000 per year"


def test_fit_score_measures_fit_not_freshness(families):
    base = dict(title="AI Implementation Analyst", description="Help teams adopt AI tools and automation.")
    fresh = decide(raw(**base), families).job
    undated = decide(raw(**base, posted_at=None), families).job
    # Freshness and review flags (an unknown posting date is flagged) do not change fit.
    assert fresh.fit_score == undated.fit_score
    assert sum(fresh.fit_breakdown.values()) == fresh.fit_score


def test_fit_score_penalises_seniority_experience_and_barriers(families):
    junior = decide(raw(title="Junior AI Implementation Analyst",
                        description="Help teams adopt AI tools. 1 year of experience required."), families).job
    demanding = decide(raw(title="AI Implementation Analyst",
                           description="Help teams adopt AI tools. You must have at least 4 years of experience. "
                                       "You must hold SC clearance. Fluent Welsh is essential."), families).job
    assert junior.fit_breakdown["level"] == 15 and junior.fit_breakdown["experience"] == 10
    assert demanding is not None and demanding.fit_breakdown["experience"] == 4
    assert demanding.fit_breakdown["barriers"] == -10
    assert junior.fit_score - demanding.fit_score >= 12


def test_ai_transformation_roles_outrank_generic_title_matches(families):
    generic = decide(raw(title="Product Analyst", description="Analyse product metrics and dashboards."), families).job
    ai = decide(raw(title="AI Implementation Analyst",
                    description="Lead AI adoption: automate workflows with Power Automate and Copilot, "
                                "drive change management and process improvement."), families).job
    assert ai.fit_score > generic.fit_score
