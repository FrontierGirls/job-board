import pytest

from frontier_ingest.classify import (
    classify_geography,
    classify_opportunity_type,
    classify_seniority,
    detect_region,
    extract_eligibility,
    match_role_family,
    remote_uk_eligibility,
)
from frontier_ingest.models import RawJob


def raw(**kw) -> RawJob:
    base = dict(source_job_id="1", title="Business Analyst", apply_url="https://x.example/1")
    base.update(kw)
    return RawJob(**base)


def test_role_families_load_from_migration(families):
    assert len(families) == 13
    names = {f.name for f in families}
    assert {"AI Adoption & Implementation", "No-Code & Low-Code", "Early Careers"} <= names


@pytest.mark.parametrize("location, expected", [
    ("London", "london"),
    ("Canary Wharf, East London", "london"),
    ("Croydon, Surrey", "london"),
    ("Manchester, Greater Manchester", "north_west"),
    ("Salford Quays", "north_west"),
    ("Liverpool", "north_west"),
    ("Preston, Lancashire", "north_west"),
    ("Bury St Edmunds, Suffolk", "uk_other"),
    ("Chester-le-Street, County Durham", "uk_other"),
    ("Birmingham", "uk_other"),
    ("Belfast, Northern Ireland", "uk_other"),
    ("Dublin, Ireland", "outside_uk"),
    ("Berlin", "outside_uk"),
    ("New York, NY", "outside_uk"),
    ("", "unknown"),
    ("Flexible", "unknown"),
])
def test_detect_region(location, expected):
    assert detect_region(location) == expected


@pytest.mark.parametrize("parts, expected", [
    (["UK"], "yes"),
    (["United Kingdom", "Ireland"], "yes"),
    (["Worldwide"], "yes"),
    (["Anywhere in the World"], "yes"),
    (["UK, Ireland"], "yes"),
    (["USA Only"], "no"),
    (["US, Canada"], "no"),
    (["LATAM"], "no"),
    (["Ireland"], "no"),
    (["Europe"], "unknown"),
    (["EMEA"], "unknown"),
    (["CET +/- 2 hours"], "unknown"),
    (["Europe", "USA"], "unknown"),
    ([], "unknown"),
    (["Remote"], "unknown"),
    # A location naming a non-UK country decides, even with an unrecognised city/state in it.
    (["New York, United States", "Pennsylvania, United States"], "no"),
    (["California, United States"], "no"),
    (["Somewhere, Germany", "Paris, France"], "no"),
    # ...but never when the UK, worldwide or a vague region is involved.
    (["Germany", "United Kingdom"], "yes"),
    (["Somewhere, Europe"], "unknown"),
    (["New York, United States", "Europe"], "unknown"),
    (["Springfield"], "unknown"),
])
def test_remote_uk_eligibility(parts, expected):
    assert remote_uk_eligibility(parts) == expected


def test_geography_remote_and_onsite():
    g = classify_geography(raw(location="Remote - UK", remote=True, eligible_locations=["UK"]))
    assert (g.region, g.workplace_type, g.uk_eligibility) == ("uk_remote", "remote", "yes")
    g = classify_geography(raw(location="Europe", remote=True, eligible_locations=["Europe"]))
    assert (g.region, g.uk_eligibility) == ("unknown", "unknown")
    g = classify_geography(raw(location="London", description="Hybrid working: 2 days a week in the office"))
    assert (g.region, g.workplace_type, g.uk_eligibility) == ("london", "hybrid", "yes")
    g = classify_geography(raw(location="Leeds"))
    assert g.region == "uk_other"
    g = classify_geography(raw(location="Somewhere", country_codes=["GB"]))
    assert g.region == "uk_other"
    g = classify_geography(raw(location="London", remote=True, eligible_locations=["London, UK"]))
    assert (g.region, g.workplace_type) == ("london", "remote")


@pytest.mark.parametrize("title, expected_family", [
    ("AI Implementation Analyst", "AI Adoption & Implementation"),
    ("Junior Business Analyst", "Business Analysis"),
    ("Project Co-ordinator", "Project Management"),
    ("Power Platform Developer", "No-Code & Low-Code"),
    ("Customer Success Associate", "Customer Success"),
    ("Technology Graduate Programme 2027", "Early Careers"),
    ("Responsible AI Analyst", "AI Governance"),
    ("Workflow Automation Analyst", "Automation"),
    ("AI Implementation Consultant", "AI Adoption & Implementation"),
    ("Data Analyst - Marketing", "Data & Analytics"),
])
def test_role_family_matching(families, title, expected_family):
    m = match_role_family(title, families)
    assert m is not None and m.family == expected_family


@pytest.mark.parametrize("title", ["Software Engineer", "Nurse", "Sales Executive", "Head Chef"])
def test_unrelated_titles_do_not_match(families, title):
    assert match_role_family(title, families) is None


def test_exact_title_detection(families):
    assert match_role_family("Business Analyst", families).exact_title is True
    assert match_role_family("Junior Business Analyst", families).exact_title is True
    assert match_role_family("Business Analyst - Payments", families).exact_title is False


@pytest.mark.parametrize("title, desc, hint, expected", [
    ("Senior Business Analyst", None, None, "senior"),
    ("Lead Data Analyst", None, None, "senior"),
    ("Head of Digital Transformation", None, None, "senior"),
    ("Junior Business Analyst", None, None, "junior"),
    ("AI Intern", None, None, "entry"),
    ("Technology Apprentice", None, None, "entry"),
    ("Business Analyst", "You will need 7+ years of experience.", None, "senior"),
    ("Business Analyst", "3+ years of relevant experience", None, "mid"),
    ("Business Analyst", "1-2 years of experience", None, "junior"),
    ("Business Analyst", None, "Mid-level", "mid"),
    ("Business Analyst", None, "Entry-level", "entry"),
    ("Business Analyst", None, None, "unknown"),
])
def test_seniority(title, desc, hint, expected):
    assert classify_seniority(raw(title=title, description=desc, seniority_hint=hint)) == expected


@pytest.mark.parametrize("title, etype, expected", [
    ("AI Intern", None, "internship"),
    ("Summer Internship - Data", None, "internship"),
    ("Industrial Placement - Technology", None, "placement"),
    ("Technology Apprentice", None, "apprenticeship"),
    ("AI Fellow", None, "fellowship"),
    ("Digital Graduate", None, "graduate"),
    ("Business Analyst (6 month contract)", None, "contract"),
    ("Business Analyst", "contract", "contract"),
    ("No-Code Developer", "Freelance", "freelance"),
    ("Business Analyst", "Full Time", "job"),
])
def test_opportunity_type(title, etype, expected):
    assert classify_opportunity_type(raw(title=title, employment_type=etype)) == expected


def test_eligibility_and_sponsorship_extraction():
    notes, sponsor = extract_eligibility(
        "We love AI. You must have the right to work in the UK. We are unable to offer visa sponsorship. "
        "Requires SC clearance. Free snacks.")
    assert sponsor == "not_offered"
    assert "right to work in the UK" in notes
    assert "SC clearance" in notes
    assert "snacks" not in notes
    assert extract_eligibility("Visa sponsorship is available for this role.")[1] == "offered"
    assert extract_eligibility("A great job.") == (None, "unknown")
    assert extract_eligibility(None) == (None, "unknown")


# --- European roles (15 Dec 2026: three Arbeitnow roles reached review as "location unclear") ---
from frontier_ingest.classify import classify_geography, title_region  # noqa: E402
from frontier_ingest.models import RawJob as _Raw  # noqa: E402


def _job(**kw):
    base = dict(source_job_id="x", title="Business Analyst", apply_url="https://x.example/1")
    base.update(kw)
    return _Raw(**base)


@pytest.mark.parametrize("location", [
    "Utrecht, Utrecht, Nederland", "Noordwijk", "Lyon", "Düsseldorf", "München", "Den Haag",
    "Cluj-Napoca", "Gothenburg, Sweden", "Wrocław", "Cork",
])
def test_european_places_are_outside_uk(location):
    assert classify_geography(_job(location=location)).region == "outside_uk"


def test_country_in_title_settles_an_unclear_remote_role():
    geo = classify_geography(_job(title="Customs AI Integration & Automation Engineer (France)",
                                  location="Remote job", remote=True, eligible_locations=["Remote job"]))
    assert geo.region == "outside_uk"
    assert title_region("Data Analyst - Berlin") == "outside_uk"
    assert title_region("Business Analyst (Manchester)") == "north_west"
    assert title_region("Automation Lead (Hybrid)") == "unknown"


def test_european_board_unclear_locations_are_not_uk_but_uk_places_are_kept():
    assert classify_geography(_job(location="Somewhere Small", non_uk_unless_stated=True)).region == "outside_uk"
    assert classify_geography(_job(location="London", non_uk_unless_stated=True)).region == "london"
    assert classify_geography(_job(location="Manchester", non_uk_unless_stated=True)).region == "north_west"
    # Other sources: an unclear location still goes to a person for review.
    assert classify_geography(_job(location="Somewhere Small")).region == "unknown"


@pytest.mark.parametrize("location,region", [
    ("London", "london"), ("Salford, Greater Manchester", "north_west"), ("Holland Park, London", "london"),
    ("Liverpool", "north_west"), ("Newcastle upon Tyne", "uk_other"), ("Nice, France", "outside_uk"),
])
def test_uk_places_unchanged(location, region):
    assert classify_geography(_job(location=location)).region == region


@pytest.mark.parametrize("location", ["Bury, Greater Manchester", "Wallasey", "Stretford", "Nantwich, Cheshire",
                                      "Carlisle", "Lancaster", "Chester"])
def test_north_west_towns(location):
    assert classify_geography(_job(location=location)).region == "north_west"


def test_bury_st_edmunds_is_not_north_west():
    assert classify_geography(_job(location="Bury St Edmunds, Suffolk")).region == "uk_other"
