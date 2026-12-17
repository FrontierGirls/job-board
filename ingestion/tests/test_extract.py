"""Structured details read from advert text (frontier_ingest.extract)."""

import pytest

from frontier_ingest.extract import (
    employment_basis,
    experience_years,
    languages,
    pay_from_text,
    qualifications,
    remote_uk_statement,
    resolve_pay,
    working_hours,
)


@pytest.mark.parametrize("text, lo, hi, label", [
    ("You will have 3+ years of experience in business analysis.", 3, None, "3+ years"),
    ("Requirements: 2-4 years' experience delivering automation projects.", 2, 4, "2–4 years"),
    ("At least two years of relevant experience is essential.", 2, None, "2+ years"),
    ("Minimum of 5 years experience in a similar role.", 5, None, "5+ years"),
    ("Experience: 1 to 2 years in a data team.", 1, 2, "1–2 years"),
    ("You'll bring 3 years of hands-on commercial experience with Power Automate.", 3, None, "3+ years"),
    ("Up to 2 years of experience - ideal for early careers.", None, 2, "Up to 2 years"),
    # Not requirements
    ("We have been helping clients for over 20 years. Experience is not required.", None, None, None),
    ("5+ years of experience with SAP would be a bonus.", None, None, None),
    ("Our company was founded 12 years ago and has deep experience.", None, None, None),
    ("A two-year programme that gives you experience across the business.", None, None, None),
])
def test_experience_years(text, lo, hi, label):
    e = experience_years(text)
    assert (e.min_years, e.max_years, e.label) == (lo, hi, label)


def test_experience_takes_the_lowest_stated_requirement():
    text = "3+ years of experience in analysis. 5 years experience in consulting is essential."
    assert experience_years(text).min_years == 3


def test_qualifications_mandatory_only():
    text = (
        "Essential: a degree in Computer Science or equivalent. You must hold PRINCE2 Foundation. "
        "Nice to have: AWS Certified Solutions Architect. Candidates must be able to obtain SC clearance. "
        "A full UK driving licence is required. We expect a high level of ownership."
    )
    assert qualifications(text) == ["Bachelor's degree", "PRINCE2", "Security clearance (SC)", "Driving licence"]


def test_qualifications_skip_desirable_and_level_wording():
    assert qualifications("A Lean Six Sigma qualification would be an advantage. A level of autonomy.") == []
    assert qualifications("Requires a Master's degree in Data Science.") == ["Master's degree"]
    assert qualifications("You must hold CompTIA Security+ certification.") == ["Security certification"]
    assert qualifications("No degree required - we value potential.") == []


@pytest.mark.parametrize("text, expected", [
    ("Fluent Welsh speaker essential.", ["Welsh"]),
    ("Business-level German and fluent English are required.", ["German", "English"]),
    ("You'll need excellent written and spoken English.", ["English"]),
    ("Experience with Python and SQL. Fluency in Spanish would be a plus.", []),
    ("Work with our French subsidiary on automation.", []),
    ("BSL users and speakers welcome to apply; BSL proficiency is required for this role.", ["British Sign Language"]),
])
def test_languages(text, expected):
    assert languages(text) == expected


@pytest.mark.parametrize("etype, title, text, hours, basis", [
    ("Full Time", "Automation Analyst", "", "full_time", "unknown"),
    ("permanent full_time", "Business Analyst", "", "full_time", "permanent"),
    (None, "AI Consultant (Contract)", "Outside IR35, £600 per day, 6 month initial contract.", "unknown", "contract"),
    (None, "Data Analyst", "This is a 12-month fixed term contract, 37.5 hours per week.", "full_time", "fixed_term"),
    (None, "Project Coordinator", "Part-time, 3 days a week. Permanent role.", "part_time", "permanent"),
    ("Freelance", "Prompt Engineer", "", "unknown", "freelance"),
    (None, "Digital Assistant", "Temporary role covering a busy period.", "unknown", "temporary"),
])
def test_employment_type(etype, title, text, hours, basis):
    assert working_hours(etype, title, text) == hours
    assert employment_basis(etype, title, text) == basis


@pytest.mark.parametrize("text, label, period", [
    ("Rate: £600 per day (outside IR35).", "£600 per day", "day"),
    ("£550 - £650/day inside IR35", "£550–£650 per day", "day"),
    ("Paying £500-600 p/d for the right contractor", "£500–£600 per day", "day"),
    ("£45 per hour, 3 months", "£45 per hour", "hour"),
    ("Salary: £32,000 - £38,000 per annum plus benefits", "£32,000–£38,000 per year", "year"),
    ("Up to £45k + bonus", "£45,000 per year", "year"),
    ("€55,000 a year", "€55,000 per year", "year"),
    ("We have 600 employees and £5 coffee.", None, None),
])
def test_pay_from_text(text, label, period):
    p = pay_from_text(text)
    assert (p.label if p else None) == label
    assert (p.period if p else None) == period


def test_day_rate_in_the_advert_beats_an_annualised_feed_salary():
    # Feeds such as Adzuna annualise day rates: £600 a day arrives as £156,000.
    pay, flags = resolve_pay("£156,000", "AI Delivery Consultant", "Contract role at £600 per day outside IR35.", "contract")
    assert pay.label == "£600 per day" and pay.period == "day"
    assert flags == []


def test_feed_rate_without_period_uses_the_advert_wording():
    pay, flags = resolve_pay("£500–£600", "Automation Contractor", "Competitive day rate, 6 months.", "contract")
    assert pay.label == "£500–£600 per day"
    assert flags == []


def test_feed_rate_without_any_wording_is_inferred_and_flagged():
    pay, flags = resolve_pay("£450", "Automation Contractor", "Six month engagement.", "contract")
    assert pay.label == "£450 per day"
    assert flags == ["pay_period_inferred"]


def test_annual_salary_stays_annual():
    pay, flags = resolve_pay("£30,000–£35,000", "Junior Analyst", "A permanent role.", "permanent")
    assert pay.label == "£30,000–£35,000 per year" and flags == []


def test_unclear_small_feed_amount_is_flagged_not_shown_as_salary():
    pay, flags = resolve_pay("£2,500", "Analyst", "", "unknown")
    assert pay.period == "unknown" and pay.label == "£2,500"
    assert flags == ["pay_period_unclear"]


def test_no_pay_anywhere():
    assert resolve_pay(None, "Analyst", "Great team.", "unknown") == (None, [])


@pytest.mark.parametrize("text, expected", [
    ("This is a fully remote role. You must be based in the UK.", "yes"),
    ("Remote (UK) - work from anywhere in the country.", "yes"),
    ("Open to candidates based anywhere in the United Kingdom.", "yes"),
    ("UK residents only.", "yes"),
    ("You must be located in the United States to be considered.", "no"),
    ("US residents only, remote.", "no"),
    ("Remote within Europe. Our UK and US teams collaborate daily.", "unknown"),
    ("Must be based in the US or the UK.", "yes"),
    ("", "unknown"),
])
def test_remote_uk_statement(text, expected):
    assert remote_uk_statement(text) == expected
